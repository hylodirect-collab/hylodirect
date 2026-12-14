import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';

export async function POST() {
  try {
    const nowIso = new Date().toISOString();
    const snap = await adminDb
      .collection('orders')
      .where('status', '==', 'PENDING_ACCEPTANCE')
      .where('acceptDeadlineAt', '<=', nowIso)
      .limit(50)
      .get();

    let cancelledCount = 0;

    for (const docSnap of snap.docs) {
      await adminDb.runTransaction(async (tx) => {
        const fresh = await tx.get(docSnap.ref);
        if (!fresh.exists) return;
        const data = fresh.data()!;
        if (data.status !== 'PENDING_ACCEPTANCE') return;
        if (String(data.acceptDeadlineAt || '') > nowIso) return;

        tx.update(docSnap.ref, {
          status: 'AUTO_CANCELLED',
          paymentStatus: 'AUTO_CANCELLED',
          isLockedForEdit: true,
          isLockedForCancel: true,
          updatedAt: nowIso,
        });
        cancelledCount++;
      });
    }

    return NextResponse.json({ swept: true, cancelledCount, at: nowIso });
  } catch (error) {
    console.error('Auto-cancel sweep error:', error);
    return NextResponse.json({ error: 'Failed to sweep expired orders' }, { status: 500 });
  }
}