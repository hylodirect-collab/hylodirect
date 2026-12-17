import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const snapshot = await adminDb
      .collection('orders')
      .where('customerUid', '==', identity.uid)
      .get();
    const orders: Array<Record<string, unknown>> = snapshot.docs
      .map((order) => ({ id: order.id, ...order.data() }) as Record<string, unknown>)
      .sort((left, right) =>
        String(right.createdAt || '').localeCompare(String(left.createdAt || ''))
      );
    return NextResponse.json({ orders });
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
