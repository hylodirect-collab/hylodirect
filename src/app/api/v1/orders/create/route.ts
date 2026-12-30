import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { createHash, randomInt } from 'node:crypto';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { validateCouponEligibility } from '@/lib/offers/coupon-engine';
import { evaluateOfferActiveWindow } from '@/lib/offers/coupon-active';
import { computeDeliveryPricing } from '@/lib/orders/pricing';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { resolveEffectivePlan } from '@/lib/plans/entitlements';
import {
  computeClosedLoopLoyaltyDiscount,
  normalizeLoyaltyConfigForPlan,
} from '@/lib/loyalty/stamp-cards';
import { getLoyaltyCardRef } from '@/lib/loyalty/stamp-cards.server';
import { logServerEvent } from '@/lib/observability/logger.server';
import { getFulfillmentSettings } from '@/lib/platform/fulfillment-settings.server';
import { notifyOrderParticipants } from '@/lib/notifications/dispatcher.server';
import { normalizeCustomerRiskState } from '@/lib/orders/customer-risk.server';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { formatShortOrderNumber } from '@/lib/orders/order-queue';
import { revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import { invalidateMemoryCachePrefix } from '@/lib/cache/ttl-memory-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import {
  computeMaxRedeemableReferralCredit,
  getCachedReferralConfig,
} from '@/lib/platform/referrals.server';
import { FulfillmentMode, OrderLineItem, OrderPaymentMethod, OrderRecord } from '@/types/order';
import { getConfiguredCloudinaryCloudName, sanitizeTrustedCloudinaryUrl } from '@/lib/payments/upi';
import { sanitizeDeliveryLocation } from '@/lib/location/delivery-pin';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';
import type { BundleConstituent } from '@/types/phase4';

class CustomerOrderRiskHoldError extends Error {
  constructor(readonly restrictedUntil: string) {
    super('RISK_HOLD');
  }
}

class OrderTxError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly statusCode = 400
  ) {
    super(message);
  }
}

interface CreateOrderBody {
  storeId: string;
  fulfillmentMode: FulfillmentMode;
  customerPhone: string;
  deliveryContactPhone?: string;
  deliveryAddress?: string;
  deliveryLocation?: unknown;
  pincode?: string;
  couponCode?: string;
  referralCreditUsed?: number;
  applyStampReward?: boolean;
  paymentMethod?: OrderPaymentMethod;
  items: Array<{ storeItemId: string; qty: number; isCombo?: boolean; bundleId?: string }>;
}

function generateFourDigitOtp(): string {
  return String(randomInt(1000, 10000));
}

function getTodayIST(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + istOffsetMs).toISOString().slice(0, 10);
}

function getTodayPickupHours(storeData: FirebaseFirestore.DocumentData): string {
  const place =
    storeData.place && typeof storeData.place === 'object'
      ? (storeData.place as Record<string, unknown>)
      : {};
  const schedule =
    storeData.schedule && typeof storeData.schedule === 'object'
      ? (storeData.schedule as Record<string, unknown>)
      : {};
  const days =
    schedule.days && typeof schedule.days === 'object'
      ? (schedule.days as Record<string, unknown>)
      : {};
  const shortDay = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date()).toLowerCase();
  const day = days[shortDay] as Record<string, unknown> | undefined;
  if (schedule.enabled === true && day) {
    return day.enabled === true
      ? `${String(day.open || '')}-${String(day.close || '')} IST`
      : 'Closed today';
  }
  return typeof place.openingHours === 'string' ? place.openingHours : '';
}

export async function POST(req: NextRequest) {
  try {
    const decoded = await requireApiIdentity(req);
    requireCustomerRole(decoded);
    const idempotencyKey = req.headers.get('idempotency-key') || '';
    if (!/^[\w.-]{16,128}$/.test(idempotencyKey)) {
      return NextResponse.json({ error: 'A valid order request key is required.' }, { status: 400 });
    }

    const requestBody: unknown = await req.json();
    if (
      typeof requestBody !== 'object' ||
      requestBody === null ||
      Array.isArray(requestBody)
    ) {
      return NextResponse.json({ error: 'Invalid order request.' }, { status: 400 });
    }
    const body = requestBody as CreateOrderBody;
    if (
      typeof body.storeId !== 'string' ||
      !body.storeId ||
      !Array.isArray(body.items) ||
      body.items.length === 0 ||
      !body.items.every(
        (item) =>
          item &&
          typeof item.storeItemId === 'string' &&
          Number.isFinite(Number(item.qty))
      ) ||
      typeof body.customerPhone !== 'string' ||
      (body.fulfillmentMode !== 'SELF_PICKUP' &&
        (typeof body.deliveryAddress !== 'string' || typeof body.pincode !== 'string')) ||
      (body.couponCode !== undefined && typeof body.couponCode !== 'string') ||
      (body.paymentMethod !== undefined && !['UPI', 'CASH'].includes(body.paymentMethod)) ||
      !['SELF_PICKUP', 'STORE_DELIVERY', 'SYSTEM_DELIVERY'].includes(body.fulfillmentMode)
    ) {
      return NextResponse.json({ error: 'Invalid order request.' }, { status: 400 });
    }
    let requestedReferralCredit = 0;
    if (body.referralCreditUsed !== undefined && body.referralCreditUsed !== null) {
      const parsedReferral = Number(body.referralCreditUsed);
      if (!Number.isFinite(parsedReferral) || parsedReferral < 0 || !Number.isInteger(parsedReferral)) {
        return NextResponse.json(
          { error: 'Invalid referral credit amount.', code: 'REFERRAL_CREDIT_UNAVAILABLE' },
          { status: 400 }
        );
      }
      requestedReferralCredit = parsedReferral;
    }
    const requestedPaymentMethod: OrderPaymentMethod =
      body.paymentMethod === 'CASH' ? 'CASH' : 'UPI';
    const cleanDeliveryContactPhone =
      typeof body.deliveryContactPhone === 'string' && body.deliveryContactPhone.trim()
        ? normalizeIndianMobile(body.deliveryContactPhone)
        : '';
    if (
      body.deliveryContactPhone !== undefined &&
      body.deliveryContactPhone.trim() !== '' &&
      !isValidIndianMobile(cleanDeliveryContactPhone)
    ) {
      return NextResponse.json(
        { error: 'Enter a valid 10-digit delivery contact mobile number.' },
        { status: 400 }
      );
    }

    const requestFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          storeId: body.storeId,
          fulfillmentMode: body.fulfillmentMode,
          customerPhone: (body.customerPhone || '').trim(),
          deliveryContactPhone: cleanDeliveryContactPhone || null,
          deliveryAddress: body.fulfillmentMode === 'SELF_PICKUP' ? '' : body.deliveryAddress || '',
          deliveryLocation:
            body.fulfillmentMode === 'SELF_PICKUP'
              ? null
              : sanitizeDeliveryLocation(body.deliveryLocation),
          pincode: body.pincode,
          couponCode: body.couponCode || null,
          referralCreditUsed: requestedReferralCredit,
          paymentMethod: requestedPaymentMethod,
          items: body.items,
        })
      )
      .digest('hex');
    const idempotencyRef = adminDb
      .collection('order_idempotency')
      .doc(createHash('sha256').update(`${decoded.uid}:${idempotencyKey}`).digest('hex'));
    const customerRiskRef = adminDb.collection('customer_risk').doc(decoded.uid);
    const priorRequest = await idempotencyRef.get();
    if (priorRequest.exists) {
      const priorFingerprint = priorRequest.get('requestFingerprint');
      if (priorFingerprint && priorFingerprint !== requestFingerprint) {
        return NextResponse.json(
          { error: 'This order request key was already used for a different order.' },
          { status: 409 }
        );
      }
      const priorOrderId = String(priorRequest.get('orderId') || '');
      const priorOrder = await adminDb.collection('orders').doc(priorOrderId).get();
      if (priorOrder.exists && priorOrder.get('customerUid') === decoded.uid) {
        return NextResponse.json({
          orderId: priorOrder.id,
          order: { id: priorOrder.id, ...priorOrder.data() },
          reused: true,
        });
      }
      return NextResponse.json({ error: 'The previous order request could not be recovered.' }, { status: 409 });
    }

    const cleanPhone = normalizeIndianMobile(body.customerPhone || '');
    if (!isValidIndianMobile(cleanPhone)) {
      return NextResponse.json(
        { error: 'Enter a valid 10-digit Indian mobile number.' },
        { status: 400 }
      );
    }

    const [storeSnap, userSnap] = await Promise.all([
      adminDb.collection('stores').doc(body.storeId).get(),
      adminDb.collection('users').doc(decoded.uid).get(),
    ]);

    const tokenPhone10 = normalizeIndianMobile(decoded.phone_number || '');
    const userData = userSnap.exists ? (userSnap.data() || {}) : {};
    const dbPhone10 =
      userData.phoneVerified === true
        ? normalizeIndianMobile(String(userData.phone || userData.normalizedPhone || ''))
        : '';
    const verifiedPhone10 = isValidIndianMobile(tokenPhone10)
      ? tokenPhone10
      : isValidIndianMobile(dbPhone10)
        ? dbPhone10
        : '';

    if (!verifiedPhone10) {
      return NextResponse.json(
        {
          code: 'PHONE_VERIFICATION_REQUIRED',
          error: 'Verify your mobile number via OTP before placing an order.',
        },
        { status: 403 }
      );
    }

    if (cleanPhone !== verifiedPhone10) {
      return NextResponse.json(
        {
          code: 'PHONE_MISMATCH_UNVERIFIED',
          error: 'Order mobile number must match your verified mobile number.',
        },
        { status: 400 }
      );
    }
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    const storeData = storeSnap.data()!;
    if (!storeData.isApproved || storeData.isPausedForDues) {
      return NextResponse.json(
        { error: 'Store is currently unavailable for orders.' },
        { status: 400 }
      );
    }

    const availability = evaluateStoreAvailability({
      isOpen: Boolean(storeData.isOpen),
      closedNote: typeof storeData.closedNote === 'string' ? storeData.closedNote : '',
      isPausedForDues: Boolean(storeData.isPausedForDues),
      isApproved: Boolean(storeData.isApproved),
      schedule: storeData.schedule ?? null,
      manualOverride: storeData.manualOverride ?? null,
      rushMode: storeData.rushMode ?? null,
      rushResumeAt: typeof storeData.rushResumeAt === 'string' ? storeData.rushResumeAt : null,
    });
    if (!availability.isOpen) {
      return NextResponse.json(
        {
          error: availability.nextEventLabel
            ? `This store is currently closed (${availability.nextEventLabel}).`
            : 'Store is currently closed. Please try again when open.',
        },
        { status: 400 }
      );
    }

    const cityId = String(storeData.cityId || 'shiggaon');
    const [citySnap, platformSettings, fulfillmentSettings, referralConfig] = await Promise.all([
      adminDb.collection('cities').doc(cityId).get(),
      getPlatformSettings(),
      getFulfillmentSettings(),
      getCachedReferralConfig(),
    ]);
    const cityData = citySnap.exists ? citySnap.data()! : {};
    const defaultPendingMinutes = Math.min(
      60,
      Math.max(5, Number(platformSettings.orderInactivityTimeouts?.pendingAcceptanceMinutes ?? 20))
    );
    const rawCityCancel = cityData.autoCancelMinutes;
    const parsedCityCancel =
      rawCityCancel !== undefined && rawCityCancel !== null && rawCityCancel !== ''
        ? Number(rawCityCancel)
        : NaN;
    const autoCancelMinutes =
      Number.isFinite(parsedCityCancel) && parsedCityCancel > 0
        ? Math.min(60, Math.max(5, Math.floor(parsedCityCancel)))
        : defaultPendingMinutes;
    const systemDeliveryFee = Math.max(0, Number(cityData.systemDeliveryFee ?? 25));
    const platformFee = Math.max(0, Number(platformSettings.platformFeeInr ?? 0));

    const mode: FulfillmentMode = body.fulfillmentMode;
    if (availability.pickupOnly && mode !== 'SELF_PICKUP') {
      return NextResponse.json(
        {
          error: 'This store is currently accepting self-pickup orders only while handling counter rush.',
          code: 'PICKUP_ONLY_RUSH',
        },
        { status: 400 }
      );
    }
    if (
      (mode === 'SYSTEM_DELIVERY' &&
        (!fulfillmentSettings.runnerEnabled || storeData.systemDeliveryEnabled === false)) ||
      (mode === 'STORE_DELIVERY' && !fulfillmentSettings.storeDeliveryEnabled) ||
      (mode === 'SELF_PICKUP' &&
        (!fulfillmentSettings.selfPickupEnabled || storeData.selfPickupEnabled === false))
    ) {
      return NextResponse.json(
        { error: 'This fulfillment option is currently unavailable. Please refresh checkout.', code: 'FULFILLMENT_DISABLED' },
        { status: 400 }
      );
    }
    if (mode === 'STORE_DELIVERY' && !storeData.hasOwnDelivery) {
      return NextResponse.json(
        { error: 'This store does not offer store-owned delivery.' },
        { status: 400 }
      );
    }
    if (
      requestedPaymentMethod === 'CASH' &&
      (mode !== 'SELF_PICKUP' || storeData.allowCashOnPickup !== true)
    ) {
      return NextResponse.json(
        {
          error: 'Cash payment is only available for self-pickup orders at participating stores.',
          code: 'CASH_ON_PICKUP_NOT_ALLOWED',
        },
        { status: 400 }
      );
    }

    const cleanPincode = (body.pincode || storeData.pincodes?.[0] || '581205').trim();

    if (
      mode !== 'SELF_PICKUP' &&
      (!(body.deliveryAddress || '').trim() || !/^\d{6}$/.test(cleanPincode))
    ) {
      return NextResponse.json(
        { error: 'Delivery address is required for home delivery.', code: 'ADDRESS_INCOMPLETE' },
        { status: 400 }
      );
    }

    const servedPincodes = Array.isArray(storeData.pincodes)
      ? storeData.pincodes
          .map((p: unknown) => String(p).trim())
          .filter((p: string) => /^\d{6}$/.test(p))
      : [];
    if (
      mode !== 'SELF_PICKUP' &&
      servedPincodes.length > 0 &&
      !servedPincodes.includes(cleanPincode)
    ) {
      return NextResponse.json(
        {
          error: `This store doesn't deliver to pincode ${cleanPincode}.`,
          code: 'DELIVERY_AREA_NOT_SERVED',
        },
        { status: 400 }
      );
    }

    // Recompute prices server-side from store_items & store_bundles
    const lineItems: OrderLineItem[] = [];
    const stockDeductionByStoreItemId = new Map<string, number>();
    let itemsSubtotal = 0;
    let individualSubtotal = 0;

    // Pre-validate cart lines and batch-fetch store_items & store_bundles (eliminates N+1 sequential reads)
    const uniqueItemIds = new Set<string>();
    const validatedCartLines: Array<{
      reqItem: (typeof body.items)[number];
      qty: number;
      tryBundleFirst: boolean;
    }> = [];

    for (const reqItem of body.items) {
      const qty = Math.floor(Number(reqItem.qty || 0));
      if (!Number.isFinite(qty) || qty <= 0 || !reqItem.storeItemId || reqItem.storeItemId.includes('/')) {
        return NextResponse.json(
          { error: 'Each cart line must include a valid item and quantity >= 1.', code: 'INVALID_CART_ITEM' },
          { status: 400 }
        );
      }
      const tryBundleFirst = Boolean(reqItem.isCombo || reqItem.bundleId || reqItem.storeItemId.startsWith('bnd_'));
      if (!tryBundleFirst) {
        uniqueItemIds.add(reqItem.storeItemId);
      }
      validatedCartLines.push({ reqItem, qty, tryBundleFirst });
    }

    const itemSnapById = new Map<string, FirebaseFirestore.DocumentSnapshot>();
    if (uniqueItemIds.size > 0) {
      const itemRefs = Array.from(uniqueItemIds).map((id) =>
        adminDb.collection('store_items').doc(id)
      );
      const itemSnaps = await adminDb.getAll(...itemRefs);
      for (const snap of itemSnaps) {
        itemSnapById.set(snap.id, snap);
      }
    }

    const uniqueBundleIds = new Set<string>();
    for (const { reqItem, tryBundleFirst } of validatedCartLines) {
      const itemSnap = !tryBundleFirst ? itemSnapById.get(reqItem.storeItemId) : undefined;
      if (itemSnap && itemSnap.exists) continue;
      const bundleTargetId = (reqItem.bundleId || reqItem.storeItemId).trim();
      if (!bundleTargetId || bundleTargetId.includes('/')) {
        return NextResponse.json(
          { error: 'Invalid item or combo identifier in cart.', code: 'INVALID_CART_ITEM' },
          { status: 400 }
        );
      }
      uniqueBundleIds.add(bundleTargetId);
    }

    const bundleSnapById = new Map<string, FirebaseFirestore.DocumentSnapshot>();
    if (uniqueBundleIds.size > 0) {
      const bundleRefs = Array.from(uniqueBundleIds).map((id) =>
        adminDb.collection('store_bundles').doc(id)
      );
      const bundleSnaps = await adminDb.getAll(...bundleRefs);
      for (const snap of bundleSnaps) {
        bundleSnapById.set(snap.id, snap);
      }
    }

    for (const { reqItem, qty, tryBundleFirst } of validatedCartLines) {
      const itemSnap = !tryBundleFirst ? itemSnapById.get(reqItem.storeItemId) || null : null;

      if (itemSnap && itemSnap.exists) {
        const itemData = itemSnap.data()!;
        if (itemData.storeId !== body.storeId || !itemData.isAvailable || itemData.isDeleted === true) {
          return NextResponse.json(
            { error: `Item "${itemData.name?.en || reqItem.storeItemId}" is out of stock.`, code: 'INSUFFICIENT_STOCK' },
            { status: 400 }
          );
        }

        const unitPrice = Number(itemData.sellingPrice || 0);
        const lineTotal = unitPrice * qty;
        itemsSubtotal += lineTotal;
        individualSubtotal += lineTotal;
        stockDeductionByStoreItemId.set(
          itemSnap.id,
          (stockDeductionByStoreItemId.get(itemSnap.id) || 0) + qty
        );

        lineItems.push({
          storeItemId: itemSnap.id,
          masterItemId: String(itemData.masterItemId || ''),
          categoryId: String(itemData.categoryId || ''),
          name: itemData.name ?? { en: 'Item', kn: 'ಉತ್ಪನ್ನ' },
          unit: String(itemData.unit || ''),
          qty,
          unitPrice,
          lineTotal,
          ...(typeof itemData.imageUrl === 'string' && itemData.imageUrl
            ? { imageUrl: itemData.imageUrl }
            : {}),
          ...(Number(itemData.mrp ?? itemData.compareAtPrice ?? itemData.originalPrice) > unitPrice
            ? { mrp: Number(itemData.mrp ?? itemData.compareAtPrice ?? itemData.originalPrice) }
            : {}),
        });
        continue;
      }

      const bundleTargetId = (reqItem.bundleId || reqItem.storeItemId).trim();
      const bundleSnap = bundleSnapById.get(bundleTargetId);
      if (!bundleSnap || !bundleSnap.exists) {
        return NextResponse.json(
          { error: `Item or combo "${bundleTargetId}" was not found.`, code: 'ITEM_NOT_FOUND' },
          { status: 400 }
        );
      }
      const bundleData = bundleSnap.data()!;
      if (
        bundleData.storeId !== body.storeId ||
        bundleData.isAvailable === false ||
        bundleData.isDeleted === true ||
        bundleData.status !== 'APPROVED'
      ) {
        return NextResponse.json(
          { error: `Combo "${bundleData.name?.en || bundleTargetId}" is currently unavailable.` },
          { status: 400 }
        );
      }

      const constituents = Array.isArray(bundleData.constituents)
        ? (bundleData.constituents as BundleConstituent[])
        : [];
      if (constituents.length < 2) {
        return NextResponse.json({ error: 'Invalid bundle configuration.' }, { status: 400 });
      }

      for (const c of constituents) {
        const needed = Math.max(1, Number(c.qtyPerBundle || 1)) * qty;
        stockDeductionByStoreItemId.set(
          c.storeItemId,
          (stockDeductionByStoreItemId.get(c.storeItemId) || 0) + needed
        );
      }

      const unitPrice = Number(bundleData.bundlePrice || 0);
      const lineTotal = unitPrice * qty;
      itemsSubtotal += lineTotal;

      lineItems.push({
        storeItemId: bundleSnap.id,
        masterItemId: bundleSnap.id,
        categoryId: String(bundleData.categoryId || 'bundles'),
        name: bundleData.name ?? { en: 'Combo', kn: 'ಕಾಂಬೊ' },
        unit: `Combo (${constituents.length} items)`,
        qty,
        unitPrice,
        lineTotal,
        ...(typeof bundleData.imageUrl === 'string' && bundleData.imageUrl
          ? { imageUrl: bundleData.imageUrl }
          : {}),
        isCombo: true,
        bundleId: bundleSnap.id,
        bundleConstituents: constituents,
      });
    }

    if (lineItems.length === 0 || itemsSubtotal <= 0) {
      return NextResponse.json({ error: 'No available items in cart.' }, { status: 400 });
    }

    const minOrderValue = Number(storeData.minOrderValue ?? 0);
    if (minOrderValue > 0 && itemsSubtotal < minOrderValue) {
      const shortfall = Math.max(1, Math.ceil(minOrderValue - itemsSubtotal));
      return NextResponse.json(
        {
          error: `Add ₹${shortfall} more to reach this store's ₹${minOrderValue} minimum order.`,
          code: 'MIN_ORDER_NOT_MET',
        },
        { status: 400 }
      );
    }

    const storeBaseDeliveryFee = Number(
      storeData.deliveryFee ?? fulfillmentSettings.defaultDeliveryFee ?? 0
    );
    const storeFreeAbove = Number(
      storeData.freeDeliveryMinCart ?? fulfillmentSettings.defaultFreeDeliveryMinCart ?? 0
    );

    const preCouponDelivery = computeDeliveryPricing({
      itemsSellingSubtotal: itemsSubtotal,
      fulfillmentMode: mode,
      hasStoreOwnDelivery: Boolean(storeData.hasOwnDelivery ?? true),
      storeDeliveryFee: storeBaseDeliveryFee,
      freeDeliveryThreshold: storeFreeAbove,
      systemDeliveryFee,
    });
    let deliveryFee = preCouponDelivery.effectiveDeliveryFee;
    let deliveryFeeOwner: 'STORE' | 'PLATFORM' | 'NONE' = preCouponDelivery.deliveryFeeOwner;

    // Authoritative server-validated promotional coupon
    const normalizedCoupon = (body.couponCode || '').trim().toUpperCase();
    let matchedOfferId: string | null = null;
    let discountAmount = 0;
    let deliveryDiscountAmount = 0;

    if (normalizedCoupon) {
      const couponCheck = await validateCouponEligibility({
        code: normalizedCoupon,
        subtotal: itemsSubtotal,
        deliveryFee,
        userId: decoded.uid,
        pincode: cleanPincode,
        items: lineItems.map((li) => ({
          storeItemId: li.storeItemId,
          categoryId: li.categoryId,
          lineTotal: li.lineTotal,
          isCombo: Boolean(li.isCombo),
        })),
      });

      if (!couponCheck.valid || !couponCheck.offerId) {
        return NextResponse.json(
          {
            error: couponCheck.reason || 'Coupon is not eligible for this order.',
            ...(couponCheck.reasonCode ? { code: couponCheck.reasonCode } : {}),
          },
          { status: 400 }
        );
      }

      matchedOfferId = couponCheck.offerId;
      const isWaiverCoupon = Boolean(
        couponCheck.waivesDelivery || couponCheck.discountType === 'free_delivery'
      );
      const rawItemDisc = isWaiverCoupon
        ? 0
        : Math.min(
            individualSubtotal,
            Math.max(0, Number(couponCheck.itemDiscountAmount ?? couponCheck.discountAmount ?? 0))
          );

      // Re-evaluate delivery fee against post-coupon subtotal so client and server never drift
      const finalDeliveryPricing = computeDeliveryPricing({
        itemsSellingSubtotal: itemsSubtotal,
        couponItemDiscount: rawItemDisc,
        freeDeliveryWaiverCoupon: isWaiverCoupon,
        couponDeliveryWaiverAmount: isWaiverCoupon
          ? Number(couponCheck.deliveryDiscountAmount ?? preCouponDelivery.baseDeliveryFee)
          : 0,
        fulfillmentMode: mode,
        hasStoreOwnDelivery: Boolean(storeData.hasOwnDelivery ?? true),
        storeDeliveryFee: storeBaseDeliveryFee,
        freeDeliveryThreshold: storeFreeAbove,
        systemDeliveryFee,
      });

      discountAmount = finalDeliveryPricing.couponItemDiscount;
      deliveryDiscountAmount = finalDeliveryPricing.deliveryDiscountAmount;
      deliveryFee = finalDeliveryPricing.effectiveDeliveryFee;
      deliveryFeeOwner = finalDeliveryPricing.deliveryFeeOwner;
    }

    if (mode === 'SELF_PICKUP') {
      deliveryFee = 0;
      deliveryDiscountAmount = 0;
      deliveryFeeOwner = 'NONE';
    }

    const preReferralPayable = Math.max(
      0,
      itemsSubtotal - discountAmount + deliveryFee + platformFee
    );
    const grandTotal = Math.max(0, preReferralPayable - requestedReferralCredit);
    const nowDate = new Date();
    const deadlineDate = new Date(nowDate.getTime() + autoCancelMinutes * 60 * 1000);
    const orderRef = adminDb.collection('orders').doc();
    const rawPickupPrepMinutes = Number(storeData.pickupPrepMinutes);
    const pickupPrepMinutes = Number.isFinite(rawPickupPrepMinutes)
      ? Math.min(120, Math.max(5, Math.floor(rawPickupPrepMinutes)))
      : fulfillmentSettings.defaultPickupPrepMinutes;

    const orderDoc: OrderRecord = {
      id: orderRef.id,
      customerUid: decoded.uid,
      customerEmail: decoded.email || '',
      customerName: decoded.name || decoded.email?.split('@')[0] || 'Shopper',
      customerPhone: cleanPhone,
      ...(cleanDeliveryContactPhone ? { deliveryContactPhone: cleanDeliveryContactPhone } : {}),
      deliveryAddress: mode === 'SELF_PICKUP' ? '' : (body.deliveryAddress || '').trim(),
      ...(mode !== 'SELF_PICKUP' && sanitizeDeliveryLocation(body.deliveryLocation)
        ? { deliveryLocation: sanitizeDeliveryLocation(body.deliveryLocation) }
        : {}),
      pincode: cleanPincode,
      storeId: body.storeId,
      storeOwnerUid: String(storeData.ownerUid || ''),
      storeName: storeData.name ?? { en: 'Local Store', kn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' },
      ...(mode === 'SELF_PICKUP'
        ? {
            storePickupAddress: [
              storeData.place?.addressLine,
              storeData.place?.landmark,
            ].filter((part) => typeof part === 'string' && part.trim()).join(', '),
            storePickupHours: getTodayPickupHours(storeData),
            storePhone: String(storeData.phone || ''),
            pickupPrepMinutes,
          }
        : {}),
      storeUpiId: String(storeData.upiId || ''),
      ...(sanitizeTrustedCloudinaryUrl(storeData.upiQrImageUrl, getConfiguredCloudinaryCloudName())
        ? {
            storeUpiQrImageUrl: sanitizeTrustedCloudinaryUrl(
              storeData.upiQrImageUrl,
              getConfiguredCloudinaryCloudName()
            )!,
          }
        : {}),
      cityId,
      fulfillmentMode: mode,
      items: lineItems,
      itemsSubtotal,
      deliveryFee,
      platformFee,
      deliveryFeeOwner,
      ...(normalizedCoupon
        ? {
            couponCode: normalizedCoupon,
            ...(matchedOfferId ? { couponOfferId: matchedOfferId } : {}),
            discountAmount,
            ...(deliveryDiscountAmount > 0 ? { deliveryDiscountAmount } : {}),
          }
        : {}),
      grandTotal,
      status: 'PENDING_ACCEPTANCE',
      paymentStatus: 'PENDING_STORE_ACCEPTANCE',
      paymentVerification: 'UNPAID',
      paymentMethod: requestedPaymentMethod,
      allowCashOnPickup: Boolean(storeData.allowCashOnPickup),
      referralCreditUsed: requestedReferralCredit,
      referralOffsetApplied: false,
      acceptDeadlineAt: deadlineDate.toISOString(),
      autoCancelMinutes,
      pickupCode: mode === 'SELF_PICKUP' ? generateFourDigitOtp() : null,
      isLockedForEdit: false,
      isLockedForCancel: false,
      createdAt: nowDate.toISOString(),
      updatedAt: nowDate.toISOString(),
    };

    const storeRef = adminDb.collection('stores').doc(body.storeId);
    const buyerUserRef = adminDb.collection('users').doc(decoded.uid);
    const directLinePrices = new Map<string, number>();
    const bundleLines = new Map<string, OrderLineItem>();
    for (const li of lineItems) {
      if (li.isCombo && li.bundleId) {
        bundleLines.set(li.bundleId, li);
      } else {
        directLinePrices.set(li.storeItemId, li.unitPrice);
      }
    }

    try {
      const transactionResult = await adminDb.runTransaction(async (tx) => {
        const idempotencySnap = await tx.get(idempotencyRef);
        if (idempotencySnap.exists) {
          const priorFingerprint = idempotencySnap.get('requestFingerprint');
          if (priorFingerprint && priorFingerprint !== requestFingerprint) {
            throw new OrderTxError(
              'This order request key was already used for a different order.',
              'IDEMPOTENCY_KEY_REUSED',
              409
            );
          }
          const existingOrderId = String(idempotencySnap.get('orderId') || '');
          const existingOrderSnap = await tx.get(adminDb.collection('orders').doc(existingOrderId));
          if (!existingOrderSnap.exists || existingOrderSnap.get('customerUid') !== decoded.uid) {
            throw new OrderTxError(
              'The previous order request could not be recovered.',
              'ORDER_REQUEST_RECOVERY_FAILED',
              409
            );
          }
          return {
            orderId: existingOrderSnap.id,
            order: { id: existingOrderSnap.id, ...existingOrderSnap.data() },
            reused: true as const,
          };
        }

        const loyaltyCardRef = body.applyStampReward
          ? getLoyaltyCardRef(body.storeId, decoded.uid)
          : null;
        const [txStoreSnap, customerRiskSnap, txUserSnap, txLoyaltyCardSnap] = await Promise.all([
          tx.get(storeRef),
          tx.get(customerRiskRef),
          tx.get(buyerUserRef),
          loyaltyCardRef ? tx.get(loyaltyCardRef) : Promise.resolve(null),
        ]);

        if (!txStoreSnap.exists) {
          throw new OrderTxError('Store not found.', 'STORE_NOT_FOUND', 404);
        }
        const txStoreData = txStoreSnap.data()!;
        if (!txStoreData.isApproved || txStoreData.isPausedForDues || txStoreData.isDeleted === true) {
          throw new OrderTxError('Store is currently unavailable for orders.', 'STORE_UNAVAILABLE', 400);
        }
        if (
          requestedPaymentMethod === 'CASH' &&
          (mode !== 'SELF_PICKUP' || txStoreData.allowCashOnPickup !== true)
        ) {
          throw new OrderTxError(
            'Cash payment is only available for self-pickup orders at participating stores.',
            'CASH_ON_PICKUP_NOT_ALLOWED',
            400
          );
        }
        if (requestedReferralCredit > 0) {
          const txWalletBalance = Math.max(
            0,
            Number(txUserSnap.exists ? txUserSnap.get('walletBalance') : 0)
          );
          const maxRedeemable = computeMaxRedeemableReferralCredit({
            walletBalance: txWalletBalance,
            subtotal: itemsSubtotal,
            maxPerOrderInr: referralConfig.maxPerOrderInr ?? 50,
            minOrderInr: referralConfig.minOrderInr,
            preReferralPayable,
            isActive: referralConfig.isActive,
          });
          if (requestedReferralCredit > maxRedeemable) {
            throw new OrderTxError(
              'Referral credit is unavailable or exceeds the eligible limit for this order.',
              'REFERRAL_CREDIT_UNAVAILABLE',
              400
            );
          }
        }
        const txAvailability = evaluateStoreAvailability({
          isOpen: Boolean(txStoreData.isOpen),
          closedNote: typeof txStoreData.closedNote === 'string' ? txStoreData.closedNote : '',
          isPausedForDues: Boolean(txStoreData.isPausedForDues),
          isApproved: Boolean(txStoreData.isApproved),
          schedule: txStoreData.schedule ?? null,
          manualOverride: txStoreData.manualOverride ?? null,
          rushMode: txStoreData.rushMode ?? null,
          rushResumeAt: typeof txStoreData.rushResumeAt === 'string' ? txStoreData.rushResumeAt : null,
        });
        if (!txAvailability.isOpen) {
          throw new OrderTxError(
            'Store closed before your order could be submitted. Please try again when open.',
            'STORE_CLOSED',
            400
          );
        }
        if (txAvailability.pickupOnly && mode !== 'SELF_PICKUP') {
          throw new OrderTxError(
            'This store switched to self-pickup only while handling counter rush.',
            'PICKUP_ONLY_RUSH',
            400
          );
        }

        const txMinOrderValue = Number(txStoreData.minOrderValue ?? 0);
        if (txMinOrderValue > 0 && itemsSubtotal < txMinOrderValue) {
          const shortfall = Math.max(1, Math.ceil(txMinOrderValue - itemsSubtotal));
          throw new OrderTxError(
            `Add ₹${shortfall} more to reach this store's ₹${txMinOrderValue} minimum order.`,
            'MIN_ORDER_NOT_MET',
            400
          );
        }

        const customerRisk = normalizeCustomerRiskState(
          customerRiskSnap.exists ? customerRiskSnap.data() : null
        );
        if (
          customerRisk.restrictedUntil &&
          Date.parse(customerRisk.restrictedUntil) > Date.now()
        ) {
          throw new CustomerOrderRiskHoldError(customerRisk.restrictedUntil);
        }

        // Firestore transaction reads must execute BEFORE any writes: read store_bundles + store_items
        const bundleIds = [...bundleLines.keys()];
        const bundleSnaps =
          bundleIds.length > 0
            ? await tx.getAll(...bundleIds.map((id) => adminDb.collection('store_bundles').doc(id)))
            : [];
        for (const bSnap of bundleSnaps) {
          const line = bundleLines.get(bSnap.id);
          if (!bSnap.exists || !line) {
            throw new OrderTxError('A combo bundle in your cart is no longer available.', 'BUNDLE_UNAVAILABLE', 400);
          }
          const bData = bSnap.data()!;
          if (
            bData.storeId !== body.storeId ||
            bData.isAvailable === false ||
            bData.isDeleted === true ||
            bData.status !== 'APPROVED'
          ) {
            throw new OrderTxError(
              `Combo "${bData.name?.en || bSnap.id}" is currently unavailable.`,
              'BUNDLE_UNAVAILABLE',
              400
            );
          }
          if (Number(bData.bundlePrice || 0) !== line.unitPrice) {
            throw new OrderTxError(
              `Price changed for "${bData.name?.en || bSnap.id}". Please refresh checkout.`,
              'PRICE_CHANGED',
              409
            );
          }
        }

        const deductedIds = [...stockDeductionByStoreItemId.keys()];
        const stockSnaps =
          deductedIds.length > 0
            ? await tx.getAll(...deductedIds.map((id) => adminDb.collection('store_items').doc(id)))
            : [];

        const stockUpdates: Array<{
          ref: FirebaseFirestore.DocumentReference;
          nextStock: number;
          stillAvailable: boolean;
        }> = [];
        for (const sSnap of stockSnaps) {
          if (!sSnap.exists) {
            throw new OrderTxError('An item in your order is no longer available.', 'INSUFFICIENT_STOCK', 400);
          }
          const sData = sSnap.data()!;
          const needQty = stockDeductionByStoreItemId.get(sSnap.id) || 0;
          if (sData.storeId !== body.storeId || sData.isAvailable === false || sData.isDeleted === true) {
            throw new OrderTxError(
              `"${sData.name?.en || sSnap.id}" is out of stock.`,
              'INSUFFICIENT_STOCK',
              400
            );
          }
          const expectedUnitPrice = directLinePrices.get(sSnap.id);
          if (expectedUnitPrice !== undefined && Number(sData.sellingPrice || 0) !== expectedUnitPrice) {
            throw new OrderTxError(
              `Price changed for "${sData.name?.en || sSnap.id}". Please review your cart.`,
              'PRICE_CHANGED',
              409
            );
          }
          if (typeof sData.stockQty === 'number') {
            if (sData.stockQty < needQty) {
              throw new OrderTxError(
                `Only ${Math.max(0, sData.stockQty)} left for "${sData.name?.en || sSnap.id}".`,
                'INSUFFICIENT_STOCK',
                400
              );
            }
            const nextStock = Math.max(0, sData.stockQty - needQty);
            stockUpdates.push({
              ref: sSnap.ref,
              nextStock,
              stillAvailable: nextStock > 0,
            });
          }
        }

        let couponTxRefs: {
          offerRef: FirebaseFirestore.DocumentReference;
          redRef: FirebaseFirestore.DocumentReference;
          statRef: FirebaseFirestore.DocumentReference;
          usedRed: number;
          usedByUser: number;
        } | null = null;

        if (matchedOfferId) {
          const offerRef = adminDb.collection('promotional_offers').doc(matchedOfferId);
          const redRef = adminDb
            .collection('promotional_offer_redemptions')
            .doc(`${matchedOfferId}_${decoded.uid}`);
          const statRef = adminDb
            .collection('promotional_offer_stats')
            .doc(`${matchedOfferId}_${getTodayIST()}`);

          const [offerSnap, redSnap] = await Promise.all([tx.get(offerRef), tx.get(redRef)]);
          if (!offerSnap.exists) {
            throw new OrderTxError('Coupon offer no longer exists.', 'COUPON_INVALID', 400);
          }
          const latestOffer = offerSnap.data()!;
          const offerWindow = evaluateOfferActiveWindow({
            status: typeof latestOffer.status === 'string' ? latestOffer.status : undefined,
            isActive: typeof latestOffer.isActive === 'boolean' ? latestOffer.isActive : undefined,
            schedule: latestOffer.schedule as { startAt?: string; endAt?: string } | undefined,
          });
          if (offerWindow.state === 'inactive') {
            throw new OrderTxError('This promotional offer is not currently active.', 'COUPON_INACTIVE', 400);
          }
          if (offerWindow.state === 'expired') {
            throw new OrderTxError('This coupon has expired.', 'COUPON_EXPIRED', 400);
          }
          if (offerWindow.state === 'upcoming') {
            throw new OrderTxError('This coupon offer has not started yet.', 'COUPON_NOT_ACTIVE', 400);
          }
          const maxRed = Number(latestOffer.coupon?.maxRedemptions || 0);
          const usedRed = Number(latestOffer.coupon?.redemptionCount || 0);
          if (maxRed > 0 && usedRed >= maxRed) {
            throw new OrderTxError('Coupon redemption limit reached.', 'COUPON_LIMIT_REACHED', 400);
          }

          const perUserLimit = Number(latestOffer.coupon?.perUserLimit || 0);
          const usedByUser = redSnap.exists ? Number(redSnap.data()?.count || 0) : 0;
          if (perUserLimit > 0 && usedByUser >= perUserLimit) {
            throw new OrderTxError('You have reached the usage limit for this coupon.', 'COUPON_USER_LIMIT', 400);
          }

          if (latestOffer.targeting?.restrictedToUid && latestOffer.targeting.restrictedToUid !== decoded.uid) {
            throw new OrderTxError('This coupon is linked to another account.', 'COUPON_INVALID', 400);
          }
          const allowedPins = Array.isArray(latestOffer.targeting?.pincodes)
            ? latestOffer.targeting.pincodes.map((p: unknown) => String(p).trim()).filter(Boolean)
            : [];
          if (cleanPincode && allowedPins.length > 0 && !allowedPins.includes(cleanPincode)) {
            throw new OrderTxError('This coupon is not valid for this pincode.', 'PINCODE_MISMATCH', 400);
          }
          const allowedCats = Array.isArray(latestOffer.targeting?.storeCategoryIds)
            ? latestOffer.targeting.storeCategoryIds.map((c: unknown) => String(c).trim()).filter(Boolean)
            : [];
          const individualLines = lineItems.filter(
            (li) => !li.isCombo && !String(li.storeItemId || '').startsWith('bnd_')
          );
          const txEligibleSubtotal =
            allowedCats.length > 0
              ? individualLines
                  .filter((li) => li.categoryId && allowedCats.includes(li.categoryId))
                  .reduce((sum, li) => sum + Math.max(0, Number(li.lineTotal || 0)), 0)
              : individualSubtotal;
          if (allowedCats.length > 0 && txEligibleSubtotal <= 0) {
            throw new OrderTxError('This coupon does not apply to items in your cart.', 'ITEM_NOT_ELIGIBLE', 400);
          }
          const txMinOrder = Number(latestOffer.coupon?.minOrderValue || 0);
          if (txMinOrder > 0 && txEligibleSubtotal < txMinOrder) {
            throw new OrderTxError('Order subtotal no longer meets coupon minimum.', 'MIN_ORDER_NOT_MET', 400);
          }
          if (latestOffer.coupon?.newUserOnly) {
            const priorOrdersSnap = await tx.get(
              adminDb.collection('orders').where('customerUid', '==', decoded.uid).limit(20)
            );
            const hasPriorOrder = priorOrdersSnap.docs.some(
              (d) => !['CANCELLED', 'REJECTED', 'EXPIRED', 'AUTO_CANCELLED'].includes(String(d.get('status') || ''))
            );
            if (hasPriorOrder) {
              throw new OrderTxError('This offer is available on your first order only.', 'FIRST_ORDER_ONLY', 400);
            }
          }

          couponTxRefs = { offerRef, redRef, statRef, usedRed, usedByUser };
        }

        if (couponTxRefs && matchedOfferId) {
          tx.update(couponTxRefs.offerRef, {
            'coupon.redemptionCount': couponTxRefs.usedRed + 1,
            updatedAt: nowDate.toISOString(),
          });

          tx.set(
            couponTxRefs.redRef,
            {
              offerId: matchedOfferId,
              userId: decoded.uid,
              count: couponTxRefs.usedByUser + 1,
              lastOrderId: orderRef.id,
              lastRedeemedAt: nowDate.toISOString(),
            },
            { merge: true }
          );

          tx.set(
            couponTxRefs.statRef,
            {
              offerId: matchedOfferId,
              date: getTodayIST(),
              redemptions: FieldValue.increment(1),
              ordersAttributed: FieldValue.increment(grandTotal),
              updatedAt: nowDate.toISOString(),
            },
            { merge: true }
          );
        }

        for (const u of stockUpdates) {
          tx.update(u.ref, {
            stockQty: u.nextStock,
            isAvailable: u.stillAvailable,
            updatedAt: nowDate.toISOString(),
          });
        }

        const prevOrderSeq = Number(txStoreData.orderSequence || 0);
        const nextOrderSeq =
          Number.isFinite(prevOrderSeq) && prevOrderSeq >= 0
            ? Math.floor(prevOrderSeq) + 1
            : 1;
        const shortOrderNumber = formatShortOrderNumber(nextOrderSeq);

        tx.update(storeRef, {
          orderSequence: nextOrderSeq,
        });

        let loyaltyDiscountAmount = 0;
        let loyaltyDiscountApplied = false;
        if (body.applyStampReward && loyaltyCardRef && txLoyaltyCardSnap?.exists) {
          try {
            const txPlan = resolveEffectivePlan(txStoreData);
            const txLoyaltyConfig = normalizeLoyaltyConfigForPlan(
              txStoreData.loyaltyConfig,
              txPlan
            );
            const cardData = txLoyaltyCardSnap.data() || {};
            const calc = computeClosedLoopLoyaltyDiscount({
              config: txLoyaltyConfig,
              card: {
                rewardReady: cardData.rewardReady === true,
                expiresAt: typeof cardData.expiresAt === 'string' ? cardData.expiresAt : '',
              },
              orderSubtotal: itemsSubtotal,
              nowMs: nowDate.getTime(),
            });
            if (calc.eligible && calc.discountAmount > 0) {
              loyaltyDiscountAmount = Math.min(grandTotal, calc.discountAmount);
              if (loyaltyDiscountAmount > 0) {
                loyaltyDiscountApplied = true;
                tx.set(
                  loyaltyCardRef,
                  {
                    stamps: 0,
                    rewardReady: false,
                    updatedAt: nowDate.toISOString(),
                  },
                  { merge: true }
                );
              }
            }
          } catch {
            // Fail-soft: loyalty errors never block checkout
          }
        }

        const adjustedGrandTotal = Math.max(0, grandTotal - loyaltyDiscountAmount);
        const finalOrderDoc = {
          ...orderDoc,
          grandTotal: adjustedGrandTotal,
          ...(loyaltyDiscountApplied
            ? {
                loyaltyDiscountApplied: true,
                loyaltyDiscountAmount,
              }
            : {}),
          orderSequence: nextOrderSeq,
          orderNumber: shortOrderNumber,
          stockDeducted: stockUpdates.length > 0,
          stockRestored: false,
        };

        tx.set(orderRef, finalOrderDoc);
        tx.create(idempotencyRef, {
          uid: decoded.uid,
          orderId: orderRef.id,
          requestFingerprint,
          createdAt: nowDate.toISOString(),
          expiresAt: Timestamp.fromMillis(nowDate.getTime() + 7 * 24 * 60 * 60 * 1000),
        });
        return { orderId: orderRef.id, order: finalOrderDoc, reused: false as const };
      });

      if (!transactionResult.reused) {
        const placedOrder = transactionResult.order;
        const storeLabel = String(placedOrder.storeName?.en || 'your store');
        const shortOrder =
          (typeof placedOrder.orderNumber === 'string' && placedOrder.orderNumber.trim()) ||
          placedOrder.id.slice(-4).toUpperCase();
        await notifyOrderParticipants({
          orderId: placedOrder.id,
          customerUid: placedOrder.customerUid,
          storeOwnerUid: placedOrder.storeOwnerUid,
          title: `Order Placed (#${shortOrder})`,
          customerMessage: `Hi {{customerName}}, we sent order #${shortOrder} (INR ${placedOrder.grandTotal}) to ${storeLabel}. Auto-cancels if unaccepted in ${placedOrder.autoCancelMinutes}m.`,
          sellerMessage: `Hi {{sellerName}}, ${placedOrder.customerName} placed order #${shortOrder} (${placedOrder.fulfillmentMode.replace(/_/g, ' ').toLowerCase()}). Accept within ${placedOrder.autoCancelMinutes} mins.`,
          actionHref: '/en/orders',
          dedupeKey: `order_placed_${placedOrder.id}`,
        });
      }

      // Scope invalidation to affected store and buyer recommendation cache; avoid town-wide catalog thrashing
      // on every order placement (checkout reads live store_items directly in transaction).
      invalidateMemoryCachePrefix(`user-rec-orders:${decoded.uid}:`);
      revalidateCacheTags([
        storeTag(String(orderDoc.storeId || '')),
        CACHE_TAGS_P4.STORE_BUNDLES,
      ]);

      return NextResponse.json(transactionResult);
    } catch (txErr) {
      if (txErr instanceof CustomerOrderRiskHoldError) {
        return NextResponse.json(
          {
            error: 'Ordering is temporarily restricted after repeated pickup no-shows.',
            code: 'RISK_HOLD',
            restrictedUntil: txErr.restrictedUntil,
          },
          { status: 403 }
        );
      }
      if (txErr instanceof OrderTxError) {
        return NextResponse.json(
          { error: txErr.message, code: txErr.code },
          { status: txErr.statusCode }
        );
      }
      logServerEvent('error', 'orders.create.tx_failed', {
        uid: decoded.uid,
        storeId: body.storeId,
        error: txErr instanceof Error ? txErr.name : 'tx_error',
      });
      return NextResponse.json(
        { error: 'Unable to submit order right now. Please review your cart and try again.', code: 'ORDER_CREATE_FAILED' },
        { status: 400 }
      );
    }
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    logServerEvent('error', 'orders.create.unhandled_error', {
      error: error instanceof Error ? error.name : 'unknown',
    });
    return NextResponse.json({ error: 'Failed to place order.' }, { status: 500 });
  }
}
