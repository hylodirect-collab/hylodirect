import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions, requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import {
  applyCouponRollbackWritesInTransaction,
  findOfferByCouponCode,
  prepareCouponRollbackReadsInTransaction,
} from '@/lib/offers/coupon-engine';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  queryCollectionCursorPage,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { notifyOrderParticipants } from '@/lib/notifications/dispatcher.server';
import { evaluateAndAutoCancelStaleOrders } from '@/lib/orders/order-lifecycle.server';
import {
  applyReferralOffsetRollbackInTransaction,
  prepareReferralOffsetRollbackInTransaction,
} from '@/lib/orders/referral-offset.server';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import {
  compareOrdersNewestFirst,
  isActionablePendingOrder,
  isActiveActionableOrder,
} from '@/lib/orders/order-queue';
import type { BundleConstituent } from '@/types/phase4';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[admin/orders] error:', error);
  return NextResponse.json({ error: 'Could not load or update orders.' }, { status: 500 });
}

type CachedEntityLabel = { label: string; email?: string; cachedAt: number };
const AUDIT_LOOKUP_TTL_MS = 5 * 60 * 1000;
const ADMIN_ORDER_PAGE_SIZE = 20;
const ACTIVE_ORDER_STATUSES = [
  'PENDING_ACCEPTANCE',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
] as const;
const EXCEPTION_ORDER_STATUSES = ['AUTO_CANCELLED', 'NO_SHOW_DISPUTED', 'REJECTED', 'CANCELLED'] as const;
const ACTION_NEEDED_STATUSES = [...ACTIVE_ORDER_STATUSES] as const;
const auditGlobal = globalThis as {
  __hyloAuditUserCache?: Map<string, CachedEntityLabel>;
  __hyloAuditStoreCache?: Map<string, CachedEntityLabel>;
};

async function resolveAuditActorsAndStores(
  rows: Array<Record<string, unknown> & { id: string; source: string }>
) {
  if (!auditGlobal.__hyloAuditUserCache) auditGlobal.__hyloAuditUserCache = new Map();
  if (!auditGlobal.__hyloAuditStoreCache) auditGlobal.__hyloAuditStoreCache = new Map();
  const userCache = auditGlobal.__hyloAuditUserCache;
  const storeCache = auditGlobal.__hyloAuditStoreCache;
  const now = Date.now();

  const missingUids = new Set<string>();
  const missingStoreIds = new Set<string>();

  for (const r of rows) {
    const actorUid = typeof r.actorUid === 'string' ? r.actorUid.trim() : '';
    const targetUid = typeof r.targetUid === 'string' ? r.targetUid.trim() : '';
    const storeId = typeof r.storeId === 'string' ? r.storeId.trim() : '';

    if (actorUid && actorUid !== 'system' && !actorUid.includes('/')) {
      const c = userCache.get(actorUid);
      if (!c || now - c.cachedAt > AUDIT_LOOKUP_TTL_MS) missingUids.add(actorUid);
    }
    if (targetUid && !targetUid.includes('/')) {
      const c = userCache.get(targetUid);
      if (!c || now - c.cachedAt > AUDIT_LOOKUP_TTL_MS) missingUids.add(targetUid);
    }
    if (storeId && !storeId.includes('/')) {
      const c = storeCache.get(storeId);
      if (!c || now - c.cachedAt > AUDIT_LOOKUP_TTL_MS) missingStoreIds.add(storeId);
    }
  }

  const uidList = Array.from(missingUids).slice(0, 40);
  const storeIdList = Array.from(missingStoreIds).slice(0, 40);

  await Promise.all([
    uidList.length > 0
      ? adminDb
          .getAll(...uidList.map((uid) => adminDb.collection('users').doc(uid)))
          .then((snaps) => {
            for (const s of snaps) {
              if (!s.exists) {
                userCache.set(s.id, { label: '', cachedAt: now });
                continue;
              }
              const d = s.data() || {};
              const name = String(d.displayName || d.fullName || d.name || '').trim();
              const email = String(d.email || '').trim();
              userCache.set(s.id, {
                label: name && email && name !== email ? `${name} (${email})` : name || email,
                email,
                cachedAt: now,
              });
            }
          })
          .catch(() => undefined)
      : Promise.resolve(),
    storeIdList.length > 0
      ? adminDb
          .getAll(...storeIdList.map((sid) => adminDb.collection('stores').doc(sid)))
          .then((snaps) => {
            for (const s of snaps) {
              if (!s.exists) {
                storeCache.set(s.id, { label: '', cachedAt: now });
                continue;
              }
              const d = s.data() || {};
              const sName = String((d.name as { en?: string } | undefined)?.en || d.storeName || '').trim();
              storeCache.set(s.id, { label: sName, cachedAt: now });
            }
          })
          .catch(() => undefined)
      : Promise.resolve(),
  ]);

  return rows.map((r) => {
    const action = String(r.action || '');
    const actorUid = typeof r.actorUid === 'string' ? r.actorUid.trim() : '';
    const targetUid = typeof r.targetUid === 'string' ? r.targetUid.trim() : '';
    const storeId = typeof r.storeId === 'string' ? r.storeId.trim() : '';
    const inlineActorName = typeof r.actorName === 'string' ? r.actorName.trim() : '';
    const inlineActorEmail = typeof r.actorEmail === 'string' ? r.actorEmail.trim() : '';
    const inlineTargetEmail = typeof r.targetEmail === 'string' ? r.targetEmail.trim() : '';
    const inlineStoreName = typeof r.storeName === 'string' ? r.storeName.trim() : '';

    let actorLabel = '';
    if (!actorUid || actorUid === 'system' || action.includes('AUTO_CANCEL')) {
      actorLabel = action.includes('AUTO_CANCEL') ? 'System · Auto-Cancel' : 'System Automation';
    } else if (inlineActorName && inlineActorEmail && inlineActorName !== inlineActorEmail) {
      actorLabel = `${inlineActorName} (${inlineActorEmail})`;
    } else {
      const cached = userCache.get(actorUid)?.label;
      actorLabel = cached || inlineActorName || inlineActorEmail || '';
    }

    const targetLabel =
      (targetUid && userCache.get(targetUid)?.label) || inlineTargetEmail || '';
    const storeLabel = (storeId && storeCache.get(storeId)?.label) || inlineStoreName || '';

    return {
      ...r,
      actorLabel: actorLabel || undefined,
      targetLabel: targetLabel || undefined,
      storeLabel: storeLabel || undefined,
    };
  });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);

    const sp = req.nextUrl.searchParams;
    const mode = sp.get('mode') || 'orders';

    if (mode === 'audit_logs') {
      if (!permissions.canManageUsers && !permissions.canManageSettings && !permissions.canApproveStores) {
        throw new ApiAuthenticationError(
          `Your admin role (${subRole}) does not have permission to view audit logs.`,
          403,
          'ADMIN_PERMISSION_DENIED'
        );
      }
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

      const enrichedLogs = await resolveAuditActorsAndStores(merged);

      return NextResponse.json({
        logs: enrichedLogs,
        nextRoleCursor: roleLogs.nextCursor,
        nextStoreCursor: storeLogs.nextCursor,
        hasMore: roleLogs.hasMore || storeLogs.hasMore,
      });
    }

    if (!permissions.canApproveStores && !permissions.canManageSettings) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) does not have permission to view orders.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const cursor = sp.get('cursor')?.trim() || null;
    const view = sp.get('view')?.trim() || 'action_needed';
    const pageSize = ADMIN_ORDER_PAGE_SIZE;
    const cityId = sp.get('cityId')?.trim() || 'all';

    let baseQuery: FirebaseFirestore.Query<FirebaseFirestore.DocumentData> =
      adminDb.collection('orders');
    if (view === 'active') {
      baseQuery = baseQuery.where('status', 'in', ACTIVE_ORDER_STATUSES);
    } else if (view === 'exceptions') {
      baseQuery = baseQuery.where('status', 'in', EXCEPTION_ORDER_STATUSES);
    } else if (view === 'action_needed') {
      baseQuery = baseQuery.where('status', 'in', ACTION_NEEDED_STATUSES);
    } else if (view !== 'all') {
      return NextResponse.json({ error: 'Invalid order view.' }, { status: 400 });
    }
    if (cityId !== 'all') {
      baseQuery = baseQuery.where('cityId', '==', cityId);
    }

    const page = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
      collectionName: 'orders',
      baseQuery,
      pageSize,
      cursor,
      useDocumentIdOrder: true,
    });

    const updatedOrders = await evaluateAndAutoCancelStaleOrders(
      page.items.map((order) => ({ id: order.id, data: order }))
    );
    const nowMs = Date.now();
    const resolvedOrders = page.items
      .filter((order) => (cityId === 'all' ? true : String(order.cityId || '') === cityId))
      .map((order) => ({ ...(updatedOrders.get(order.id) || order), id: order.id }));
    const orders = resolvedOrders
      .filter((order) => {
        if (view === 'action_needed') {
          return isActionablePendingOrder(order, nowMs) || isActiveActionableOrder(order, nowMs);
        }
        if (view === 'active') {
          return isActiveActionableOrder(order, nowMs);
        }
        return true;
      })
      .sort(compareOrdersNewestFirst);
    let counts: {
      actionNeeded: number;
      active: number;
      exceptions: number;
      all: number;
      pendingAcceptance: number;
    } | undefined;
    if (!cursor) {
      const ordersRef = adminDb.collection('orders');
      const countQuery = () =>
        cityId === 'all' ? ordersRef : ordersRef.where('cityId', '==', cityId);
      const countByStatus = (statuses: readonly string[]) =>
        countQuery().where('status', 'in', statuses).count().get();
      const [activeSnap, exceptions, all, pendingSnap] = await Promise.all([
        countQuery().where('status', 'in', ACTIVE_ORDER_STATUSES).limit(50).get(),
        countByStatus(EXCEPTION_ORDER_STATUSES),
        countQuery().count().get(),
        countQuery().where('status', '==', 'PENDING_ACCEPTANCE').limit(50).get(),
      ]);
      const liveActiveCount = activeSnap.docs.filter((doc) => {
        const resolved = updatedOrders.get(doc.id) || doc.data();
        return isActiveActionableOrder({ id: doc.id, ...resolved }, nowMs);
      }).length;
      const livePendingAcceptance = pendingSnap.docs.filter((doc) => {
        const resolved = updatedOrders.get(doc.id) || doc.data();
        return isActionablePendingOrder({ id: doc.id, ...resolved }, nowMs);
      }).length;
      counts = {
        actionNeeded: liveActiveCount,
        active: liveActiveCount,
        exceptions: exceptions.data().count,
        all: all.data().count,
        pendingAcceptance: livePendingAcceptance,
      };
    }

    return NextResponse.json({
      orders,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
      counts,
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
    const maxPendingDuesInr = Number(
      (await getPlatformSettings()).storeSuspensionRules?.maxPendingDuesInr ?? 2500
    );
    const preSnap = body.action === 'CANCEL_AND_RESTORE' ? await orderRef.get() : null;
    const preOrderData = preSnap?.exists ? preSnap.data() : null;
    const preResolvedOfferId =
      preOrderData?.couponCode && !preOrderData?.couponOfferId
        ? (await findOfferByCouponCode(String(preOrderData.couponCode)))?.id || null
        : null;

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

      if (
        ['DELIVERED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'AUTO_CANCELLED'].includes(
          String(order.status || '')
        )
      ) {
        throw new Error('ORDER_ALREADY_FINAL');
      }

      const preparedReferralRollback = await prepareReferralOffsetRollbackInTransaction(
        tx,
        orderRef,
        order
      );
      const preparedCouponRollback = await prepareCouponRollbackReadsInTransaction(
        tx,
        order,
        preResolvedOfferId
      );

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

      const referralRollback = applyReferralOffsetRollbackInTransaction(
        tx,
        preparedReferralRollback,
        maxPendingDuesInr,
        nowIso
      );
      const couponRestored = applyCouponRollbackWritesInTransaction(
        tx,
        preparedCouponRollback,
        nowIso
      );

      for (const u of updates) {
        tx.update(u.ref, { stockQty: u.nextStock, isAvailable: true, updatedAt: nowIso });
      }

      tx.update(orderRef, {
        status: 'CANCELLED',
        paymentStatus: 'AUTO_CANCELLED',
        cancellationCode: 'ADMIN_CANCELLED',
        cancellationReason: note || 'Cancelled by HyloDirect Admin Support',
        isLockedForEdit: true,
        isLockedForCancel: true,
        adminDisputeNote: note || 'Cancelled by HyloDirect Admin Support',
        adminReviewedBy: identity.email || identity.uid,
        ...(updates.length > 0 ? { stockRestored: true } : {}),
        ...(couponRestored ? { couponRestored: true } : {}),
        ...referralRollback.orderPatch,
        updatedAt: nowIso,
      });

      return {
        status: 'CANCELLED',
        cityId: String(order.cityId || 'shiggaon'),
        customerUid: String(order.customerUid || ''),
        storeOwnerUid: String(order.storeOwnerUid || ''),
        storeId: String(order.storeId || ''),
        storeName: String((order.storeName as { en?: string } | undefined)?.en || ''),
        restoredCount: updates.length,
      };
    });

    await adminDb.collection('store_audit_logs').add({
      storeId: txResult.storeId,
      storeName: txResult.storeName,
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      actorName: identity.name || identity.email || 'Admin',
      actorRole: 'admin',
      action: `ADMIN_ORDER_${body.action}`,
      orderId,
      note,
      createdAt: nowIso,
    });

    if (body.action === 'CANCEL_AND_RESTORE') {
      const shortId = orderId.slice(0, 8).toUpperCase();
      await notifyOrderParticipants({
        orderId,
        customerUid: txResult.customerUid,
        storeOwnerUid: txResult.storeOwnerUid,
        title: `Order Cancelled by Support (#HD-${shortId})`,
        customerMessage:
          note || `Hi {{customerName}}, order #HD-${shortId} was cancelled by Admin support.`,
        sellerMessage:
          note || `Order #HD-${shortId} was closed by Admin support and stock restored.`,
        dedupeKey: `admin_cancel_${orderId}`,
      });

      revalidateCacheTags([
        cityCatalogTag(txResult.cityId),
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.STORES,
        ...(txResult.storeId ? [storeTag(txResult.storeId)] : []),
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
