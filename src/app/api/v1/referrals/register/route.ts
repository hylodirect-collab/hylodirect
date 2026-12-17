import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';

export async function POST(req: NextRequest) {
  try {
    const decoded = await requireApiIdentity(req);
    const { referrerUid } = (await req.json()) as { referrerUid?: string };

    const cleanReferrer = (referrerUid || '').trim();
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

    const currentStoredRole = existingUser.exists ? existingUser.data()?.role : undefined;
    if (
      decoded.role === 'admin' ||
      decoded.role === 'runner' ||
      currentStoredRole === 'admin' ||
      currentStoredRole === 'runner' ||
      typeof existingUser.data()?.adminRole === 'string'
    ) {
      return NextResponse.json({ ok: true, skipped: 'PRIVILEGED_ROLE' });
    }

    const refereeRole: 'customer' | 'vendor' =
      decoded.role === 'vendor' || currentStoredRole === 'vendor' ? 'vendor' : 'customer';

    const ruleSnap = await adminDb.collection('referral_rules').doc('default').get();
    const rule = ruleSnap.exists
      ? ruleSnap.data()!
      : { customerRewardInr: 25, storeRewardInr: 50, minOrderInr: 149, isActive: true };

    const rewardInr =
      refereeRole === 'vendor'
        ? Number(rule.storeRewardInr || 50)
        : Number(rule.customerRewardInr || 25);

    const nowIso = new Date().toISOString();
    const userPatch: Record<string, unknown> = {
      referredByUid: cleanReferrer,
      walletBalance: Number(existingUser.data()?.walletBalance || 0),
      updatedAt: nowIso,
    };
    if (!existingUser.exists || !currentStoredRole) {
      userPatch.role = refereeRole;
    }
    await userRef.set(userPatch, { merge: true });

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
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Referral registration error:', error);
    return NextResponse.json({ error: 'Failed to register referral' }, { status: 500 });
  }
}