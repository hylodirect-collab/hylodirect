import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';

export async function GET(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.get('authorization');
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'Unauthorized cron call' }, { status: 401 });
      }
    }

    const nowIso = new Date().toISOString();
    const storesSnap = await adminDb.collection('stores').get();
    let expiredCount = 0;

    for (const docSnap of storesSnap.docs) {
      const data = docSnap.data();
      const snap = data.snapshotLimits;
      if (!snap?.graceUntil) continue;

      if (String(snap.graceUntil) <= nowIso && Number(data.searchBoostWeight || 1) > 1) {
        await docSnap.ref.set(
          {
            searchBoostWeight: 1,
            snapshotLimits: {
              ...snap,
              maxItems: 50,
              searchBoostWeight: 1,
            },
            updatedAt: nowIso,
          },
          { merge: true }
        );
        expiredCount++;
      }
    }

    return NextResponse.json({ ok: true, expiredCount, checkedAt: nowIso });
  } catch (error) {
    console.error('Subscription cron error:', error);
    return NextResponse.json({ error: 'Subscription cron failed' }, { status: 500 });
  }
}