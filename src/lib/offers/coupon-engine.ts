import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import type { PromotionalOffer } from '@/types/promotional-offers';
import { stripUndefined } from './clean-firestore';
import { evaluateOfferActiveWindow } from './coupon-active';

export interface CouponCartItemInput {
  storeItemId: string;
  categoryId?: string;
  lineTotal: number;
  isCombo?: boolean;
}

export interface CouponValidationInput {
  code: string;
  subtotal: number;
  deliveryFee?: number;
  userId?: string | null;
  pincode?: string | null;
  items?: CouponCartItemInput[];
  locale?: 'en' | 'kn';
}

export type CouponReasonCode =
  | 'COUPON_APPLIED'
  | 'EMPTY_CODE'
  | 'INVALID_CODE'
  | 'INACTIVE'
  | 'EXPIRED'
  | 'NOT_YET_ACTIVE'
  | 'PINCODE_MISMATCH'
  | 'ITEM_NOT_ELIGIBLE'
  | 'MIN_ORDER_NOT_MET'
  | 'USAGE_LIMIT_REACHED'
  | 'FIRST_ORDER_ONLY'
  | 'SIGN_IN_REQUIRED'
  | 'USER_LIMIT_REACHED'
  | 'ALREADY_FREE_DELIVERY'
  | 'COUPON_NOT_APPLICABLE_TO_BUNDLES';

export interface CouponValidationResult {
  valid: boolean;
  reasonCode?: CouponReasonCode;
  reason?: string;
  shortfallInr?: number;
  minOrderValue?: number;
  eligibleSubtotal?: number;
  excludedBundlesSubtotal?: number;
  offerId?: string;
  campaignName?: string;
  code?: string;
  discountType?: 'flat' | 'percent' | 'free_delivery';
  discountAmount: number;
  itemDiscountAmount?: number;
  deliveryDiscountAmount?: number;
  totalSavingsAmount?: number;
  waivesDelivery: boolean;
  finalPayable: number;
}

const NON_COUNTING_ORDER_STATUSES = new Set([
  'CANCELLED',
  'REJECTED',
  'EXPIRED',
  'AUTO_CANCELLED',
]);

function getTodayIST(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + istOffsetMs).toISOString().slice(0, 10);
}

function pickBestOfferMatch(matches: PromotionalOffer[]): PromotionalOffer | null {
  if (matches.length === 0) return null;
  const nowMs = Date.now();
  const rank = (offer: PromotionalOffer): number => {
    const check = evaluateOfferActiveWindow(offer, nowMs);
    if (check.active) return 0; // Prefer live + inside schedule window
    if (offer.status === 'live' && check.state === 'upcoming') return 1;
    if (offer.status === 'scheduled') return 2;
    if (offer.status === 'live' && check.state === 'expired') return 3;
    return 4; // Archived / paused / draft last (never shadow a live duplicate)
  };
  return [...matches].sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  })[0];
}

export async function findOfferByCouponCode(code: string): Promise<PromotionalOffer | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;

  // Fetch up to 20 matching docs so archived/paused duplicates never shadow a live coupon
  const directSnap = await adminDb
    .collection('promotional_offers')
    .where('coupon.code', '==', normalized)
    .limit(20)
    .get();
  if (!directSnap.empty) {
    const matches = directSnap.docs.map((doc) => ({
      ...(doc.data() as Omit<PromotionalOffer, 'id'>),
      id: doc.id,
    }));
    return pickBestOfferMatch(matches);
  }

  // Bounded fallback scan for legacy offers with non-normalized code casing
  const snapshot = await adminDb.collection('promotional_offers').limit(50).get();
  const fallbackMatches: PromotionalOffer[] = [];
  for (const d of snapshot.docs) {
    const raw = d.data() as Omit<PromotionalOffer, 'id'>;
    if ((raw.coupon?.code || '').trim().toUpperCase() === normalized) {
      fallbackMatches.push({ ...raw, id: d.id });
    }
  }
  return pickBestOfferMatch(fallbackMatches);
}

function computeDiscount(
  offer: PromotionalOffer,
  eligibleSubtotal: number,
  deliveryFee: number
): {
  itemDiscountAmount: number;
  deliveryDiscountAmount: number;
  waivesDelivery: boolean;
} {
  const dType = offer.coupon?.discountType || 'flat';
  const dVal = Math.max(0, Number(offer.coupon?.discountValue || 0));

  if (dType === 'free_delivery') {
    const waived = Math.max(0, deliveryFee);
    return {
      itemDiscountAmount: 0,
      deliveryDiscountAmount: waived,
      waivesDelivery: waived > 0,
    };
  }
  if (dType === 'percent') {
    const rawPct = Math.round((eligibleSubtotal * Math.min(100, dVal)) / 100);
    return {
      itemDiscountAmount: Math.min(eligibleSubtotal, Math.max(0, rawPct)),
      deliveryDiscountAmount: 0,
      waivesDelivery: false,
    };
  }
  return {
    itemDiscountAmount: Math.min(eligibleSubtotal, dVal),
    deliveryDiscountAmount: 0,
    waivesDelivery: false,
  };
}

export async function validateCouponEligibility(
  input: CouponValidationInput
): Promise<CouponValidationResult> {
  const isKn = input.locale === 'kn';
  const normalized = (input.code || '').trim().toUpperCase();
  const subtotal = Math.max(0, Number(input.subtotal || 0));
  const deliveryFee = Math.max(0, Number(input.deliveryFee || 0));
  const baseTotal = subtotal + deliveryFee;

  const fail = (
    reasonCode: CouponReasonCode,
    reason: string,
    extra: Partial<CouponValidationResult> = {}
  ): CouponValidationResult => ({
    valid: false,
    reasonCode,
    reason,
    discountAmount: 0,
    itemDiscountAmount: 0,
    deliveryDiscountAmount: 0,
    totalSavingsAmount: 0,
    waivesDelivery: false,
    finalPayable: baseTotal,
    ...extra,
  });

  if (!normalized) {
    return fail(
      'EMPTY_CODE',
      isKn ? 'ದಯವಿಟ್ಟು ಕೂಪನ್ ಕೋಡ್ ನಮೂದಿಸಿ.' : 'Please enter a coupon code.'
    );
  }

  const offer = await findOfferByCouponCode(normalized);
  if (!offer || !offer.coupon?.code) {
    return fail(
      'INVALID_CODE',
      isKn
        ? 'ಈ ಕೂಪನ್ ಕಂಡುಬಂದಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೋಡ್ ಪರಿಶೀಲಿಸಿ.'
        : "We couldn't find this coupon. Please check the code."
    );
  }

  const activeCheck = evaluateOfferActiveWindow(offer);
  if (activeCheck.state === 'inactive') {
    return fail(
      'INACTIVE',
      isKn
        ? 'ಈ ಪ್ರೋಮೋ ಆಫರ್ ಪ್ರಸ್ತುತ ಸಕ್ರಿಯವಾಗಿಲ್ಲ.'
        : 'This promotional offer is not currently active.'
    );
  }
  if (activeCheck.state === 'expired') {
    return fail(
      'EXPIRED',
      isKn
        ? 'ಈ ಕೂಪನ್ ಅವಧಿ ಮುಗಿದಿದೆ. ಲಭ್ಯವಿರುವ ಇತರ ಆಫರ್‌ಗಳನ್ನು ನೋಡಿ.'
        : 'This coupon has expired. Explore other available offers.'
    );
  }
  if (activeCheck.state === 'upcoming') {
    return fail(
      'NOT_YET_ACTIVE',
      isKn
        ? 'ಈ ಕೂಪನ್ ಇನ್ನೂ ಪ್ರಾರಂಭವಾಗಿಲ್ಲ.'
        : 'This coupon offer has not started yet.'
    );
  }

  if (offer.targeting?.restrictedToUid) {
    if (!input.userId) {
      return fail(
        'SIGN_IN_REQUIRED',
        isKn
          ? 'ಈ ರೇಫರಲ್ ಕೂಪನ್ ಬಳಸಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.'
          : 'Sign in to apply this referral reward coupon.'
      );
    }
    if (input.userId !== offer.targeting.restrictedToUid) {
      return fail(
        'INVALID_CODE',
        isKn
          ? 'ಈ ರೇಫರಲ್ ಕೂಪನ್ ಬೇರೆ ಖಾತೆಗೆ ಸೇರಿದೆ.'
          : 'This referral reward coupon is linked to another account.'
      );
    }
  }

  const cleanPincode = (input.pincode || '').trim();
  const allowedPincodes = (offer.targeting?.pincodes || []).map((p) => p.trim()).filter(Boolean);
  if (cleanPincode && allowedPincodes.length > 0 && !allowedPincodes.includes(cleanPincode)) {
    return fail(
      'PINCODE_MISMATCH',
      isKn
        ? `ಈ ಕೂಪನ್ ${allowedPincodes.join(', ')} ಪಿನ್‌ಕೋಡ್‌ಗಳಿಗೆ ಮಾತ್ರ ಮಾನ್ಯವಾಗಿದೆ.`
        : `This coupon is valid only for pincodes: ${allowedPincodes.join(', ')}.`
    );
  }

  // Exclude combo bundles (bnd_* / isCombo) from coupon eligibility & math
  let individualSubtotal = subtotal;
  let bundleSubtotal = 0;
  let individualItems: CouponCartItemInput[] | undefined = input.items;
  if (Array.isArray(input.items) && input.items.length > 0) {
    individualItems = [];
    let indSum = 0;
    let bndSum = 0;
    for (const item of input.items) {
      const lineAmt = Math.max(0, Number(item.lineTotal || 0));
      const isBundle = Boolean(item.isCombo) || String(item.storeItemId || '').startsWith('bnd_');
      if (isBundle) {
        bndSum += lineAmt;
      } else {
        indSum += lineAmt;
        individualItems.push(item);
      }
    }
    if (individualItems.length === 0) {
      return fail(
        'COUPON_NOT_APPLICABLE_TO_BUNDLES',
        isKn
          ? 'ಕಾಂಬೊ ಮತ್ತು ಬಂಡಲ್‌ಗಳಲ್ಲಿ ಈಗಾಗಲೇ ವಿಶೇಷ ರಿಯಾಯಿತಿ ಸೇರಿದೆ; ಕೂಪನ್‌ಗಳು ಪ್ರತ್ಯೇಕ ಸಾಮಾನುಗಳಿಗೆ ಮಾತ್ರ ಅನ್ವಯಿಸುತ್ತವೆ.'
          : 'Combos & bundles already include value discounts; coupons apply only to individual items.'
      );
    }
    individualSubtotal = indSum;
    bundleSubtotal = bndSum;
  }

  // Category / product restriction check when targeting.storeCategoryIds is specified
  const allowedCategories = (offer.targeting?.storeCategoryIds || []).map((c) => c.trim()).filter(Boolean);
  let eligibleSubtotal = individualSubtotal;
  if (allowedCategories.length > 0 && Array.isArray(individualItems) && individualItems.length > 0) {
    const allowedSet = new Set(allowedCategories);
    const eligibleItems = individualItems.filter(
      (item) => item.categoryId && allowedSet.has(item.categoryId)
    );
    if (eligibleItems.length === 0) {
      return fail(
        'ITEM_NOT_ELIGIBLE',
        isKn
          ? 'ಈ ಆಫರ್ ನಿಮ್ಮ ಬುಟ್ಟಿಯಲ್ಲಿರುವ ಸಾಮಾನುಗಳಿಗೆ ಅನ್ವಯಿಸುವುದಿಲ್ಲ.'
          : "This offer doesn't apply to some items in your cart."
      );
    }
    eligibleSubtotal = eligibleItems.reduce((sum, i) => sum + Math.max(0, Number(i.lineTotal || 0)), 0);
  }

  const minOrder = Number(offer.coupon?.minOrderValue || 0);
  if (minOrder > 0 && eligibleSubtotal < minOrder) {
    const shortfall = Math.ceil(minOrder - eligibleSubtotal);
    return fail(
      'MIN_ORDER_NOT_MET',
      isKn
        ? `ಈ ಆಫರ್ ಪಡೆಯಲು ಇನ್ನೂ ₹${shortfall} ಮೌಲ್ಯದ ಸಾಮಾನು ಸೇರಿಸಿ (ಕನಿಷ್ಠ ₹${minOrder}).`
        : `Add ₹${shortfall} more to unlock this offer (minimum ₹${minOrder}).`,
      { shortfallInr: shortfall, minOrderValue: minOrder }
    );
  }

  const maxRed = Number(offer.coupon?.maxRedemptions || 0);
  const usedRed = Number(offer.coupon?.redemptionCount || 0);
  if (maxRed > 0 && usedRed >= maxRed) {
    return fail(
      'USAGE_LIMIT_REACHED',
      isKn
        ? 'ಈ ಕೂಪನ್ ಬಳಕೆಯ ಮಿತಿ ಪೂರ್ಣಗೊಂಡಿದೆ.'
        : 'This coupon has reached its usage limit.'
    );
  }

  if (offer.coupon?.newUserOnly) {
    if (!input.userId) {
      return fail(
        'SIGN_IN_REQUIRED',
        isKn
          ? 'ಮೊದಲ ಆರ್ಡರ್ ಕೂಪನ್ ಪರಿಶೀಲಿಸಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.'
          : 'Sign in to verify eligibility for this first-order offer.'
      );
    }
    const existingOrders = await adminDb
      .collection('orders')
      .where('customerUid', '==', input.userId)
      .limit(20)
      .get();
    const hasQualifyingPriorOrder = existingOrders.docs.some(
      (doc) => !NON_COUNTING_ORDER_STATUSES.has(String(doc.get('status') || ''))
    );
    if (hasQualifyingPriorOrder) {
      return fail(
        'FIRST_ORDER_ONLY',
        isKn
          ? 'ಈ ಆಫರ್ ನಿಮ್ಮ ಮೊದಲ ಆರ್ಡರ್‌ಗೆ ಮಾತ್ರ ಲಭ್ಯವಿದೆ.'
          : 'This offer is available on your first order.'
      );
    }
  }

  const perUserLimit = Number(offer.coupon?.perUserLimit || 0);
  if (perUserLimit > 0 && input.userId) {
    const redemption = await adminDb
      .collection('promotional_offer_redemptions')
      .doc(`${offer.id}_${input.userId}`)
      .get();
    const usedByUser = redemption.exists ? Number(redemption.get('count') || 0) : 0;

    if (usedByUser >= perUserLimit) {
      return fail(
        'USER_LIMIT_REACHED',
        isKn
          ? `ನೀವು ${normalized} ಕೂಪನ್ ಅನ್ನು ಗರಿಷ್ಠ ${perUserLimit} ಬಾರಿ ಬಳಸಿದ್ದೀರಿ.`
          : `You have already used ${normalized} the maximum ${perUserLimit} time(s).`
      );
    }
  }

  if (offer.coupon?.discountType === 'free_delivery' && deliveryFee <= 0) {
    return fail(
      'ALREADY_FREE_DELIVERY',
      isKn
        ? 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗೆ ಡೆಲಿವರಿ ಈಗಾಗಲೇ ಉಚಿತವಾಗಿದೆ!'
        : 'Delivery is already free on this order — try a discount coupon instead!'
    );
  }

  const { itemDiscountAmount, deliveryDiscountAmount, waivesDelivery } = computeDiscount(
    offer,
    eligibleSubtotal,
    deliveryFee
  );
  const clampedItemDiscount = Math.min(individualSubtotal, itemDiscountAmount);
  const effectiveDelivery = Math.max(0, deliveryFee - deliveryDiscountAmount);
  const cartTotalWithBundles = Math.max(subtotal, individualSubtotal + bundleSubtotal);
  const effectiveItemsSubtotal = Math.max(0, cartTotalWithBundles - clampedItemDiscount);
  const totalSavingsAmount = clampedItemDiscount + deliveryDiscountAmount;
  const finalPayable = Math.max(0, effectiveItemsSubtotal + effectiveDelivery);

  return {
    valid: true,
    reasonCode: 'COUPON_APPLIED',
    reason: isKn
      ? `ಅದ್ಭುತ! ನಿಮ್ಮ ಕೂಪನ್ ಅನ್ವಯಿಸಲಾಗಿದೆ (₹${totalSavingsAmount} ಉಳಿತಾಯ).`
      : waivesDelivery
        ? `Free delivery applied (Saved ₹${deliveryDiscountAmount}).`
        : bundleSubtotal > 0
          ? `Coupon applied to ₹${individualSubtotal} individual items (combos excluded).`
          : `Great! Your coupon has been applied.`,
    offerId: offer.id,
    campaignName: offer.campaignName,
    code: normalized,
    discountType: offer.coupon?.discountType || 'flat',
    minOrderValue: minOrder > 0 ? minOrder : undefined,
    eligibleSubtotal: individualSubtotal,
    ...(bundleSubtotal > 0 ? { excludedBundlesSubtotal: bundleSubtotal } : {}),
    discountAmount: clampedItemDiscount,
    itemDiscountAmount: clampedItemDiscount,
    deliveryDiscountAmount,
    totalSavingsAmount,
    waivesDelivery,
    finalPayable,
  };
}

export interface PreparedCouponRollback {
  offerRef: FirebaseFirestore.DocumentReference;
  nextOfferRedemptionCount: number;
  redRef: FirebaseFirestore.DocumentReference;
  nextUserCount: number;
  shouldUpdateRedemption: boolean;
}

export async function prepareCouponRollbackReadsInTransaction(
  tx: FirebaseFirestore.Transaction,
  order: FirebaseFirestore.DocumentData,
  preResolvedOfferId?: string | null
): Promise<PreparedCouponRollback | null> {
  if (!order.couponCode || order.couponRestored === true) return null;
  const customerUid = typeof order.customerUid === 'string' ? order.customerUid : '';
  const offerId =
    typeof order.couponOfferId === 'string' && order.couponOfferId.trim()
      ? order.couponOfferId.trim()
      : preResolvedOfferId || null;
  if (!offerId || !customerUid) return null;

  const offerRef = adminDb.collection('promotional_offers').doc(offerId);
  const redRef = adminDb
    .collection('promotional_offer_redemptions')
    .doc(`${offerId}_${customerUid}`);
  const [offerSnap, redSnap] = await Promise.all([tx.get(offerRef), tx.get(redRef)]);
  if (!offerSnap.exists) return null;

  const usedCount = Number(offerSnap.get('coupon.redemptionCount') || 0);
  const userCount = redSnap.exists ? Number(redSnap.get('count') || 0) : 0;
  return {
    offerRef,
    nextOfferRedemptionCount: Math.max(0, usedCount - 1),
    redRef,
    nextUserCount: Math.max(0, userCount - 1),
    shouldUpdateRedemption: redSnap.exists && userCount > 0,
  };
}

export function applyCouponRollbackWritesInTransaction(
  tx: FirebaseFirestore.Transaction,
  prepared: PreparedCouponRollback | null,
  nowIso: string
): boolean {
  if (!prepared) return false;
  tx.update(prepared.offerRef, {
    'coupon.redemptionCount': prepared.nextOfferRedemptionCount,
    updatedAt: nowIso,
  });
  if (prepared.shouldUpdateRedemption) {
    tx.update(prepared.redRef, {
      count: prepared.nextUserCount,
      updatedAt: nowIso,
    });
  }
  return true;
}

export async function redeemCouponTransactionally(params: {
  offerId: string;
  userId: string;
  orderId: string;
  orderTotal: number;
}): Promise<{ ok: boolean; reason?: string }> {
  const offerRef = adminDb.collection('promotional_offers').doc(params.offerId);
  const redemptionRef = adminDb
    .collection('promotional_offer_redemptions')
    .doc(`${params.offerId}_${params.userId}`);
  const statRef = adminDb
    .collection('promotional_offer_stats')
    .doc(`${params.offerId}_${getTodayIST()}`);

  try {
    await adminDb.runTransaction(async (tx) => {
      const offerSnap = await tx.get(offerRef);
      if (!offerSnap.exists) throw new Error('Offer no longer exists.');
      const offerData = offerSnap.data() as PromotionalOffer;
      if (offerData.status !== 'live') throw new Error('Offer is not live.');

      const maxRed = Number(offerData.coupon?.maxRedemptions || 0);
      const currentCount = Number(offerData.coupon?.redemptionCount || 0);
      if (maxRed > 0 && currentCount >= maxRed) throw new Error('Coupon redemption limit reached.');

      const perUserLimit = Number(offerData.coupon?.perUserLimit || 0);
      const redSnap = await tx.get(redemptionRef);
      const currentUserCount = redSnap.exists ? Number(redSnap.data()?.count || 0) : 0;
      if (perUserLimit > 0 && currentUserCount >= perUserLimit) {
        throw new Error('Per-user coupon limit reached.');
      }

      tx.update(offerRef, {
        'coupon.redemptionCount': currentCount + 1,
        updatedAt: new Date().toISOString(),
      });
      tx.set(
        redemptionRef,
        stripUndefined({
          offerId: params.offerId,
          userId: params.userId,
          count: currentUserCount + 1,
          lastOrderId: params.orderId,
          lastRedeemedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
      tx.set(
        statRef,
        {
          offerId: params.offerId,
          date: getTodayIST(),
          redemptions: FieldValue.increment(1),
          ordersAttributed: FieldValue.increment(Math.max(0, Number(params.orderTotal || 0))),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'Coupon redemption failed.' };
  }
}
