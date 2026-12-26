import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { clampPageSize, queryCollectionCursorPage } from '@/lib/cache/firestore-cache.server';
import {
  reviewSellerPayment,
  SellerPaymentError,
  serializeSellerPaymentDoc,
} from '@/lib/payments/seller-payments.server';
import type { SellerPaymentStatus } from '@/types/payment';

async function requirePaymentAdmin(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireAdminRole(identity);
  const { subRole, permissions } = await getCallerAdminPermissions(identity);
  if (!permissions.canManageSettings && !permissions.canApproveStores) {
    throw new ApiAuthenticationError(
      `Your admin role (${subRole}) does not have permission to review seller payments.`,
      403,
      'ADMIN_PERMISSION_DENIED'
    );
  }
  return { identity, subRole };
}

export async function GET(req: NextRequest) {
  try {
    await requirePaymentAdmin(req);

    const statusParam = (req.nextUrl.searchParams.get('status') || 'PENDING').trim().toUpperCase();
    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;
    const pageSize = clampPageSize(req.nextUrl.searchParams.get('limit'), 20, 1, 20);

    const validStatuses: SellerPaymentStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
    const statusFilter = validStatuses.includes(statusParam as SellerPaymentStatus)
      ? (statusParam as SellerPaymentStatus)
      : null;

    const baseQuery = statusFilter
      ? adminDb
          .collection('seller_payments')
          .where('status', '==', statusFilter)
          .orderBy('submittedAt', 'desc')
      : adminDb.collection('seller_payments').orderBy('submittedAt', 'desc');

    const page = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
      collectionName: 'seller_payments',
      baseQuery,
      pageSize,
      cursor,
    });

    const uniqueStoreIds = Array.from(
      new Set(
        page.items
          .map((item) => String(item.storeId || '').trim())
          .filter((sid) => Boolean(sid) && !sid.includes('/'))
      )
    ).slice(0, 30);

    const storeMetaById = new Map<
      string,
      { storeName: string; cityId: string; duesBalance: number; isPausedForDues: boolean }
    >();
    if (uniqueStoreIds.length > 0) {
      const storeRefs = uniqueStoreIds.map((sid) => adminDb.collection('stores').doc(sid));
      const storeSnaps = await adminDb.getAll(...storeRefs);
      for (const snap of storeSnaps) {
        if (!snap.exists) continue;
        const nameObj = snap.get('name') as { en?: string } | undefined;
        storeMetaById.set(snap.id, {
          storeName: String(nameObj?.en || snap.id),
          cityId: String(snap.get('cityId') || ''),
          duesBalance: Number(snap.get('duesBalance') || 0),
          isPausedForDues: Boolean(snap.get('isPausedForDues')),
        });
      }
    }

    const payments = page.items.map((item) => {
      const base = serializeSellerPaymentDoc(item.id, item);
      const storeMeta = storeMetaById.get(base.storeId);
      return {
        ...base,
        ...(storeMeta
          ? {
              storeName: storeMeta.storeName,
              storeCityId: storeMeta.cityId,
              storeDuesBalance: storeMeta.duesBalance,
              storeIsPausedForDues: storeMeta.isPausedForDues,
            }
          : {}),
      };
    });

    return NextResponse.json(
      {
        payments,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/payments GET] Failed:', error);
    return NextResponse.json({ error: 'Could not load seller payments queue.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { identity, subRole } = await requirePaymentAdmin(req);

    const body = (await req.json()) as {
      paymentId?: unknown;
      action?: unknown;
      rejectReason?: unknown;
    };

    const action =
      body.action === 'APPROVE' ? 'APPROVE' : body.action === 'REJECT' ? 'REJECT' : null;
    if (!action || typeof body.paymentId !== 'string' || !body.paymentId.trim()) {
      return NextResponse.json(
        { error: 'paymentId and action (APPROVE or REJECT) are required.', code: 'INVALID_REQUEST' },
        { status: 400 }
      );
    }

    const result = await reviewSellerPayment({
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      actorSubRole: subRole,
      paymentId: body.paymentId,
      action,
      rejectReason: typeof body.rejectReason === 'string' ? body.rejectReason : undefined,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    if (error instanceof SellerPaymentError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode }
      );
    }
    console.error('[admin/payments POST] Failed:', error);
    return NextResponse.json({ error: 'Could not review seller payment.' }, { status: 500 });
  }
}
