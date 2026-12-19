import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  queryCollectionCursorPage,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import type { BundleConstituent } from '@/types/phase4';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[admin/orders] error:', error);
  return NextResponse.json({ error: 'Could not load or update orders.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const sp = req.nextUrl.searchParams;
    const mode = sp.get('mode') || 'orders';

    if (mode === 'audit_logs') {
      const limit = clampPageSize(sp.get('limit'), 20, 5, 40);
      const [roleLogs, storeLogs] = await Promise.all([
        queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
          collectionName: 'admin_role_audit_logs',
          baseQuery: adminDb.collection('admin_role_audit_logs'),
          pageSize: limit,
          cursor: sp.get('roleCursor')?.trim() || null,
          useDocumentIdOrder: true,
        }),
        queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
          collectionName: 'store_audit_logs',
          baseQuery: adminDb.collection('store_audit_logs'),
          pageSize: limit,
          cursor: sp.get('storeCursor')?.trim() || null,
          useDocumentIdOrder: true,
        }),
      ]);

      const merged: Array<Record<string, unknown> & { id: string; source: string }> = [
        ...roleLogs.items.map((l) => ({ ...(l as Record<string, unknown> & { id: string }), source: 'admin_role_audit_logs' })),
        ...storeLogs.items.map((l) => ({ ...(l as Record<string, unknown> & { id: string }), source: 'store_audit_logs' })),
      ].sort((a, b) =>
        String((b as Record<string, unknown>).createdAt || '').localeCompare(
          String((a as Record<string, unknown>).createdAt || '')
        )
      );

      return NextResponse.json({
        logs: merged,
        nextRoleCursor: roleLogs.nextCursor,
        nextStoreCursor: storeLogs.nextCursor,
        hasMore: roleLogs.hasMore || storeLogs.hasMore,
      });
    }

    const limit = clampPageSize(sp.get('limit'), 15, 5, 40);
    const cursor = sp.get('cursor')?.trim() || null;
    const status = sp.get('status')?.trim() || 'all';
    const cityId = sp.get('cityId')?.trim() || 'all';

    let baseQuery: FirebaseFirestore.Query<FirebaseFirestore.DocumentData> =
      adminDb.collection('orders');
    let useDocOrder = true;
    if (status !== 'all') {
      baseQuery = baseQuery.where('status', '==', status);
      useDocOrder = false;
    } else if (cityId !== 'all') {
      baseQuery = baseQuery.where('cityId', '==', cityId);
      useDocOrder = false;
    }

    const page = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
      collectionName: 'orders',
      baseQuery,
      pageSize: limit,
      cursor,
      useDocumentIdOrder: useDocOrder,
    });

    const orders = page.items
      .filter((o) => (cityId === 'all' ? true : String(o.cityId || '') === cityId))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    return NextResponse.json({
      orders,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canApproveStores',
      'Only Store Ops Admin, Approver, or Super Admin can resolve platform orders.'
    );

    const body = (await req.json()) as {
      orderId?: string;
      action?: 'CANCEL_AND_RESTORE' | 'ADD_DISPUTE_NOTE';
      note?: string;
    };

    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId || orderId.includes('/') || !body.action) {
      return NextResponse.json({ error: 'Valid orderId and action are required.' }, { status: 400 });
    }

    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
    const orderRef = adminDb.collection('orders').doc(orderId);
    const nowIso = new Date().toISOString();

    const txResult = await adminDb.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new Error('ORDER_NOT_FOUND');
      const order = orderSnap.data()!;

      if (body.action === 'ADD_DISPUTE_NOTE') {
        if (!note) throw new Error('NOTE_REQUIRED');
        tx.update(orderRef, {
          adminDisputeNote: note,
          adminReviewedBy: identity.email || identity.uid,
          updatedAt: nowIso,
        });
        return {
          status: String(order.status || ''),
          cityId: String(order.cityId || 'shiggaon'),
          customerUid: String(order.customerUid || ''),
          storeOwnerUid: String(order.storeOwnerUid || ''),
          storeId: String(order.storeId || ''),
        };
      }

      if (['DELIVERED', 'CANCELLED', 'REJECTED', 'AUTO_CANCELLED'].includes(String(order.status || ''))) {
        throw new Error('ORDER_ALREADY_FINAL');
      }

      // Restore stock atomically if deducted and not yet restored
      const updates: Array<{ ref: FirebaseFirestore.DocumentReference; nextStock: number }> = [];
      if (order.stockDeducted && !order.stockRestored && Array.isArray(order.items)) {
        const restoreMap = new Map<string, number>();
        for (const line of order.items) {
          const lineQty = Math.max(1, Math.floor(Number(line?.qty || 1)));
          if (line?.isCombo && Array.isArray(line?.bundleConstituents)) {
            for (const c of line.bundleConstituents as BundleConstituent[]) {
              if (!c?.storeItemId) continue;
              restoreMap.set(
                c.storeItemId,
                (restoreMap.get(c.storeItemId) || 0) + Math.max(1, Number(c.qtyPerBundle || 1)) * lineQty
              );
            }
          } else if (typeof line?.storeItemId === 'string' && line.storeItemId) {
            restoreMap.set(line.storeItemId, (restoreMap.get(line.storeItemId) || 0) + lineQty);
          }
        }
        const ids = [...restoreMap.keys()];
        if (ids.length > 0) {
          const itemSnaps = await tx.getAll(...ids.map((id) => adminDb.collection('store_items').doc(id)));
          for (const sSnap of itemSnaps) {
            if (!sSnap.exists) continue;
            const sData = sSnap.data()!;
            if (typeof sData.stockQty === 'number') {
              updates.push({
                ref: sSnap.ref,
                nextStock: sData.stockQty + (restoreMap.get(sSnap.id) || 0),
              });
            }
          }
        }
      }

      for (const u of updates) {
        tx.update(u.ref, { stockQty: u.nextStock, isAvailable: true, updatedAt: nowIso });
      }

      tx.update(orderRef, {
        status: 'CANCELLED',
        paymentStatus: 'AUTO_CANCELLED',
        isLockedForEdit: true,
        isLockedForCancel: true,
        adminDisputeNote: note || 'Cancelled by HyloDirect Admin Support',
        adminReviewedBy: identity.email || identity.uid,
        ...(updates.length > 0 ? { stockRestored: true } : {}),
        updatedAt: nowIso,
      });

      return {
        status: 'CANCELLED',
        cityId: String(order.cityId || 'shiggaon'),
        customerUid: String(order.customerUid || ''),
        storeOwnerUid: String(order.storeOwnerUid || ''),
        storeId: String(order.storeId || ''),
        restoredCount: updates.length,
      };
    });

    await adminDb.collection('store_audit_logs').add({
      storeId: txResult.storeId,
      actorUid: identity.uid,
      actorRole: 'admin',
      action: `ADMIN_ORDER_${body.action}`,
      orderId,
      note,
      createdAt: nowIso,
    });

    if (body.action === 'CANCEL_AND_RESTORE') {
      const shortId = orderId.slice(0, 8).toUpperCase();
      await Promise.all([
        txResult.customerUid
          ? dispatchPersonalizedNotification({
              uid: txResult.customerUid,
              category: 'orders',
              title: `Order Cancelled by Support (#HD-${shortId})`,
              message: note || `Hi {{customerName}}, order #HD-${shortId} was cancelled by Admin support.`,
              referenceId: orderId,
              actionHref: '/en/orders',
              critical: true,
            })
          : Promise.resolve(),
        txResult.storeOwnerUid
          ? dispatchPersonalizedNotification({
              uid: txResult.storeOwnerUid,
              category: 'orders',
              title: `Admin Cancelled Order (#HD-${shortId})`,
              message: note || `Order #HD-${shortId} was closed by Admin support and stock restored.`,
              referenceId: orderId,
              actionHref: '/en/vendor/dashboard',
              critical: true,
            })
          : Promise.resolve(),
      ]);

      revalidateCacheTags([
        cityCatalogTag(txResult.cityId),
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS_P4.STORE_BUNDLES,
        CACHE_TAGS.ADMIN_OVERVIEW,
      ]);
    }

    return NextResponse.json({ ok: true, result: txResult });
  } catch (error) {
    if (error instanceof Error && ['ORDER_NOT_FOUND', 'ORDER_ALREADY_FINAL', 'NOTE_REQUIRED'].includes(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return failure(error);
  }
}
