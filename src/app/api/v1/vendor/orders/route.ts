import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    if (identity.role !== 'vendor' && identity.role !== 'admin') {
      throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
    }

    const storeId = req.nextUrl.searchParams.get('storeId') || identity.uid;
    if (identity.role !== 'admin' && storeId !== identity.uid) {
      throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
    }
    const store = await adminDb.collection('stores').doc(storeId).get();
    if (!store.exists || (identity.role !== 'admin' && store.get('ownerUid') !== identity.uid)) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    const [byStore, byOwner] = await Promise.all([
      adminDb.collection('orders').where('storeId', '==', storeId).get(),
      adminDb.collection('orders').where('storeOwnerUid', '==', store.get('ownerUid') || storeId).get(),
    ]);
    const orders = new Map<string, Record<string, unknown>>();
    for (const snapshot of [...byStore.docs, ...byOwner.docs]) {
      orders.set(snapshot.id, { id: snapshot.id, ...snapshot.data() });
    }
    return NextResponse.json({
      orders: Array.from(orders.values()).sort((left, right) =>
        String(right.createdAt || '').localeCompare(String(left.createdAt || ''))
      ),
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
