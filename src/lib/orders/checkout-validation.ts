import { formatInr } from '@/lib/format/currency';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';
import type { CouponValidationResult } from '@/lib/offers/coupon-engine';
import type { StoreProfile } from '@/types/catalog';
import type { LocalCartItem } from '@/types/inventory';
import type { FulfillmentMode } from '@/types/order';
import type { FulfillmentSettings } from '@/types/platform';

export type CheckoutBlockerCode =
  | 'STORE_UNAVAILABLE'
  | 'STORE_CLOSED'
  | 'FULFILLMENT_DISABLED'
  | 'OUT_OF_STOCK'
  | 'MIN_ORDER_NOT_MET'
  | 'COUPON_INVALID'
  | 'DELIVERY_AREA_NOT_SERVED'
  | 'ADDRESS_INCOMPLETE'
  | 'DELIVERY_CONTACT_INVALID'
  | 'PHONE_UNVERIFIED';

export type CheckoutRecoveryAction =
  | 'BACK_TO_MARKET'
  | 'ADD_ITEMS'
  | 'SWITCH_PICKUP'
  | 'ADJUST_CART'
  | 'CLEAR_COUPON'
  | 'EDIT_ADDRESS'
  | 'VERIFY_PHONE';

export interface CheckoutBlocker {
  code: CheckoutBlockerCode;
  step: 1 | 2;
  severity: 'rose' | 'amber';
  title: string;
  message: string;
  recovery?: CheckoutRecoveryAction;
  recoveryLabel?: string;
  shortfall?: number;
  affectedItemIds?: string[];
}

export interface LiveItemStockEntry {
  isAvailable: boolean;
  stockQty?: number;
}

export interface ValidateCheckoutInput {
  locale: 'en' | 'kn';
  store: StoreProfile | null;
  items: LocalCartItem[];
  subtotal: number;
  liveStockByItemId?: Record<string, LiveItemStockEntry>;
  appliedCoupon?: CouponValidationResult | null;
  couponError?: string | null;
  // Step 2 fields (optional when validating Cart / Step 1 alone)
  checkStep2?: boolean;
  fulfillmentSettings?: FulfillmentSettings;
  mode?: FulfillmentMode;
  recipientName?: string;
  address?: string;
  pincode?: string;
  deliveryContactPhone?: string;
  isPhoneVerified?: boolean;
  isPreviewMode?: boolean;
}

export interface CheckoutValidationResult {
  blockers: CheckoutBlocker[];
  step1Blockers: CheckoutBlocker[];
  step2Blockers: CheckoutBlocker[];
  firstBlocker: CheckoutBlocker | null;
  earliestStep: 1 | 2 | null;
  canAdvanceFromStep1: boolean;
  canAdvanceFromStep2: boolean;
  canSubmitOrder: boolean;
}

function isModeAvailable(
  mode: FulfillmentMode,
  store: StoreProfile | null,
  settings?: FulfillmentSettings
): boolean {
  if (!settings) return true;
  if (mode === 'SYSTEM_DELIVERY') {
    return settings.runnerEnabled && store?.systemDeliveryEnabled !== false;
  }
  if (mode === 'STORE_DELIVERY') {
    return settings.storeDeliveryEnabled && Boolean(store?.hasOwnDelivery);
  }
  return settings.selfPickupEnabled && store?.selfPickupEnabled !== false;
}

/**
 * Shared single-source-of-truth validation across Cart (Step 1),
 * Checkout Delivery & Address (Step 2), and Review & Confirm (Step 3).
 */
export function validateCheckoutState(input: ValidateCheckoutInput): CheckoutValidationResult {
  const {
    locale,
    store,
    items,
    subtotal,
    liveStockByItemId = {},
    appliedCoupon,
    couponError,
    checkStep2 = false,
    fulfillmentSettings,
    mode = 'SELF_PICKUP',
    recipientName = '',
    address = '',
    pincode = '',
    deliveryContactPhone = '',
    isPhoneVerified = true,
    isPreviewMode = false,
  } = input;

  const isKn = locale === 'kn';
  const blockers: CheckoutBlocker[] = [];

  // 1. Store unavailable / paused / preview mode
  if (store && (!store.isApproved || store.isPausedForDues || isPreviewMode)) {
    blockers.push({
      code: 'STORE_UNAVAILABLE',
      step: 1,
      severity: 'rose',
      title: isPreviewMode
        ? isKn ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್' : 'Preview Mode Active'
        : isKn ? 'ಅಂಗಡಿ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ' : 'Store Temporarily Unavailable',
      message: isPreviewMode
        ? isKn
          ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್‌ನಲ್ಲಿ ಆರ್ಡರ್ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ.'
          : 'Ordering is disabled while previewing an unapproved store.'
        : isKn
          ? 'ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಆರ್ಡರ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ಇತರ ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ.'
          : 'This store is temporarily paused and not accepting orders right now.',
      recovery: 'BACK_TO_MARKET',
      recoveryLabel: isKn ? 'ಇತರ ಅಂಗಡಿಗಳು' : 'Browse Stores',
    });
  }

  // 2. Store currently closed
  if (store && store.isApproved && !store.isPausedForDues) {
    const availability = evaluateStoreAvailability(store, locale);
    if (!availability.isOpen) {
      blockers.push({
        code: 'STORE_CLOSED',
        step: 1,
        severity: 'rose',
        title: isKn ? 'ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ' : 'This store is currently closed',
        message:
          availability.nextEventLabel ||
          (isKn
            ? 'ಅಂಗಡಿ ಮತ್ತೆ ತೆರೆಯುವವರೆಗೆ ಆರ್ಡರ್‌ಗಳನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ.'
            : 'Ordering is paused until the store reopens.'),
        recovery: 'BACK_TO_MARKET',
        recoveryLabel: isKn ? 'ಇತರ ಅಂಗಡಿಗಳು' : 'Browse Stores',
      });
    }
  }

  // 3. No fulfillment option enabled
  if (store && fulfillmentSettings) {
    const anyModeEnabled =
      isModeAvailable('STORE_DELIVERY', store, fulfillmentSettings) ||
      isModeAvailable('SYSTEM_DELIVERY', store, fulfillmentSettings) ||
      isModeAvailable('SELF_PICKUP', store, fulfillmentSettings);
    if (!anyModeEnabled) {
      blockers.push({
        code: 'FULFILLMENT_DISABLED',
        step: 1,
        severity: 'rose',
        title: isKn ? 'ವಿತರಣಾ ವಿಧಾನ ಲಭ್ಯವಿಲ್ಲ' : 'No delivery or pickup available',
        message: isKn
          ? 'ಈ ಅಂಗಡಿಗೆ ಪ್ರಸ್ತುತ ಯಾವುದೇ ವಿತರಣೆ ಅಥವಾ ಪಿಕಪ್ ಆಯ್ಕೆ ಲಭ್ಯವಿಲ್ಲ.'
          : 'This store currently has no delivery or pickup option enabled.',
        recovery: 'BACK_TO_MARKET',
        recoveryLabel: isKn ? 'ಇತರ ಅಂಗಡಿಗಳು' : 'Browse Stores',
      });
    }
  }

  // 4. Out-of-stock or insufficient quantity items
  const unavailableItems: Array<{ id: string; name: string; availableQty: number }> = [];
  for (const item of items) {
    const live = liveStockByItemId[item.storeItemId];
    const effectiveAvailable = live ? live.isAvailable : true;
    const effectiveStock =
      live && typeof live.stockQty === 'number'
        ? live.stockQty
        : typeof item.stockQty === 'number'
          ? item.stockQty
          : undefined;

    if (!effectiveAvailable || effectiveStock === 0) {
      unavailableItems.push({
        id: item.storeItemId,
        name: (isKn ? item.name.kn : item.name.en) || item.name.en,
        availableQty: 0,
      });
    } else if (typeof effectiveStock === 'number' && item.qty > effectiveStock) {
      unavailableItems.push({
        id: item.storeItemId,
        name: (isKn ? item.name.kn : item.name.en) || item.name.en,
        availableQty: Math.max(0, effectiveStock),
      });
    }
  }

  if (unavailableItems.length > 0) {
    const first = unavailableItems[0];
    const message =
      first.availableQty === 0
        ? unavailableItems.length === 1
          ? isKn
            ? `"${first.name}" ಈಗ ಸ್ಟಾಕ್‌ನಲ್ಲಿಲ್ಲ. ಮುಂದುವರಿಯಲು ಬುಟ್ಟಿಯಿಂದ ತೆಗೆಯಿರಿ.`
            : `"${first.name}" is out of stock. Remove it from your cart to continue.`
          : isKn
            ? `${unavailableItems.length} ವಸ್ತುಗಳು ಈಗ ಸ್ಟಾಕ್‌ನಲ್ಲಿಲ್ಲ. ಮುಂದುವರಿಯಲು ನಿಮ್ಮ ಬುಟ್ಟಿಯನ್ನು ನವೀಕರಿಸಿ.`
            : `${unavailableItems.length} items in your cart are out of stock or exceed available stock.`
        : isKn
          ? `"${first.name}" ಕೇವಲ ${first.availableQty} ಲಭ್ಯವಿದೆ. ಪ್ರಮಾಣವನ್ನು ಕಡಿಮೆ ಮಾಡಿ.`
          : `Only ${first.availableQty} left for "${first.name}". Lower the quantity to continue.`;

    blockers.push({
      code: 'OUT_OF_STOCK',
      step: 1,
      severity: 'rose',
      title: isKn ? 'ಸ್ಟಾಕ್ ನವೀಕರಣ ಅಗತ್ಯವಿದೆ' : 'Stock update needed',
      message,
      recovery: 'ADJUST_CART',
      recoveryLabel: isKn ? 'ಬುಟ್ಟಿ ನವೀಕರಿಸಿ' : 'Review Cart',
      affectedItemIds: unavailableItems.map((u) => u.id),
    });
  }

  // 5. Minimum order value not met
  const minOrderValue = Number(store?.minOrderValue ?? 0);
  if (minOrderValue > 0 && subtotal < minOrderValue) {
    const shortfall = Math.max(1, Math.ceil(minOrderValue - subtotal));
    blockers.push({
      code: 'MIN_ORDER_NOT_MET',
      step: 1,
      severity: 'amber',
      title: isKn ? 'ಕನಿಷ್ಠ ಆರ್ಡರ್ ಮೊತ್ತ ಪೂರ್ಣಗೊಂಡಿಲ್ಲ' : 'Minimum order not met',
      message: isKn
        ? `ಈ ಅಂಗಡಿಯ ${formatInr(minOrderValue)} ಕನಿಷ್ಠ ಆರ್ಡರ್‌ಗಾಗಿ ಇನ್ನೂ ${formatInr(shortfall)} ಸೇರಿಸಿ.`
        : `Add ${formatInr(shortfall)} more to reach this store's ${formatInr(minOrderValue)} minimum order.`,
      recovery: 'ADD_ITEMS',
      recoveryLabel: isKn ? '+ ಇನ್ನಷ್ಟು ಸೇರಿಸಿ' : '+ Add More Items',
      shortfall,
    });
  }

  // 6. Invalid / ineligible coupon
  if (couponError || (appliedCoupon && !appliedCoupon.valid)) {
    blockers.push({
      code: 'COUPON_INVALID',
      step: 1,
      severity: 'amber',
      title: isKn ? 'ಕೂಪನ್ ಅನ್ವಯಿಸುವುದಿಲ್ಲ' : 'Coupon is not eligible',
      message:
        couponError ||
        appliedCoupon?.reason ||
        (isKn
          ? 'ಈ ಕೂಪನ್ ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಬುಟ್ಟಿಗೆ ಅನ್ವಯಿಸುವುದಿಲ್ಲ.'
          : 'This coupon no longer applies to your cart. Remove it to continue.'),
      recovery: 'CLEAR_COUPON',
      recoveryLabel: isKn ? 'ಕೂಪನ್ ತೆಗೆಯಿರಿ' : 'Remove Coupon',
    });
  }

  // Step 2 blockers (only enforced when validating checkout Step 2 / Step 3)
  if (checkStep2) {
    const cleanPincode = pincode.trim();
    const storeSupportsPickup = isModeAvailable('SELF_PICKUP', store, fulfillmentSettings);

    if (mode !== 'SELF_PICKUP') {
      const servedPincodes = Array.isArray(store?.pincodes)
        ? store!.pincodes.map((p) => String(p).trim()).filter((p) => /^\d{6}$/.test(p))
        : [];
      if (
        /^\d{6}$/.test(cleanPincode) &&
        servedPincodes.length > 0 &&
        !servedPincodes.includes(cleanPincode)
      ) {
        blockers.push({
          code: 'DELIVERY_AREA_NOT_SERVED',
          step: 2,
          severity: 'amber',
          title: isKn ? 'ಈ ಪಿನ್‌ಕೋಡ್‌ಗೆ ಡೆಲಿವರಿ ಲಭ್ಯವಿಲ್ಲ' : 'Delivery unavailable at this pincode',
          message: isKn
            ? `${cleanPincode} ಪ್ರದೇಶಕ್ಕೆ ಈ ಅಂಗಡಿ ಡೆಲಿವರಿ ಮಾಡುವುದಿಲ್ಲ.`
            : `This store doesn't deliver to pincode ${cleanPincode}.`,
          recovery: storeSupportsPickup ? 'SWITCH_PICKUP' : 'EDIT_ADDRESS',
          recoveryLabel: storeSupportsPickup
            ? isKn ? 'ಪಿಕಪ್‌ಗೆ ಬದಲಿಸಿ' : 'Switch to Pickup'
            : isKn ? 'ವಿಳಾಸ ಬದಲಿಸಿ' : 'Edit Address',
        });
      }

      if (
        !recipientName.trim() ||
        address.trim().length < 3 ||
        !/^\d{6}$/.test(cleanPincode)
      ) {
        blockers.push({
          code: 'ADDRESS_INCOMPLETE',
          step: 2,
          severity: 'amber',
          title: isKn ? 'ಡೆಲಿವರಿ ವಿಳಾಸ ಅಪೂರ್ಣವಾಗಿದೆ' : 'Delivery address needed',
          message: isKn
            ? 'ಮುಂದುವರಿಯಲು ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು, ಪಿನ್‌ಕೋಡ್ ಮತ್ತು ವಿಳಾಸವನ್ನು ಸೇರಿಸಿ.'
            : 'Add recipient name, valid 6-digit pincode, and street address to continue.',
          recovery: 'EDIT_ADDRESS',
          recoveryLabel: isKn ? 'ವಿಳಾಸ ಸೇರಿಸಿ' : 'Add Address',
        });
      }
    }

    const trimmedContact = deliveryContactPhone.trim();
    if (trimmedContact && !isValidIndianMobile(normalizeIndianMobile(trimmedContact))) {
      blockers.push({
        code: 'DELIVERY_CONTACT_INVALID',
        step: 2,
        severity: 'amber',
        title: isKn ? 'ಅಮಾನ್ಯ ಸಂಪರ್ಕ ನಂಬರ್' : 'Invalid contact number',
        message: isKn
          ? 'ಮಾನ್ಯ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Enter a valid 10-digit mobile number for this order.',
        recovery: 'EDIT_ADDRESS',
        recoveryLabel: isKn ? 'ಸಂಪಾದಿಸಿ' : 'Update Number',
      });
    }

    if (!isPhoneVerified) {
      blockers.push({
        code: 'PHONE_UNVERIFIED',
        step: 2,
        severity: 'amber',
        title: isKn ? 'ಮೊಬೈಲ್ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ' : 'Verify your mobile number',
        message: isKn
          ? 'ಆರ್ಡರ್ ಕಳುಹಿಸುವ ಮೊದಲು SMS OTP ಮೂಲಕ ನಿಮ್ಮ ಖಾತೆ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಪರಿಶೀಲಿಸಿ.'
          : 'Verify your account mobile number via SMS OTP before placing the order.',
        recovery: 'VERIFY_PHONE',
        recoveryLabel: isKn ? 'ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ' : 'Verify Mobile',
      });
    }
  }

  const step1Blockers = blockers.filter((b) => b.step === 1);
  const step2Blockers = blockers.filter((b) => b.step === 2);
  const firstBlocker = blockers[0] ?? null;

  return {
    blockers,
    step1Blockers,
    step2Blockers,
    firstBlocker,
    earliestStep: firstBlocker ? firstBlocker.step : null,
    canAdvanceFromStep1: step1Blockers.length === 0,
    canAdvanceFromStep2: step1Blockers.length === 0 && step2Blockers.length === 0,
    canSubmitOrder: blockers.length === 0,
  };
}
