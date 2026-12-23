import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import {
  getCachedReferralConfig,
  normalizePhoneE164,
  sanitizeReferralCodeInput,
} from '@/lib/platform/referrals.server';
import type { ReferralCodeRecord } from '@/types/growth';

export async function POST(req: NextRequest) {
  try {
    const decoded = await requireApiIdentity(req);
    const body = (await req.json().catch(() => ({}))) as {
      referralCode?: string;
      referrerUid?: string;
    };

    const rawCode = sanitizeReferralCodeInput(body.referralCode || body.referrerUid);
    if (!rawCode) {
      return NextResponse.json({ ok: true, skipped: 'INVALID_OR_EMPTY_CODE' });
    }

    const config = await getCachedReferralConfig();
    if (!config.isActive) {
      return NextResponse.json({ ok: true, skipped: 'REFERRAL_PROGRAM_PAUSED' });
    }

    // Resolve opaque referral_codes/{code} first (never allow arbitrary UID spoofing if invalid)
    const codeSnap = await adminDb.collection('referral_codes').doc(rawCode).get();
    if (!codeSnap.exists || codeSnap.get('active') !== true) {
      return NextResponse.json({ ok: true, skipped: 'UNKNOWN_REFERRAL_CODE' });
    }
    const codeData = codeSnap.data() as ReferralCodeRecord;
    const referrerUid = String(codeData.referrerUid || '').trim();
    if (!referrerUid) {
      return NextResponse.json({ ok: true, skipped: 'UNKNOWN_REFERRAL_CODE' });
    }

    if (referrerUid === decoded.uid) {
      return NextResponse.json({ ok: false, reason: 'SELF_REFERRAL_BLOCKED' });
    }

    const identityRoles = getIdentityRoles(decoded);
    if (identityRoles.includes('admin') || identityRoles.includes('runner')) {
      return NextResponse.json({ ok: true, skipped: 'PRIVILEGED_ROLE' });
    }

    // Check prior orders outside TX (bounded limit 1) so returning customers cannot retroactively claim
    const priorOrdersSnap = await adminDb
      .collection('orders')
      .where('customerUid', '==', decoded.uid)
      .limit(3)
      .get();
    const hasPriorOrder = priorOrdersSnap.docs.some(
      (d) => !['CANCELLED', 'REJECTED', 'AUTO_CANCELLED'].includes(String(d.get('status') || ''))
    );
    if (hasPriorOrder) {
      return NextResponse.json({ ok: true, skipped: 'EXISTING_CUSTOMER' });
    }

    const nowIso = new Date().toISOString();
    const tokenPhoneE164 = normalizePhoneE164(decoded.phone_number);

    const txOutcome = await adminDb.runTransaction(async (tx) => {
      const referralRef = adminDb.collection('referrals').doc(decoded.uid);
      const userRef = adminDb.collection('users').doc(decoded.uid);
      const referrerUserRef = adminDb.collection('users').doc(referrerUid);
      const referrerStoreRef = adminDb.collection('stores').doc(referrerUid);
      const refereeStoreRef = adminDb.collection('stores').doc(decoded.uid);

      const [existingRefSnap, userSnap, referrerUserSnap, referrerStoreSnap, refereeStoreSnap] =
        await Promise.all([
          tx.get(referralRef),
          tx.get(userRef),
          tx.get(referrerUserRef),
          tx.get(referrerStoreRef),
          tx.get(refereeStoreRef),
        ]);

      if (existingRefSnap.exists || userSnap.get('referredByUid')) {
        return { ok: true as const, skipped: 'ALREADY_REFERRED' };
      }

      if (!referrerUserSnap.exists) {
        return { ok: true as const, skipped: 'REFERRER_NOT_FOUND' };
      }

      const currentStoredRole = userSnap.exists ? userSnap.get('role') : undefined;
      if (
        currentStoredRole === 'admin' ||
        currentStoredRole === 'runner' ||
        typeof userSnap.get('adminRole') === 'string'
      ) {
        return { ok: true as const, skipped: 'PRIVILEGED_ROLE' };
      }

      if (refereeStoreSnap.exists && Boolean(refereeStoreSnap.get('isApproved'))) {
        return { ok: true as const, skipped: 'EXISTING_APPROVED_STORE' };
      }

      const referrerPhones = new Set(
        [
          normalizePhoneE164(referrerUserSnap.get('phone')),
          normalizePhoneE164(referrerStoreSnap.exists ? referrerStoreSnap.get('phone') : ''),
        ].filter(Boolean)
      );
      const refereePhoneE164 =
        tokenPhoneE164 || normalizePhoneE164(userSnap.exists ? userSnap.get('phone') : '');

      if (refereePhoneE164 && referrerPhones.has(refereePhoneE164)) {
        return { ok: false as const, reason: 'SELF_REFERRAL_BLOCKED' };
      }

      const rewardsGranted = Number(referrerUserSnap.get('referralRewardsGranted') || 0);
      if (rewardsGranted >= config.maxRewardsPerReferrer) {
        return { ok: true as const, skipped: 'CAP_REACHED' };
      }

      const refereeRole: 'customer' | 'vendor' =
        identityRoles.includes('vendor') || currentStoredRole === 'vendor' || refereeStoreSnap.exists
          ? 'vendor'
          : 'customer';
      const estimatedRewardInr =
        refereeRole === 'vendor' ? config.storeRewardInr : config.customerRewardInr;

      tx.set(
        userRef,
        {
          referredByUid: referrerUid,
          referredByCode: rawCode,
          walletBalance: Number(userSnap.get('walletBalance') || 0),
          ...(!userSnap.exists || !currentStoredRole ? { role: refereeRole } : {}),
          updatedAt: nowIso,
        },
        { merge: true }
      );

      tx.set(referralRef, {
        id: decoded.uid,
        referralCode: rawCode,
        referrerUid,
        referrerStoreId: codeData.referrerStoreId || (referrerStoreSnap.exists ? referrerUid : null),
        referrerType: codeData.type || (referrerStoreSnap.exists ? 'store' : 'customer'),
        referredUid: decoded.uid,
        refereeUid: decoded.uid,
        ...(refereePhoneE164 ? { referredPhoneE164: refereePhoneE164 } : {}),
        refereeRole,
        qualifyingEvent: refereeRole === 'vendor' ? 'STORE_APPROVED' : 'FIRST_COMPLETED_ORDER',
        rewardInr: estimatedRewardInr,
        status: 'PENDING',
        createdAt: nowIso,
      });

      return {
        ok: true as const,
        referralId: decoded.uid,
        rewardInr: estimatedRewardInr,
      };
    });

    return NextResponse.json(txOutcome, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[referrals/register POST] error:', error);
    return NextResponse.json({ error: 'Failed to register referral' }, { status: 500 });
  }
}
