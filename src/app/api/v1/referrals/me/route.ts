import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  ensureUserReferralCode,
  getCachedReferralConfig,
} from '@/lib/platform/referrals.server';
import type { ReferralRecord } from '@/types/growth';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const recentReferralsPromise = adminDb
      .collection('referrals')
      .where('referrerUid', '==', identity.uid)
      .orderBy('createdAt', 'desc')
      .limit(15)
      .get()
      .catch(async (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('FAILED_PRECONDITION') && !msg.includes('requires an index')) {
          throw err;
        }
        return adminDb
          .collection('referrals')
          .where('referrerUid', '==', identity.uid)
          .limit(15)
          .get();
      });

    const [codeRecord, config, invitedAgg, qualifiedAgg, recentSnap, couponsSnap] =
      await Promise.all([
        ensureUserReferralCode(identity.uid),
        getCachedReferralConfig(),
        adminDb
          .collection('referrals')
          .where('referrerUid', '==', identity.uid)
          .count()
          .get(),
        adminDb
          .collection('referrals')
          .where('referrerUid', '==', identity.uid)
          .where('status', '==', 'CREDITED')
          .count()
          .get(),
        recentReferralsPromise,
        adminDb
          .collection('promotional_offers')
          .where('targeting.restrictedToUid', '==', identity.uid)
          .limit(10)
          .get(),
      ]);

    const recentReferrals = recentSnap.docs
      .map((doc) => {
        const r = doc.data() as ReferralRecord;
        return {
          id: doc.id,
          refereeRole: r.refereeRole || 'customer',
          status: r.status,
          rewardInr: Number(r.rewardInr || 0),
          rewardPlanDaysAdded: Number(r.rewardPlanDaysAdded || 0),
          rewardDuesCreditedInr: Number(r.rewardDuesCreditedInr || 0),
          rewardCouponCode: r.rewardCouponCode || undefined,
          createdAt: r.createdAt,
          creditedAt: r.creditedAt || undefined,
        };
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const userSnap = await adminDb.collection('users').doc(identity.uid).get();
    const earnedInr = Number(userSnap.get('referralEarnedInr') || 0);
    const rewardsGranted = Number(userSnap.get('referralRewardsGranted') || 0);
    const walletBalance = Math.max(0, Number(userSnap.get('walletBalance') || 0));

    const nowMs = Date.now();
    const rewardCoupons = couponsSnap.docs
      .map((doc) => {
        const d = doc.data();
        const coupon = (d.coupon || {}) as Record<string, unknown>;
        const schedule = (d.schedule || {}) as Record<string, unknown>;
        const code = String(coupon.code || '').trim();
        const endAt = typeof schedule.endAt === 'string' ? schedule.endAt : '';
        const endMs = endAt ? Date.parse(endAt) : NaN;
        const maxRed = Number(coupon.maxRedemptions || 1);
        const usedRed = Number(coupon.redemptionCount || 0);
        if (!code || d.status !== 'live' || usedRed >= maxRed || (!Number.isNaN(endMs) && nowMs > endMs)) {
          return null;
        }
        return {
          code,
          discountValue: Number(coupon.discountValue || 0),
          minOrderValue: Number(coupon.minOrderValue || 0),
          expiresAt: endAt,
        };
      })
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    const earnedPlanDays = recentReferrals.reduce(
      (sum, r) => sum + (r.status === 'CREDITED' ? r.rewardPlanDaysAdded : 0),
      0
    );
    const duesCreditedInr = recentReferrals.reduce(
      (sum, r) => sum + (r.status === 'CREDITED' ? r.rewardDuesCreditedInr : 0),
      0
    );

    return NextResponse.json(
      {
        code: codeRecord.code,
        type: codeRecord.type,
        summary: {
          invitedCount: Number(invitedAgg.data().count || 0),
          qualifiedCount: Number(qualifiedAgg.data().count || 0),
          rewardsGranted,
          earnedInr,
          walletBalance,
          earnedPlanDays,
          duesCreditedInr,
        },
        recentReferrals,
        rewardCoupons,
        rules: {
          isActive: config.isActive,
          customerRewardInr: config.customerRewardInr,
          storeRewardInr: config.storeRewardInr,
          sellerPlanExtensionDays: config.sellerPlanExtensionDays,
          minOrderInr: config.minOrderInr,
          maxPerOrderInr: config.maxPerOrderInr ?? 50,
          maxRewardsPerReferrer: config.maxRewardsPerReferrer,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[referrals/me GET] error:', error);
    return NextResponse.json({ error: 'Could not load referral details.' }, { status: 500 });
  }
}
