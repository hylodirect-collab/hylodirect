import 'server-only';

import crypto from 'node:crypto';
import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import { getPlatformSettings, pushUserNotification } from '@/lib/platform/settings.server';
import type { ReferralCodeRecord, ReferralRecord, ReferralRuleConfig } from '@/types/growth';

export const REFERRAL_CONFIG_COLLECTION = 'platform_config';
export const REFERRAL_CONFIG_DOC_ID = 'referrals';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export const DEFAULT_REFERRAL_CONFIG: ReferralRuleConfig = {
  id: 'default',
  customerRewardInr: 25,
  storeRewardInr: 50,
  sellerPlanExtensionDays: 7,
  minOrderInr: 149,
  maxPerOrderInr: 50,
  maxRewardsPerReferrer: 10,
  isActive: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export function computeMaxRedeemableReferralCredit(params: {
  walletBalance: number;
  subtotal: number;
  maxPerOrderInr: number;
  minOrderInr?: number;
  preReferralPayable?: number;
  isActive?: boolean;
}): number {
  if (params.isActive === false) return 0;
  const minOrder = Math.max(149, Math.floor(Number(params.minOrderInr ?? DEFAULT_REFERRAL_CONFIG.minOrderInr)));
  const subtotal = Math.max(0, Number(params.subtotal || 0));
  if (subtotal < minOrder) return 0;
  const wallet = Math.max(0, Math.floor(Number(params.walletBalance || 0)));
  const maxPerOrder = Math.max(0, Math.floor(Number(params.maxPerOrderInr || 0)));
  const twentyPercentCap = Math.max(0, Math.floor(subtotal * 0.2));
  const payableCap =
    params.preReferralPayable !== undefined
      ? Math.max(0, Math.floor(Number(params.preReferralPayable || 0)))
      : Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(wallet, maxPerOrder, twentyPercentCap, payableCap));
}

export function sanitizeReferralCodeInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{6,32}$/.test(clean)) return null;
  return clean;
}

export function normalizePhoneE164(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  return '';
}

function generateOpaqueCode(prefix = 'HYL', randomLen = 6): string {
  const bytes = crypto.randomBytes(randomLen);
  let out = prefix;
  for (let i = 0; i < randomLen; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function sanitizeReferralConfig(raw: unknown): ReferralRuleConfig {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const customerRewardInr = Math.max(
    0,
    Math.min(5000, Math.round(Number(r.customerRewardInr ?? DEFAULT_REFERRAL_CONFIG.customerRewardInr) || 0))
  );
  const storeRewardInr = Math.max(
    0,
    Math.min(5000, Math.round(Number(r.storeRewardInr ?? DEFAULT_REFERRAL_CONFIG.storeRewardInr) || 0))
  );
  const sellerPlanExtensionDays = Math.max(
    0,
    Math.min(180, Math.round(Number(r.sellerPlanExtensionDays ?? DEFAULT_REFERRAL_CONFIG.sellerPlanExtensionDays) || 0))
  );
  const minOrderInr = Math.max(
    0,
    Math.min(10000, Math.round(Number(r.minOrderInr ?? DEFAULT_REFERRAL_CONFIG.minOrderInr) || 0))
  );
  const maxPerOrderInr = Math.max(
    0,
    Math.min(5000, Math.round(Number(r.maxPerOrderInr ?? DEFAULT_REFERRAL_CONFIG.maxPerOrderInr ?? 50) || 0))
  );
  const maxRewardsPerReferrer = Math.max(
    1,
    Math.min(200, Math.round(Number(r.maxRewardsPerReferrer ?? DEFAULT_REFERRAL_CONFIG.maxRewardsPerReferrer) || 10))
  );
  return {
    id: 'default',
    customerRewardInr,
    storeRewardInr,
    sellerPlanExtensionDays,
    minOrderInr,
    maxPerOrderInr,
    maxRewardsPerReferrer,
    isActive: r.isActive !== false,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : new Date().toISOString(),
  };
}

export const getCachedReferralConfig = unstable_cache(
  async (): Promise<ReferralRuleConfig> => {
    const configSnap = await adminDb
      .collection(REFERRAL_CONFIG_COLLECTION)
      .doc(REFERRAL_CONFIG_DOC_ID)
      .get();
    if (configSnap.exists) {
      return sanitizeReferralConfig(configSnap.data());
    }

    const legacySnap = await adminDb.collection('referral_rules').doc('default').get();
    if (legacySnap.exists) {
      return sanitizeReferralConfig(legacySnap.data());
    }
    return { ...DEFAULT_REFERRAL_CONFIG };
  },
  ['hylo-cached-referral-config-v1'],
  {
    tags: [CACHE_TAGS.SETTINGS, CACHE_TAGS.PLANS],
    revalidate: 300,
  }
);

export async function saveReferralConfig(
  input: Partial<ReferralRuleConfig>,
  actorEmail: string
): Promise<ReferralRuleConfig> {
  const nowIso = new Date().toISOString();
  const next = sanitizeReferralConfig({
    ...input,
    updatedAt: nowIso,
  });
  await Promise.all([
    adminDb
      .collection(REFERRAL_CONFIG_COLLECTION)
      .doc(REFERRAL_CONFIG_DOC_ID)
      .set(
        {
          ...next,
          updatedBy: actorEmail,
        },
        { merge: true }
      ),
    adminDb
      .collection('referral_rules')
      .doc('default')
      .set(next, { merge: true }),
  ]);
  revalidateCacheTags([CACHE_TAGS.SETTINGS, CACHE_TAGS.PLANS, CACHE_TAGS.ADMIN_OVERVIEW]);
  return next;
}

export async function ensureUserReferralCode(uid: string): Promise<ReferralCodeRecord> {
  const userRef = adminDb.collection('users').doc(uid);
  const storeRef = adminDb.collection('stores').doc(uid);

  const [userSnap, storeSnap] = await Promise.all([userRef.get(), storeRef.get()]);
  const existingCode = sanitizeReferralCodeInput(userSnap.get('referralCode'));
  const hasStore = storeSnap.exists;
  const type: 'customer' | 'store' = hasStore ? 'store' : 'customer';

  if (existingCode) {
    const codeRef = adminDb.collection('referral_codes').doc(existingCode);
    const codeSnap = await codeRef.get();
    if (codeSnap.exists && codeSnap.get('referrerUid') === uid) {
      const data = codeSnap.data() as ReferralCodeRecord;
      if (hasStore && data.type !== 'store') {
        await codeRef.set({ type: 'store', referrerStoreId: uid, active: true }, { merge: true });
        return { ...data, type: 'store', referrerStoreId: uid, active: true };
      }
      return data;
    }
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateOpaqueCode('HYL', 6);
    const codeRef = adminDb.collection('referral_codes').doc(candidate);
    const nowIso = new Date().toISOString();

    const created = await adminDb.runTransaction(async (tx) => {
      const [uSnap, sSnap, cSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(storeRef),
        tx.get(codeRef),
      ]);
      const already = sanitizeReferralCodeInput(uSnap.get('referralCode'));
      if (already) {
        const existingRef = adminDb.collection('referral_codes').doc(already);
        const existingCodeSnap = await tx.get(existingRef);
        if (existingCodeSnap.exists && existingCodeSnap.get('referrerUid') === uid) {
          return existingCodeSnap.data() as ReferralCodeRecord;
        }
      }
      if (cSnap.exists) return null;

      const isStore = sSnap.exists;
      const record: ReferralCodeRecord = {
        code: candidate,
        referrerUid: uid,
        referrerStoreId: isStore ? uid : null,
        type: isStore ? 'store' : 'customer',
        active: true,
        createdAt: nowIso,
      };
      tx.set(codeRef, record);
      tx.set(userRef, { referralCode: candidate, updatedAt: nowIso }, { merge: true });
      if (isStore) {
        tx.set(storeRef, { referralCode: candidate }, { merge: true });
      }
      return record;
    });

    if (created) return created;
  }

  throw new Error('Could not allocate a unique referral code.');
}

export interface PreparedReferralAttribution {
  outcome: 'NONE' | 'SELF_REFERRAL_BLOCKED' | 'CAP_REACHED' | 'CREDIT';
  referralRef: FirebaseFirestore.DocumentReference;
  referrerUid?: string;
  referredUid: string;
  referrerStoreRef?: FirebaseFirestore.DocumentReference;
  referrerUserRef?: FirebaseFirestore.DocumentReference;
  rewardInr: number;
  rewardPlanDaysAdded: number;
  rewardDuesCreditedInr: number;
  rewardType?: 'CUSTOMER_COUPON' | 'SELLER_PLAN_AND_DUES';
  rewardCouponCode?: string;
  minOrderInr: number;
  referrerCityId?: string;
  referrerNextDues?: number;
  referrerNextSnapshotLimits?: Record<string, unknown>;
  referrerNextRewardsCount?: number;
  referrerNextEarnedInr?: number;
}

/**
 * Phase 1 of transactional referral attribution (ALL reads before any writes).
 */
export async function prepareReferralAttributionReadsInTransaction(
  tx: FirebaseFirestore.Transaction,
  params: {
    referredUid: string;
    orderSubtotalInr?: number;
    event: 'ORDER_COMPLETED' | 'STORE_APPROVED';
    config: ReferralRuleConfig;
  }
): Promise<PreparedReferralAttribution> {
  const referralRef = adminDb.collection('referrals').doc(params.referredUid);
  if (!params.config.isActive) {
    return {
      outcome: 'NONE',
      referralRef,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  const refSnap = await tx.get(referralRef);
  if (!refSnap.exists) {
    return {
      outcome: 'NONE',
      referralRef,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  const refData = refSnap.data() as ReferralRecord;
  if (refData.status !== 'PENDING' && refData.status !== 'PENDING_FIRST_ORDER') {
    return {
      outcome: 'NONE',
      referralRef,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  if (
    params.event === 'ORDER_COMPLETED' &&
    Number(params.orderSubtotalInr || 0) < params.config.minOrderInr
  ) {
    return {
      outcome: 'NONE',
      referralRef,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  const referrerUid = String(refData.referrerUid || '').trim();
  if (!referrerUid || referrerUid === params.referredUid) {
    return {
      outcome: 'SELF_REFERRAL_BLOCKED',
      referralRef,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  const referrerUserRef = adminDb.collection('users').doc(referrerUid);
  const referredUserRef = adminDb.collection('users').doc(params.referredUid);
  const referrerStoreRef = adminDb.collection('stores').doc(referrerUid);
  const referredStoreRef = adminDb.collection('stores').doc(params.referredUid);

  const [referrerUserSnap, referredUserSnap, referrerStoreSnap, referredStoreSnap] =
    await Promise.all([
      tx.get(referrerUserRef),
      tx.get(referredUserRef),
      tx.get(referrerStoreRef),
      tx.get(referredStoreRef),
    ]);

  if (!referrerUserSnap.exists) {
    return {
      outcome: 'NONE',
      referralRef,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  const referrerPhones = new Set(
    [
      normalizePhoneE164(referrerUserSnap.get('phone')),
      normalizePhoneE164(referrerStoreSnap.exists ? referrerStoreSnap.get('phone') : ''),
    ].filter(Boolean)
  );
  const referredPhones = [
    normalizePhoneE164(refData.referredPhoneE164),
    normalizePhoneE164(referredUserSnap.exists ? referredUserSnap.get('phone') : ''),
    normalizePhoneE164(referredStoreSnap.exists ? referredStoreSnap.get('phone') : ''),
  ].filter(Boolean);

  if (referredPhones.some((p) => referrerPhones.has(p))) {
    return {
      outcome: 'SELF_REFERRAL_BLOCKED',
      referralRef,
      referrerUid,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  const rewardsGranted = Number(referrerUserSnap.get('referralRewardsGranted') || 0);
  if (rewardsGranted >= params.config.maxRewardsPerReferrer) {
    return {
      outcome: 'CAP_REACHED',
      referralRef,
      referrerUid,
      referredUid: params.referredUid,
      rewardInr: 0,
      rewardPlanDaysAdded: 0,
      rewardDuesCreditedInr: 0,
      minOrderInr: params.config.minOrderInr,
    };
  }

  const referrerIsStore =
    referrerStoreSnap.exists && Boolean(referrerStoreSnap.get('isApproved'));

  if (referrerIsStore) {
    const currentDues = Math.max(0, Number(referrerStoreSnap.get('duesBalance') || 0));
    const rewardInr =
      params.event === 'STORE_APPROVED'
        ? params.config.storeRewardInr
        : Math.max(params.config.customerRewardInr, params.config.storeRewardInr);
    const duesCredited = Math.min(currentDues, rewardInr);
    const nextDues = Math.max(0, currentDues - duesCredited);
    const planDaysAdded = params.config.sellerPlanExtensionDays;

    let nextSnapshotLimits: Record<string, unknown> | undefined;
    const rawSnapshot = referrerStoreSnap.get('snapshotLimits');
    if (planDaysAdded > 0) {
      const baseSnap: Record<string, unknown> =
        rawSnapshot && typeof rawSnapshot === 'object'
          ? { ...(rawSnapshot as Record<string, unknown>) }
          : {
              planId: String(referrerStoreSnap.get('subscriptionPlanId') || 'starter'),
              planNameEn: 'Starter',
              maxItems: 50,
              searchBoostWeight: Number(referrerStoreSnap.get('searchBoostWeight') || 1),
              startsAt: new Date().toISOString(),
            };
      const existingExpMs =
        typeof baseSnap.expiresAt === 'string' ? Date.parse(baseSnap.expiresAt) : NaN;
      const baseStartMs =
        !Number.isNaN(existingExpMs) && existingExpMs > Date.now()
          ? existingExpMs
          : Date.now();
      const graceSettings = await getPlatformSettings();
      const graceDays = Math.max(1, Math.min(30, Number(graceSettings.gracePeriodDays ?? 3)));
      const newExpMs = baseStartMs + planDaysAdded * 24 * 60 * 60 * 1000;
      const newGraceMs = newExpMs + graceDays * 24 * 60 * 60 * 1000;
      nextSnapshotLimits = {
        ...baseSnap,
        expiresAt: new Date(newExpMs).toISOString(),
        graceUntil: new Date(newGraceMs).toISOString(),
      };
    }

    return {
      outcome: 'CREDIT',
      referralRef,
      referrerUid,
      referredUid: params.referredUid,
      referrerStoreRef,
      referrerUserRef,
      rewardInr,
      rewardPlanDaysAdded: planDaysAdded,
      rewardDuesCreditedInr: duesCredited,
      rewardType: 'SELLER_PLAN_AND_DUES',
      minOrderInr: params.config.minOrderInr,
      referrerCityId: String(referrerStoreSnap.get('cityId') || 'shiggaon'),
      referrerNextDues: nextDues,
      referrerNextSnapshotLimits: nextSnapshotLimits,
      referrerNextRewardsCount: rewardsGranted + 1,
      referrerNextEarnedInr: Number(referrerUserSnap.get('referralEarnedInr') || 0) + rewardInr,
    };
  }

  const couponRewardInr =
    params.event === 'STORE_APPROVED'
      ? Math.max(params.config.customerRewardInr, params.config.storeRewardInr)
      : params.config.customerRewardInr;
  const rewardCouponCode = generateOpaqueCode('REF', 7);

  return {
    outcome: 'CREDIT',
    referralRef,
    referrerUid,
    referredUid: params.referredUid,
    referrerUserRef,
    rewardInr: couponRewardInr,
    rewardPlanDaysAdded: 0,
    rewardDuesCreditedInr: 0,
    rewardType: 'CUSTOMER_COUPON',
    rewardCouponCode,
    minOrderInr: params.config.minOrderInr,
    referrerNextRewardsCount: rewardsGranted + 1,
    referrerNextEarnedInr:
      Number(referrerUserSnap.get('referralEarnedInr') || 0) + couponRewardInr,
  };
}

/**
 * Phase 2 of transactional referral attribution (writes only).
 */
export function applyReferralAttributionWritesInTransaction(
  tx: FirebaseFirestore.Transaction,
  prepared: PreparedReferralAttribution,
  context: {
    nowIso: string;
    orderId?: string;
    storeId?: string;
  }
): { creditedInr: number; planDaysAdded: number; couponCode?: string } {
  if (prepared.outcome === 'NONE') {
    return { creditedInr: 0, planDaysAdded: 0 };
  }
  if (prepared.outcome === 'SELF_REFERRAL_BLOCKED') {
    tx.update(prepared.referralRef, {
      status: 'SELF_REFERRAL_BLOCKED',
      updatedAt: context.nowIso,
    });
    return { creditedInr: 0, planDaysAdded: 0 };
  }
  if (prepared.outcome === 'CAP_REACHED') {
    tx.update(prepared.referralRef, {
      status: 'CAP_REACHED',
      updatedAt: context.nowIso,
    });
    return { creditedInr: 0, planDaysAdded: 0 };
  }

  if (prepared.referrerUserRef && prepared.referrerUid) {
    tx.set(
      prepared.referrerUserRef,
      {
        referralRewardsGranted: prepared.referrerNextRewardsCount ?? 1,
        referralEarnedInr: prepared.referrerNextEarnedInr ?? prepared.rewardInr,
        updatedAt: context.nowIso,
      },
      { merge: true }
    );
  }

  if (
    prepared.rewardType === 'SELLER_PLAN_AND_DUES' &&
    prepared.referrerStoreRef
  ) {
    const storePatch: Record<string, unknown> = {
      updatedAt: context.nowIso,
    };
    if (typeof prepared.referrerNextDues === 'number') {
      storePatch.duesBalance = prepared.referrerNextDues;
    }
    if (prepared.referrerNextSnapshotLimits) {
      storePatch.snapshotLimits = prepared.referrerNextSnapshotLimits;
    }
    tx.set(prepared.referrerStoreRef, storePatch, { merge: true });
  }

  if (
    prepared.rewardType === 'CUSTOMER_COUPON' &&
    prepared.rewardCouponCode &&
    prepared.referrerUid &&
    prepared.rewardInr > 0
  ) {
    const offerRef = adminDb
      .collection('promotional_offers')
      .doc(`ref_${prepared.rewardCouponCode}`);
    const endAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
    tx.set(offerRef, {
      id: offerRef.id,
      campaignName: `Referral Reward (${prepared.rewardCouponCode})`,
      audience: 'customer',
      placements: [],
      status: 'live',
      priority: 1,
      displayOrder: 99,
      offerType: 'discount',
      themeColor: '#1E3A8A',
      copy: {
        title: { en: `₹${prepared.rewardInr} Referral Reward`, kn: `₹${prepared.rewardInr} ರೇಫರಲ್ ಬಹುಮಾನ` },
        subtitle: { en: 'Unlocked from your friend’s first qualifying milestone', kn: 'ನಿಮ್ಮ ಸ್ನೇಹಿತರ ಮೊದಲ ಆರ್ಡರ್‌ನಿಂದ ಲಭ್ಯವಾಗಿದೆ' },
        badge: { en: 'Referral Reward', kn: 'ರೇಫರಲ್ ಬಹುಮಾನ' },
        ctaLabel: { en: 'Apply at Checkout', kn: 'ಚೆಕ್‌ಔಟ್‌ನಲ್ಲಿ ಬಳಸಿ' },
      },
      cta: { destinationType: 'route', destinationValue: '/checkout' },
      media: {
        url: '/assets/branding/logo/logo.svg',
        type: 'image',
        altText: 'HyloDirect Referral Reward',
        aspectRatio: '16:9',
      },
      coupon: {
        code: prepared.rewardCouponCode,
        discountType: 'flat',
        discountValue: prepared.rewardInr,
        minOrderValue: prepared.minOrderInr,
        maxRedemptions: 1,
        redemptionCount: 0,
        perUserLimit: 1,
        newUserOnly: false,
      },
      targeting: {
        userSegment: 'all',
        cityId: 'shiggaon',
        pincodes: [],
        restrictedToUid: prepared.referrerUid,
      },
      schedule: {
        startAt: context.nowIso,
        endAt,
        timezone: 'Asia/Kolkata',
      },
      createdBy: 'system_referral',
      updatedBy: 'system_referral',
      createdAt: context.nowIso,
      updatedAt: context.nowIso,
    });
  }

  tx.update(prepared.referralRef, {
    status: 'CREDITED',
    rewardInr: prepared.rewardInr,
    rewardType: prepared.rewardType,
    ...(prepared.rewardCouponCode ? { rewardCouponCode: prepared.rewardCouponCode } : {}),
    ...(prepared.rewardPlanDaysAdded > 0
      ? { rewardPlanDaysAdded: prepared.rewardPlanDaysAdded }
      : {}),
    ...(prepared.rewardDuesCreditedInr > 0
      ? { rewardDuesCreditedInr: prepared.rewardDuesCreditedInr }
      : {}),
    ...(context.orderId ? { creditedOrderId: context.orderId } : {}),
    ...(context.storeId ? { creditedStoreId: context.storeId } : {}),
    creditedAt: context.nowIso,
    updatedAt: context.nowIso,
  });

  return {
    creditedInr: prepared.rewardInr,
    planDaysAdded: prepared.rewardPlanDaysAdded,
    couponCode: prepared.rewardCouponCode,
  };
}

export async function finalizeReferralAttributionSideEffects(
  prepared: PreparedReferralAttribution
): Promise<void> {
  if (prepared.outcome !== 'CREDIT' || !prepared.referrerUid) return;

  if (prepared.referrerCityId) {
    revalidateCacheTags([
      CACHE_TAGS.STORES,
      storeTag(prepared.referrerUid),
      cityCatalogTag(prepared.referrerCityId),
    ]);
  }

  const title =
    prepared.rewardType === 'SELLER_PLAN_AND_DUES'
      ? 'Referral reward credited to your store!'
      : 'You unlocked a referral reward coupon!';

  const message =
    prepared.rewardType === 'SELLER_PLAN_AND_DUES'
      ? `Your referral qualified! ${
          prepared.rewardDuesCreditedInr > 0
            ? `INR ${prepared.rewardDuesCreditedInr} dues credit`
            : `INR ${prepared.rewardInr} reward`
        }${
          prepared.rewardPlanDaysAdded > 0
            ? ` + ${prepared.rewardPlanDaysAdded} plan extension days`
            : ''
        } applied to your store.`
      : `Your referral qualified! Use single-use coupon ${prepared.rewardCouponCode} for ₹${prepared.rewardInr} off on orders ₹${prepared.minOrderInr}+.`;

  await pushUserNotification({
    uid: prepared.referrerUid,
    title,
    message,
    category: 'system',
    referenceId: prepared.rewardCouponCode || prepared.referredUid,
    actionHref:
      prepared.rewardType === 'SELLER_PLAN_AND_DUES'
        ? '/en/vendor/dashboard'
        : '/en/account',
  }).catch(() => undefined);
}
