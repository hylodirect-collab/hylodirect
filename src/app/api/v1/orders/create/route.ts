import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { validateCouponEligibility } from '@/lib/offers/coupon-engine';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { getFulfillmentSettings } from '@/lib/platform/fulfillment-settings.server';
import { notifyOrderParticipants } from '@/lib/notifications/dispatcher.server';
import { normalizeCustomerRiskState } from '@/lib/orders/customer-risk.server';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { FulfillmentMode, OrderLineItem, OrderRecord } from '@/types/order';
import { sanitizeDeliveryLocation } from '@/lib/location/delivery-pin';
import type { BundleConstituent } from '@/types/phase4';

class CustomerOrderRiskHoldError extends Error {
  constructor(readonly restrictedUntil: string) {
    super('RISK_HOLD');
  }
}

interface CreateOrderBody {
  storeId: string;
  fulfillmentMode: FulfillmentMode;
  customerPhone: string;
  deliveryAddress?: string;
  deliveryLocation?: unknown;
  pincode?: string;
  couponCode?: string;
  items: Array<{ storeItemId: string; qty: number; isCombo?: boolean; bundleId?: string }>;
}

function generateFourDigitOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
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
      !['SELF_PICKUP', 'STORE_DELIVERY', 'SYSTEM_DELIVERY'].includes(body.fulfillmentMode)
    ) {
      return NextResponse.json({ error: 'Invalid order request.' }, { status: 400 });
    }
    const requestFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          storeId: body.storeId,
          fulfillmentMode: body.fulfillmentMode,
          customerPhone: body.customerPhone,
          deliveryAddress: body.deliveryAddress || '',
          pincode: body.pincode,
          couponCode: body.couponCode || null,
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

    const cleanPhone = (body.customerPhone || '').trim();
    if (!/^\d{10}$/.test(cleanPhone)) {
      return NextResponse.json(
        { error: 'Enter a valid 10-digit mobile number.' },
        { status: 400 }
      );
    }

    const storeSnap = await adminDb.collection('stores').doc(body.storeId).get();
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
    const [citySnap, platformSettings, fulfillmentSettings] = await Promise.all([
      adminDb.collection('cities').doc(cityId).get(),
      getPlatformSettings(),
      getFulfillmentSettings(),
    ]);
    const cityData = citySnap.exists ? citySnap.data()! : {};
    const autoCancelMinutes = Math.min(
      60,
      Math.max(5, Number(cityData.autoCancelMinutes ?? 25))
    );
    const systemDeliveryFee = Math.max(0, Number(cityData.systemDeliveryFee ?? 25));
    const platformFee = Math.max(0, Number(platformSettings.platformFeeInr ?? 0));

    const mode: FulfillmentMode = body.fulfillmentMode;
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

    const cleanPincode = (body.pincode || storeData.pincodes?.[0] || '581205').trim();

    if (
      mode !== 'SELF_PICKUP' &&
      (!(body.deliveryAddress || '').trim() || !/^\d{6}$/.test(cleanPincode))
    ) {
      return NextResponse.json(
        { error: 'Delivery address is required for home delivery.' },
        { status: 400 }
      );
    }

    // Recompute prices server-side from store_items & store_bundles
    const lineItems: OrderLineItem[] = [];
    const stockDeductionByStoreItemId = new Map<string, number>();
    let itemsSubtotal = 0;

    for (const reqItem of body.items) {
      const qty = Math.floor(Number(reqItem.qty || 0));
      if (qty <= 0 || !reqItem.storeItemId || reqItem.storeItemId.includes('/')) continue;

      const tryBundleFirst = Boolean(reqItem.isCombo || reqItem.bundleId || reqItem.storeItemId.startsWith('bnd_'));
      const itemSnap = !tryBundleFirst
        ? await adminDb.collection('store_items').doc(reqItem.storeItemId).get()
        : null;

      if (itemSnap && itemSnap.exists) {
        const itemData = itemSnap.data()!;
        if (itemData.storeId !== body.storeId || !itemData.isAvailable || itemData.isDeleted === true) {
          return NextResponse.json(
            { error: `Item "${itemData.name?.en || reqItem.storeItemId}" is out of stock.` },
            { status: 400 }
          );
        }

        const unitPrice = Number(itemData.sellingPrice || 0);
        const lineTotal = unitPrice * qty;
        itemsSubtotal += lineTotal;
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
      const bundleSnap = await adminDb.collection('store_bundles').doc(bundleTargetId).get();
      if (!bundleSnap.exists) continue;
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
      return NextResponse.json(
        { error: `Minimum order value for this store is INR ${minOrderValue}.` },
        { status: 400 }
      );
    }

    let deliveryFee = 0;
    let deliveryFeeOwner: 'STORE' | 'PLATFORM' | 'NONE' = 'NONE';

    if (mode === 'STORE_DELIVERY') {
      const baseFee = Number(storeData.deliveryFee ?? 0);
      const freeAbove = Number(storeData.freeDeliveryMinCart ?? 0);
      deliveryFee = freeAbove > 0 && itemsSubtotal >= freeAbove ? 0 : baseFee;
      deliveryFeeOwner = deliveryFee > 0 ? 'STORE' : 'NONE';
    } else if (mode === 'SYSTEM_DELIVERY') {
      deliveryFee = systemDeliveryFee;
      deliveryFeeOwner = 'PLATFORM';
    }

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
        })),
      });

      if (!couponCheck.valid || !couponCheck.offerId) {
        return NextResponse.json(
          { error: couponCheck.reason || 'Coupon is not eligible for this order.' },
          { status: 400 }
        );
      }

      matchedOfferId = couponCheck.offerId;
      if (couponCheck.waivesDelivery || couponCheck.discountType === 'free_delivery') {
        deliveryDiscountAmount = Math.min(
          deliveryFee,
          Math.max(0, Number(couponCheck.deliveryDiscountAmount ?? deliveryFee))
        );
        deliveryFee = Math.max(0, deliveryFee - deliveryDiscountAmount);
        if (deliveryFee === 0) {
          deliveryFeeOwner = 'NONE';
        }
        discountAmount = 0;
      } else {
        discountAmount = Math.min(
          itemsSubtotal,
          Math.max(0, Number(couponCheck.itemDiscountAmount ?? couponCheck.discountAmount ?? 0))
        );
      }
    }

    if (mode === 'SELF_PICKUP') {
      deliveryFee = 0;
      deliveryDiscountAmount = 0;
      deliveryFeeOwner = 'NONE';
    }

    const grandTotal = Math.max(0, itemsSubtotal - discountAmount + deliveryFee + platformFee);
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
            discountAmount,
            ...(deliveryDiscountAmount > 0 ? { deliveryDiscountAmount } : {}),
          }
        : {}),
      grandTotal,
      status: 'PENDING_ACCEPTANCE',
      paymentStatus: 'PENDING_STORE_ACCEPTANCE',
      acceptDeadlineAt: deadlineDate.toISOString(),
      autoCancelMinutes,
      pickupCode: mode === 'SELF_PICKUP' ? generateFourDigitOtp() : null,
      isLockedForEdit: false,
      isLockedForCancel: false,
      createdAt: nowDate.toISOString(),
      updatedAt: nowDate.toISOString(),
    };

    try {
      const transactionResult = await adminDb.runTransaction(async (tx) => {
        const idempotencySnap = await tx.get(idempotencyRef);
        if (idempotencySnap.exists) {
          const priorFingerprint = idempotencySnap.get('requestFingerprint');
          if (priorFingerprint && priorFingerprint !== requestFingerprint) {
            throw new Error('IDEMPOTENCY_KEY_REUSED');
          }
          const existingOrderId = String(idempotencySnap.get('orderId') || '');
          const existingOrderSnap = await tx.get(adminDb.collection('orders').doc(existingOrderId));
          if (!existingOrderSnap.exists || existingOrderSnap.get('customerUid') !== decoded.uid) {
            throw new Error('ORDER_REQUEST_RECOVERY_FAILED');
          }
          return {
            orderId: existingOrderSnap.id,
            order: { id: existingOrderSnap.id, ...existingOrderSnap.data() },
            reused: true as const,
          };
        }

        const customerRiskSnap = await tx.get(customerRiskRef);
        const customerRisk = normalizeCustomerRiskState(
          customerRiskSnap.exists ? customerRiskSnap.data() : null
        );
        if (
          customerRisk.restrictedUntil &&
          Date.parse(customerRisk.restrictedUntil) > Date.now()
        ) {
          throw new CustomerOrderRiskHoldError(customerRisk.restrictedUntil);
        }

        // Firestore transaction reads must execute BEFORE any writes: read all involved store_items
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
            throw new Error('An item in your order is no longer available.');
          }
          const sData = sSnap.data()!;
          const needQty = stockDeductionByStoreItemId.get(sSnap.id) || 0;
          if (sData.storeId !== body.storeId || sData.isAvailable === false || sData.isDeleted === true) {
            throw new Error(`"${sData.name?.en || sSnap.id}" is out of stock.`);
          }
          if (typeof sData.stockQty === 'number') {
            if (sData.stockQty < needQty) {
              throw new Error(
                `Only ${Math.max(0, sData.stockQty)} left for "${sData.name?.en || sSnap.id}".`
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

        if (matchedOfferId) {
          const offerRef = adminDb.collection('promotional_offers').doc(matchedOfferId);
          const redRef = adminDb
            .collection('promotional_offer_redemptions')
            .doc(`${matchedOfferId}_${decoded.uid}`);
          const statRef = adminDb
            .collection('promotional_offer_stats')
            .doc(`${matchedOfferId}_${getTodayIST()}`);

          const offerSnap = await tx.get(offerRef);
          if (!offerSnap.exists) {
            throw new Error('Coupon offer no longer exists.');
          }
          const latestOffer = offerSnap.data()!;
          const maxRed = Number(latestOffer.coupon?.maxRedemptions || 0);
          const usedRed = Number(latestOffer.coupon?.redemptionCount || 0);
          if (maxRed > 0 && usedRed >= maxRed) {
            throw new Error('Coupon redemption limit reached.');
          }

          const perUserLimit = Number(latestOffer.coupon?.perUserLimit || 0);
          const redSnap = await tx.get(redRef);
          const usedByUser = redSnap.exists ? Number(redSnap.data()?.count || 0) : 0;
          if (perUserLimit > 0 && usedByUser >= perUserLimit) {
            throw new Error('You have reached the usage limit for this coupon.');
          }

          tx.update(offerRef, {
            'coupon.redemptionCount': usedRed + 1,
            updatedAt: nowDate.toISOString(),
          });

          tx.set(
            redRef,
            {
              offerId: matchedOfferId,
              userId: decoded.uid,
              count: usedByUser + 1,
              lastOrderId: orderRef.id,
              lastRedeemedAt: nowDate.toISOString(),
            },
            { merge: true }
          );

          tx.set(
            statRef,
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

        tx.set(orderRef, {
          ...orderDoc,
          stockDeducted: stockUpdates.length > 0,
          stockRestored: false,
        });
        tx.create(idempotencyRef, {
          uid: decoded.uid,
          orderId: orderRef.id,
          requestFingerprint,
          createdAt: nowDate.toISOString(),
        });
        return { orderId: orderRef.id, order: orderDoc, reused: false as const };
      });

      if (!transactionResult.reused) {
        const placedOrder = transactionResult.order;
        const storeLabel = String(placedOrder.storeName?.en || 'your store');
        const shortOrder = placedOrder.id.slice(0, 8).toUpperCase();
        await notifyOrderParticipants({
          orderId: placedOrder.id,
          customerUid: placedOrder.customerUid,
          storeOwnerUid: placedOrder.storeOwnerUid,
          title: `Order Placed (#HD-${shortOrder})`,
          customerMessage: `Hi {{customerName}}, we sent order #HD-${shortOrder} (INR ${placedOrder.grandTotal}) to ${storeLabel}. Auto-cancels if unaccepted in ${placedOrder.autoCancelMinutes}m.`,
          sellerMessage: `Hi {{sellerName}}, ${placedOrder.customerName} placed a ${placedOrder.fulfillmentMode.replace(/_/g, ' ').toLowerCase()} order. Accept within ${placedOrder.autoCancelMinutes} mins.`,
          actionHref: '/en/orders',
          dedupeKey: `order_placed_${placedOrder.id}`,
        });
      }

      revalidateCacheTags([
        cityCatalogTag(String(storeData.cityId || 'shiggaon')),
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.STORE_ITEMS,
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
      const msg = txErr instanceof Error ? txErr.message : 'Coupon could not be redeemed.';
      return NextResponse.json(
        { error: msg },
        {
          status:
            msg === 'ORDER_REQUEST_RECOVERY_FAILED' || msg === 'IDEMPOTENCY_KEY_REUSED'
              ? 409
              : 400,
        }
      );
    }
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Order creation error:', error);
    return NextResponse.json({ error: 'Failed to place order.' }, { status: 500 });
  }
}
