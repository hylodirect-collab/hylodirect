import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { evaluateAndAutoCancelStaleOrders } from '@/lib/orders/order-lifecycle.server';
import { compareOrdersNewestFirst } from '@/lib/orders/order-queue';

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
    const orders: Array<Record<string, unknown>> = pageDocs
      .map((order) => ({
        ...(updatedOrders.get(order.id) || order.data()),
        id: order.id,
      }))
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
