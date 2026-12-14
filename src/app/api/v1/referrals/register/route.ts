import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(authHeader.split('Bearer ')[1]);
    const { referrerUid, role } = (await req.json()) as {
      referrerUid?: string;
      role?: 'customer' | 'vendor';
    };

    const cleanReferrer = (referrerUid || '').trim();
    const refereeRole: 'customer' | 'vendor' = role === 'vendor' ? 'vendor' : 'customer';

    if (!cleanReferrer) {
      return NextResponse.json({ ok: true, skipped: 'NO_REFERRER' });
    }

    if (cleanReferrer === decoded.uid) {
      return NextResponse.json({ ok: false, reason: 'SELF_REFERRAL_BLOCKED' });
    }

    const userRef = adminDb.collection('users').doc(decoded.uid);
    const existingUser = await userRef.get();
    if (existingUser.exists && existingUser.data()?.referredByUid) {
      return NextResponse.json({ ok: true, skipped: 'ALREADY_REFERRED' });
    }

    const ruleSnap = await adminDb.collection('referral_rules').doc('default').get();
    const rule = ruleSnap.exists
      ? ruleSnap.data()!
      : { customerRewardInr: 25, storeRewardInr: 50, minOrderInr: 149, isActive: true };

    const rewardInr =
      refereeRole === 'vendor'
        ? Number(rule.storeRewardInr || 50)
        : Number(rule.customerRewardInr || 25);

    const nowIso = new Date().toISOString();
    await userRef.set(
      {
        referredByUid: cleanReferrer,
        role: refereeRole,
        walletBalance: Number(existingUser.data()?.walletBalance || 0),
        updatedAt: nowIso,
      },
      { merge: true }
    );

    const refDocId = `${cleanReferrer}_${decoded.uid}`;
    await adminDb.collection('referrals').doc(refDocId).set(
      {
        id: refDocId,
        referrerUid: cleanReferrer,
        refereeUid: decoded.uid,
        refereeRole,
        rewardInr,
        status: 'PENDING_FIRST_ORDER',
        createdAt: nowIso,
      },
      { merge: true }
    );

    return NextResponse.json({ ok: true, referralId: refDocId, rewardInr });
  } catch (error) {
    console.error('Referral registration error:', error);
    return NextResponse.json({ error: 'Failed to register referral' }, { status: 500 });
  }
}