import {
  collection,
  doc,
  getDocs,
  increment,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase/client';
import type { PromotionalOffer } from '@/types/promotional-offers';
import { stripUndefined } from './clean-firestore';

export interface CouponValidationInput {
  code: string;
  subtotal: number;
  deliveryFee?: number;
  userId?: string | null;
  pincode?: string | null;
}

export interface CouponValidationResult {
  valid: boolean;
  reason?: string;
  offerId?: string;
  campaignName?: string;
  code?: string;
  discountType?: 'flat' | 'percent' | 'free_delivery';
  discountAmount: number;
  waivesDelivery: boolean;
  finalPayable: number;
}

function getTodayIST(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + istOffsetMs).toISOString().slice(0, 10);
}

export async function findOfferByCouponCode(code: string): Promise<PromotionalOffer | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;

  const snap = await getDocs(collection(clientDb, 'promotional_offers'));
  for (const d of snap.docs) {
    const raw = d.data() as Omit<PromotionalOffer, 'id'>;
    if ((raw.coupon?.code || '').trim().toUpperCase() === normalized) {
      return { ...raw, id: d.id };
    }
  }
  return null;
}

function computeDiscount(
  offer: PromotionalOffer,
  subtotal: number,
  deliveryFee: number
): { discountAmount: number; waivesDelivery: boolean } {
  const dType = offer.coupon?.discountType || 'flat';
  const dVal = Math.max(0, Number(offer.coupon?.discountValue || 0));

  if (dType === 'free_delivery') {
    return { discountAmount: Math.max(0, deliveryFee), waivesDelivery: true };
  }
  if (dType === 'percent') {
    const rawPct = Math.round((subtotal * Math.min(100, dVal)) / 100);
    return { discountAmount: Math.min(subtotal, Math.max(0, rawPct)), waivesDelivery: false };
  }
  return { discountAmount: Math.min(subtotal, dVal), waivesDelivery: false };
}

export async function validateCouponEligibility(
  input: CouponValidationInput
): Promise<CouponValidationResult> {
  const normalized = (input.code || '').trim().toUpperCase();
  const subtotal = Math.max(0, Number(input.subtotal || 0));
  const deliveryFee = Math.max(0, Number(input.deliveryFee || 0));

  if (!normalized) {
    return {
      valid: false,
      reason: 'Enter a coupon code.',
      discountAmount: 0,
      waivesDelivery: false,
      finalPayable: subtotal + deliveryFee,
    };
  }

  const offer = await findOfferByCouponCode(normalized);
  if (!offer || !offer.coupon?.code) {
    return {
      valid: false,
      reason: 'Invalid coupon code.',
      discountAmount: 0,
      waivesDelivery: false,
      finalPayable: subtotal + deliveryFee,
    };
  }

  if (offer.status !== 'live') {
    return {
      valid: false,
      reason: 'This promotional offer is not currently active.',
      discountAmount: 0,
      waivesDelivery: false,
      finalPayable: subtotal + deliveryFee,
    };
  }

  const nowMs = Date.now();
  const startMs = offer.schedule?.startAt ? Date.parse(offer.schedule.startAt) : NaN;
  const endMs = offer.schedule?.endAt ? Date.parse(offer.schedule.endAt) : NaN;
  if ((!Number.isNaN(startMs) && nowMs < startMs) || (!Number.isNaN(endMs) && nowMs > endMs)) {
    return {
      valid: false,
      reason: 'This coupon has expired or is not yet active.',
      discountAmount: 0,
      waivesDelivery: false,
      finalPayable: subtotal + deliveryFee,
    };
  }

  const allowedPincodes = offer.targeting?.pincodes || [];
  if (input.pincode && allowedPincodes.length > 0 && !allowedPincodes.includes(input.pincode)) {
    return {
      valid: false,
      reason: `Coupon valid only for pincodes: ${allowedPincodes.join(', ')}.`,
      discountAmount: 0,
      waivesDelivery: false,
      finalPayable: subtotal + deliveryFee,
    };
  }

  const minOrder = Number(offer.coupon?.minOrderValue || 0);
  if (minOrder > 0 && subtotal < minOrder) {
    return {
      valid: false,
      reason: `Minimum order value of ₹${minOrder} required for ${normalized}.`,
      discountAmount: 0,
      waivesDelivery: false,
      finalPayable: subtotal + deliveryFee,
    };
  }

  const maxRed = Number(offer.coupon?.maxRedemptions || 0);
  const usedRed = Number(offer.coupon?.redemptionCount || 0);
  if (maxRed > 0 && usedRed >= maxRed) {
    return {
      valid: false,
      reason: 'Coupon redemption limit reached.',
      discountAmount: 0,
      waivesDelivery: false,
      finalPayable: subtotal + deliveryFee,
    };
  }

  if (offer.coupon?.newUserOnly) {
    if (!input.userId) {
      return {
        valid: false,
        reason: 'Please sign in to verify new-user coupon eligibility.',
        discountAmount: 0,
        waivesDelivery: false,
        finalPayable: subtotal + deliveryFee,
      };
    }
    const existingOrders = await getDocs(
      query(collection(clientDb, 'orders'), where('customerUid', '==', input.userId))
    ).catch(() => null);
    if (existingOrders && !existingOrders.empty) {
      return {
        valid: false,
        reason: 'This coupon is only valid for first-time customers.',
        discountAmount: 0,
        waivesDelivery: false,
        finalPayable: subtotal + deliveryFee,
      };
    }
  }

  const perUserLimit = Number(offer.coupon?.perUserLimit || 0);
  if (perUserLimit > 0 && input.userId) {
    const userRedSnap = await getDocs(
      query(
        collection(clientDb, 'promotional_offer_redemptions'),
        where('offerId', '==', offer.id),
        where('userId', '==', input.userId)
      )
    ).catch(() => null);

    const usedByUser =
      userRedSnap && !userRedSnap.empty
        ? Number(userRedSnap.docs[0].data()?.count || 0)
        : 0;

    if (usedByUser >= perUserLimit) {
      return {
        valid: false,
        reason: `You have already used ${normalized} the maximum ${perUserLimit} time(s).`,
        discountAmount: 0,
        waivesDelivery: false,
        finalPayable: subtotal + deliveryFee,
      };
    }
  }

  const { discountAmount, waivesDelivery } = computeDiscount(offer, subtotal, deliveryFee);
  const effectiveDelivery = waivesDelivery ? 0 : deliveryFee;
  const finalPayable = Math.max(0, subtotal + effectiveDelivery - discountAmount);

  return {
    valid: true,
    offerId: offer.id,
    campaignName: offer.campaignName,
    code: normalized,
    discountType: offer.coupon?.discountType || 'flat',
    discountAmount,
    waivesDelivery,
    finalPayable,
  };
}

export async function redeemCouponTransactionally(params: {
  offerId: string;
  userId: string;
  orderId: string;
  orderTotal: number;
}): Promise<{ ok: boolean; reason?: string }> {
  const offerRef = doc(clientDb, 'promotional_offers', params.offerId);
  const redemptionRef = doc(
    clientDb,
    'promotional_offer_redemptions',
    `${params.offerId}_${params.userId}`
  );
  const statRef = doc(clientDb, 'promotional_offer_stats', `${params.offerId}_${getTodayIST()}`);

  try {
    await runTransaction(clientDb, async (tx) => {
      const offerSnap = await tx.get(offerRef);
      if (!offerSnap.exists()) throw new Error('Offer no longer exists.');
      const offerData = offerSnap.data() as PromotionalOffer;
      if (offerData.status !== 'live') throw new Error('Offer is not live.');

      const maxRed = Number(offerData.coupon?.maxRedemptions || 0);
      const currentCount = Number(offerData.coupon?.redemptionCount || 0);
      if (maxRed > 0 && currentCount >= maxRed) throw new Error('Coupon redemption limit reached.');

      const perUserLimit = Number(offerData.coupon?.perUserLimit || 0);
      const redSnap = await tx.get(redemptionRef);
      const currentUserCount = redSnap.exists() ? Number(redSnap.data()?.count || 0) : 0;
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
          redemptions: increment(1),
          ordersAttributed: increment(Math.max(0, Number(params.orderTotal || 0))),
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
