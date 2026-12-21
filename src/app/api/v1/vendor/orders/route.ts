import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
  requireStoreOwnerRole,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { FieldPath } from 'firebase-admin/firestore';
import { evaluateAndAutoCancelStaleOrders } from '@/lib/orders/order-lifecycle.server';

const ORDER_PAGE_SIZE = 20;

function getCreatedAtMillis(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const toMillis = (value as { toMillis?: () => number }).toMillis;
    if (typeof toMillis === 'function') return toMillis();
  }
  const parsed = Date.parse(String(value || ''));
  return Number.isNaN(parsed) ? 0 : parsed;
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);
    const isAdmin = getIdentityRoles(identity).includes('admin');

    const storeId = req.nextUrl.searchParams.get('storeId') || identity.uid;
    if (!isAdmin && storeId !== identity.uid) {
      throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
    }
    const store = await adminDb.collection('stores').doc(storeId).get();
    if (!store.exists || (!isAdmin && store.get('ownerUid') !== identity.uid)) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    const cursorId = req.nextUrl.searchParams.get('cursor');
    let cursorSnapshot: FirebaseFirestore.QueryDocumentSnapshot | undefined;
    if (cursorId) {
      const cursor = await adminDb.collection('orders').doc(cursorId).get();
      const cursorData = cursor.data();
      if (
        !cursor.exists ||
        (cursorData?.storeId !== storeId &&
          cursorData?.storeOwnerUid !== (store.get('ownerUid') || storeId))
      ) {
        return NextResponse.json({ error: 'Invalid order cursor.' }, { status: 400 });
      }
      cursorSnapshot = cursor as FirebaseFirestore.QueryDocumentSnapshot;
    }

    let byStoreQuery = adminDb
      .collection('orders')
      .where('storeId', '==', storeId)
      .orderBy('createdAt', 'desc')
      .orderBy(FieldPath.documentId(), 'desc');
    let byOwnerQuery = adminDb
      .collection('orders')
      .where('storeOwnerUid', '==', store.get('ownerUid') || storeId)
      .orderBy('createdAt', 'desc')
      .orderBy(FieldPath.documentId(), 'desc');
    if (cursorSnapshot) {
      byStoreQuery = byStoreQuery.startAfter(cursorSnapshot);
      byOwnerQuery = byOwnerQuery.startAfter(cursorSnapshot);
    }

    const [byStore, byOwner, activeOrders] = await Promise.all([
      byStoreQuery.limit(ORDER_PAGE_SIZE + 1).get(),
      byOwnerQuery.limit(ORDER_PAGE_SIZE + 1).get(),
      adminDb
        .collection('orders')
        .where('storeId', '==', storeId)
        .where('status', 'in', [
          'PENDING_ACCEPTANCE',
          'ACCEPTED',
          'PREPARING',
          'READY_FOR_PICKUP',
          'OUT_FOR_DELIVERY',
        ])
        .orderBy('createdAt', 'desc')
        .limit(ORDER_PAGE_SIZE)
        .get(),
    ]);
    const candidates = new Map<string, { id: string; data: FirebaseFirestore.DocumentData }>();
    for (const snapshot of [...byStore.docs, ...byOwner.docs, ...activeOrders.docs]) {
      candidates.set(snapshot.id, { id: snapshot.id, data: snapshot.data() });
    }
    const updatedOrders = await evaluateAndAutoCancelStaleOrders([...candidates.values()]);
    const orders = new Map<string, Record<string, unknown>>();
    for (const snapshot of [...byStore.docs, ...byOwner.docs]) {
      orders.set(snapshot.id, {
        ...(updatedOrders.get(snapshot.id) || snapshot.data()),
        id: snapshot.id,
      });
    }
    const sortedOrders = Array.from(orders.values()).sort((left, right) => {
      const difference = getCreatedAtMillis(right.createdAt) - getCreatedAtMillis(left.createdAt);
      return difference || String(right.id).localeCompare(String(left.id));
    });
    const page = sortedOrders.slice(0, ORDER_PAGE_SIZE);
    const hasMore =
      sortedOrders.length > ORDER_PAGE_SIZE ||
      byStore.docs.length > ORDER_PAGE_SIZE ||
      byOwner.docs.length > ORDER_PAGE_SIZE;
    return NextResponse.json({
      orders: page,
      nextCursor: hasMore ? String(page[page.length - 1]?.id || '') || null : null,
      hasMore,
      pendingAcceptanceCount: activeOrders.docs.filter(
        (order) =>
          (updatedOrders.get(order.id)?.status || order.get('status')) ===
          'PENDING_ACCEPTANCE'
      ).length,
      cancellationRequestCount: activeOrders.docs.filter(
        (order) =>
          updatedOrders.get(order.id)?.status !== 'AUTO_CANCELLED' &&
          order.get('cancellationRequested') === true
      ).length,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[vendor/orders] Failed to load orders:', error);
    return NextResponse.json({ error: 'Could not load store orders.' }, { status: 500 });
  }
}
