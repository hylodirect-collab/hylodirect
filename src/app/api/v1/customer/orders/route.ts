import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { evaluateAndAutoCancelStaleOrders } from '@/lib/orders/order-lifecycle.server';
import { compareOrdersNewestFirst } from '@/lib/orders/order-queue';
import {
  buildStoreUpiDeepLink,
  getConfiguredCloudinaryCloudName,
  sanitizeTrustedCloudinaryUrl,
} from '@/lib/payments/upi';

const ACCEPTED_PAYMENT_VISIBLE_STATUSES = new Set([
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'COMPLETED',
]);

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);

    const sp = req.nextUrl.searchParams;
    const cursor = sp.get('cursor')?.trim() || '';
    const rawLimit = Number(sp.get('limit') || 20);
    const pageSize = Number.isFinite(rawLimit)
      ? Math.max(5, Math.min(40, Math.round(rawLimit)))
      : 20;

    const baseQuery = adminDb
      .collection('orders')
      .where('customerUid', '==', identity.uid)
      .orderBy('createdAt', 'desc');

    let pagedQuery = baseQuery.limit(pageSize + 1);
    if (cursor && !cursor.includes('/')) {
      const cursorSnap = await adminDb.collection('orders').doc(cursor).get();
      if (cursorSnap.exists && cursorSnap.get('customerUid') === identity.uid) {
        pagedQuery = baseQuery.startAfter(cursorSnap).limit(pageSize + 1);
      }
    }

    const snapshot = await pagedQuery.get();
    const hasMore = snapshot.docs.length > pageSize;
    const pageDocs = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;
    const nextCursor = hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;

    const updatedOrders = await evaluateAndAutoCancelStaleOrders(
      pageDocs.map((order) => ({ id: order.id, data: order.data() }))
    );

    const cloudName = getConfiguredCloudinaryCloudName();
    const missingQrStoreIds = new Set<string>();
    for (const order of pageDocs) {
      const raw = updatedOrders.get(order.id) || order.data();
      const status = String(raw.status || '');
      const storeId = typeof raw.storeId === 'string' ? raw.storeId.trim() : '';
      const hasOrderQr = Boolean(sanitizeTrustedCloudinaryUrl(raw.storeUpiQrImageUrl, cloudName));
      if (storeId && !hasOrderQr && ACCEPTED_PAYMENT_VISIBLE_STATUSES.has(status)) {
        missingQrStoreIds.add(storeId);
      }
    }

    const storeQrById = new Map<string, string>();
    if (missingQrStoreIds.size > 0) {
      const storeRefs = [...missingQrStoreIds]
        .slice(0, 30)
        .map((sid) => adminDb.collection('stores').doc(sid));
      const storeSnaps = await adminDb.getAll(...storeRefs);
      for (const sSnap of storeSnaps) {
        if (!sSnap.exists) continue;
        const trustedQr = sanitizeTrustedCloudinaryUrl(sSnap.get('upiQrImageUrl'), cloudName);
        if (trustedQr) {
          storeQrById.set(sSnap.id, trustedQr);
        }
      }
    }

    const orders: Array<Record<string, unknown>> = pageDocs
      .map((order) => {
        const raw = updatedOrders.get(order.id) || order.data();
        const status = String(raw.status || '');
        const storeId = typeof raw.storeId === 'string' ? raw.storeId.trim() : '';
        const orderNumber =
          typeof raw.orderNumber === 'string' ? raw.orderNumber.trim() : undefined;
        const upiDeepLink = ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(
          status
        )
          ? buildStoreUpiDeepLink({
              upiId: typeof raw.storeUpiId === 'string' ? raw.storeUpiId : '',
              storeName:
                raw.storeName && typeof raw.storeName === 'object'
                  ? String((raw.storeName as { en?: string }).en || '')
                  : '',
              payableAmount: Number(raw.grandTotal || 0),
              orderId: order.id,
              orderNumber,
            })
          : null;
        const safeQrUrl = ACCEPTED_PAYMENT_VISIBLE_STATUSES.has(status)
          ? sanitizeTrustedCloudinaryUrl(raw.storeUpiQrImageUrl, cloudName) ||
            (storeId ? storeQrById.get(storeId) : undefined)
          : undefined;
        return {
          ...raw,
          id: order.id,
          ...(safeQrUrl ? { storeUpiQrImageUrl: safeQrUrl } : { storeUpiQrImageUrl: undefined }),
          ...(upiDeepLink ? { upiDeepLink } : { upiDeepLink: null }),
        };
      })
      .sort(compareOrdersNewestFirst);
    return NextResponse.json({ orders, nextCursor, hasMore });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[customer/orders] Failed to load orders:', error);
    return NextResponse.json({ error: 'Could not load your orders.' }, { status: 500 });
  }
}
