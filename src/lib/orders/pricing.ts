export type DeliveryFulfillmentMode = 'STORE_DELIVERY' | 'SYSTEM_DELIVERY' | 'SELF_PICKUP';

export interface DeliveryPricingInput {
  itemsSellingSubtotal: number;
  couponItemDiscount?: number;
  freeDeliveryWaiverCoupon?: boolean;
  couponDeliveryWaiverAmount?: number;
  fulfillmentMode: DeliveryFulfillmentMode;
  hasStoreOwnDelivery?: boolean;
  storeDeliveryFee?: number;
  freeDeliveryThreshold?: number;
  systemDeliveryFee?: number;
}

export interface DeliveryPricingResult {
  itemsSellingSubtotal: number;
  couponItemDiscount: number;
  postCouponSubtotal: number;
  baseDeliveryFee: number;
  freeDeliveryUnlockedByThreshold: boolean;
  deliveryWaivedByCoupon: boolean;
  deliveryDiscountAmount: number;
  effectiveDeliveryFee: number;
  freeDeliveryGap: number;
  deliveryFeeOwner: 'STORE' | 'PLATFORM' | 'NONE';
}

/**
 * Single shared pricing helper for Cart, Checkout Step 3, and Server Order Creation.
 * Evaluates free-delivery eligibility against the POST-coupon item subtotal so client
 * and server never drift when a flat/percent coupon drops the order below the threshold.
 */
export function computeDeliveryPricing(input: DeliveryPricingInput): DeliveryPricingResult {
  const itemsSellingSubtotal = Math.max(0, Number(input.itemsSellingSubtotal || 0));
  const isWaiverCoupon = Boolean(input.freeDeliveryWaiverCoupon);
  const couponItemDiscount = isWaiverCoupon
    ? 0
    : Math.min(itemsSellingSubtotal, Math.max(0, Number(input.couponItemDiscount || 0)));
  const postCouponSubtotal = Math.max(0, Math.round((itemsSellingSubtotal - couponItemDiscount) * 100) / 100);

  if (input.fulfillmentMode === 'SELF_PICKUP') {
    return {
      itemsSellingSubtotal,
      couponItemDiscount,
      postCouponSubtotal,
      baseDeliveryFee: 0,
      freeDeliveryUnlockedByThreshold: false,
      deliveryWaivedByCoupon: false,
      deliveryDiscountAmount: 0,
      effectiveDeliveryFee: 0,
      freeDeliveryGap: 0,
      deliveryFeeOwner: 'NONE',
    };
  }

  if (input.fulfillmentMode === 'SYSTEM_DELIVERY') {
    const baseDeliveryFee = Math.max(0, Number(input.systemDeliveryFee || 0));
    const deliveryDiscountAmount = isWaiverCoupon
      ? Math.min(baseDeliveryFee, Math.max(0, Number(input.couponDeliveryWaiverAmount ?? baseDeliveryFee)))
      : 0;
    const effectiveDeliveryFee = Math.max(0, baseDeliveryFee - deliveryDiscountAmount);
    const deliveryWaivedByCoupon = isWaiverCoupon && baseDeliveryFee > 0 && effectiveDeliveryFee === 0;
    return {
      itemsSellingSubtotal,
      couponItemDiscount,
      postCouponSubtotal,
      baseDeliveryFee,
      freeDeliveryUnlockedByThreshold: false,
      deliveryWaivedByCoupon,
      deliveryDiscountAmount,
      effectiveDeliveryFee,
      freeDeliveryGap: 0,
      deliveryFeeOwner: effectiveDeliveryFee > 0 ? 'PLATFORM' : 'NONE',
    };
  }

  // STORE_DELIVERY
  if (!input.hasStoreOwnDelivery) {
    return {
      itemsSellingSubtotal,
      couponItemDiscount,
      postCouponSubtotal,
      baseDeliveryFee: 0,
      freeDeliveryUnlockedByThreshold: false,
      deliveryWaivedByCoupon: false,
      deliveryDiscountAmount: 0,
      effectiveDeliveryFee: 0,
      freeDeliveryGap: 0,
      deliveryFeeOwner: 'NONE',
    };
  }

  const storeFee = Math.max(0, Number(input.storeDeliveryFee || 0));
  const threshold = Math.max(0, Number(input.freeDeliveryThreshold || 0));
  const freeDeliveryUnlockedByThreshold =
    storeFee === 0 || (threshold > 0 && postCouponSubtotal >= threshold);
  const baseDeliveryFee = freeDeliveryUnlockedByThreshold ? 0 : storeFee;
  const deliveryDiscountAmount = isWaiverCoupon
    ? Math.min(baseDeliveryFee, Math.max(0, Number(input.couponDeliveryWaiverAmount ?? baseDeliveryFee)))
    : 0;
  const effectiveDeliveryFee = Math.max(0, baseDeliveryFee - deliveryDiscountAmount);
  const deliveryWaivedByCoupon =
    isWaiverCoupon && baseDeliveryFee > 0 && effectiveDeliveryFee === 0;
  const freeDeliveryGap =
    !freeDeliveryUnlockedByThreshold &&
    !deliveryWaivedByCoupon &&
    threshold > postCouponSubtotal
      ? Math.round((threshold - postCouponSubtotal) * 100) / 100
      : 0;

  return {
    itemsSellingSubtotal,
    couponItemDiscount,
    postCouponSubtotal,
    baseDeliveryFee,
    freeDeliveryUnlockedByThreshold,
    deliveryWaivedByCoupon,
    deliveryDiscountAmount,
    effectiveDeliveryFee,
    freeDeliveryGap,
    deliveryFeeOwner: effectiveDeliveryFee > 0 ? 'STORE' : 'NONE',
  };
}
