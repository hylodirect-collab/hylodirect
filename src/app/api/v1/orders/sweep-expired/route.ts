import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { evaluateAndAutoCancelStaleOrders } from '@/lib/orders/order-lifecycle.server';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    if (identity.role !== 'vendor' && identity.role !== 'admin') {
      throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
    }

    const nowIso = new Date().toISOString();
    const snap = await adminDb
      .collection('orders')
      .where('status', '==', 'PENDING_ACCEPTANCE')
      .where('acceptDeadlineAt', '<=', nowIso)
      .limit(50)
      .get();

    const updated = await evaluateAndAutoCancelStaleOrders(
      snap.docs.map((order) => ({ id: order.id, data: order.data() })),
      10
    );

    return NextResponse.json({
      swept: true,
      cancelledCount: [...updated.values()].filter((order) => order.status === 'AUTO_CANCELLED')
        .length,
      at: nowIso,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Auto-cancel sweep error:', error);
    return NextResponse.json({ error: 'Failed to sweep expired orders' }, { status: 500 });
  }
}