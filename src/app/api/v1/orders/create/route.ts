import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { FulfillmentMode, OrderLineItem, OrderRecord } from '@/types/order';

interface CreateOrderBody {
  storeId: string;
  fulfillmentMode: FulfillmentMode;
  customerPhone: string;
  deliveryAddress: string;
  pincode: string;
  couponCode?: string;
  items: Array<{ storeItemId: string; qty: number }>;
}

function generateFourDigitOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getTodayIST(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + istOffsetMs).toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const idToken = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(idToken);

    const body = (await req.json()) as CreateOrderBody;
    if (!body.storeId || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'Cart items and storeId are required.' }, { status: 400 });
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

    if (!storeData.isOpen) {
      return NextResponse.json(
        { error: 'Store is currently closed. Please try again when open.' },
        { status: 400 }
      );
    }

    const cityId = String(storeData.cityId || 'shiggaon');
    const citySnap = await adminDb.collection('cities').doc(cityId).get();
    const cityData = citySnap.exists ? citySnap.data()! : {};
    const autoCancelMinutes = Math.min(
      30,
      Math.max(20, Number(cityData.autoCancelMinutes ?? 25))
    );
    const systemDeliveryFee = Number(cityData.systemDeliveryFee ?? 25);

    const mode: FulfillmentMode = body.fulfillmentMode || 'SELF_PICKUP';
    if (mode === 'STORE_DELIVERY' && !storeData.hasOwnDelivery) {
      return NextResponse.json(
        { error: 'This store does not offer store-owned delivery.' },
        { status: 400 }
      );
    }

    const cleanPincode = (body.pincode || storeData.pincodes?.[0] || '581205').trim();

    if (mode !== 'SELF_PICKUP' && !(body.deliveryAddress || '').trim()) {
      return NextResponse.json(
        { error: 'Delivery address is required for home delivery.' },
        { status: 400 }
      );
    }

    // Recompute prices server-side from store_items
    const lineItems: OrderLineItem[] = [];
    let itemsSubtotal = 0;

    for (const reqItem of body.items) {
      const qty = Math.floor(Number(reqItem.qty || 0));
      if (qty <= 0 || !reqItem.storeItemId) continue;

      const itemSnap = await adminDb.collection('store_items').doc(reqItem.storeItemId).get();
      if (!itemSnap.exists) continue;
      const itemData = itemSnap.data()!;
      if (itemData.storeId !== body.storeId || !itemData.isAvailable) {
        return NextResponse.json(
          { error: `Item "${itemData.name?.en || reqItem.storeItemId}" is out of stock.` },
          { status: 400 }
        );
      }

      const unitPrice = Number(itemData.sellingPrice || 0);
      const lineTotal = unitPrice * qty;
      itemsSubtotal += lineTotal;

      lineItems.push({
        storeItemId: itemSnap.id,
        masterItemId: String(itemData.masterItemId || ''),
        categoryId: String(itemData.categoryId || ''),
        name: itemData.name ?? { en: 'Item', kn: 'ಉತ್ಪನ್ನ' },
        unit: String(itemData.unit || ''),
        qty,
        unitPrice,
        lineTotal,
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

    // Optional server-validated promotional coupon
    const normalizedCoupon = (body.couponCode || '').trim().toUpperCase();
    let matchedOfferId: string | null = null;
    let matchedOfferData: FirebaseFirestore.DocumentData | null = null;
    let discountAmount = 0;

    if (normalizedCoupon) {
      const offersSnap = await adminDb.collection('promotional_offers').get();
      for (const docSnap of offersSnap.docs) {
        const d = docSnap.data();
        if ((d.coupon?.code || '').trim().toUpperCase() === normalizedCoupon) {
          matchedOfferId = docSnap.id;
          matchedOfferData = d;
          break;
        }
      }

      if (!matchedOfferId || !matchedOfferData) {
        return NextResponse.json({ error: 'Invalid coupon code.' }, { status: 400 });
      }

      if (matchedOfferData.status !== 'live') {
        return NextResponse.json({ error: 'Coupon offer is not active.' }, { status: 400 });
      }

      const nowMs = Date.now();
      const startMs = matchedOfferData.schedule?.startAt
        ? Date.parse(matchedOfferData.schedule.startAt)
        : NaN;
      const endMs = matchedOfferData.schedule?.endAt
        ? Date.parse(matchedOfferData.schedule.endAt)
        : NaN;
      if ((!Number.isNaN(startMs) && nowMs < startMs) || (!Number.isNaN(endMs) && nowMs > endMs)) {
        return NextResponse.json({ error: 'Coupon has expired.' }, { status: 400 });
      }

      const allowedPincodes: string[] = matchedOfferData.targeting?.pincodes || [];
      if (allowedPincodes.length > 0 && !allowedPincodes.includes(cleanPincode)) {
        return NextResponse.json(
          { error: `Coupon valid only for pincodes: ${allowedPincodes.join(', ')}.` },
          { status: 400 }
        );
      }

      const couponMinOrder = Number(matchedOfferData.coupon?.minOrderValue || 0);
      if (couponMinOrder > 0 && itemsSubtotal < couponMinOrder) {
        return NextResponse.json(
          { error: `Minimum order value of INR ${couponMinOrder} required for ${normalizedCoupon}.` },
          { status: 400 }
        );
      }

      if (matchedOfferData.coupon?.newUserOnly) {
        const priorOrders = await adminDb
          .collection('orders')
          .where('customerUid', '==', decoded.uid)
          .limit(1)
          .get();
        if (!priorOrders.empty) {
          return NextResponse.json(
            { error: 'This coupon is only valid for first-time customers.' },
            { status: 400 }
          );
        }
      }

      const dType = matchedOfferData.coupon?.discountType || 'flat';
      const dVal = Math.max(0, Number(matchedOfferData.coupon?.discountValue || 0));
      if (dType === 'free_delivery') {
        discountAmount = deliveryFee;
        deliveryFee = 0;
        deliveryFeeOwner = 'NONE';
      } else if (dType === 'percent') {
        discountAmount = Math.min(itemsSubtotal, Math.round((itemsSubtotal * Math.min(100, dVal)) / 100));
      } else {
        discountAmount = Math.min(itemsSubtotal, dVal);
      }
    }

    const grandTotal = Math.max(0, itemsSubtotal + deliveryFee - discountAmount);
    const nowDate = new Date();
    const deadlineDate = new Date(nowDate.getTime() + autoCancelMinutes * 60 * 1000);
    const orderRef = adminDb.collection('orders').doc();

    const orderDoc: OrderRecord = {
      id: orderRef.id,
      customerUid: decoded.uid,
      customerEmail: decoded.email || '',
      customerName: decoded.name || decoded.email?.split('@')[0] || 'Shopper',
      customerPhone: cleanPhone,
      deliveryAddress: (body.deliveryAddress || '').trim(),
      pincode: cleanPincode,
      storeId: body.storeId,
      storeOwnerUid: String(storeData.ownerUid || ''),
      storeName: storeData.name ?? { en: 'Local Store', kn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' },
      storeUpiId: String(storeData.upiId || ''),
      cityId,
      fulfillmentMode: mode,
      items: lineItems,
      itemsSubtotal,
      deliveryFee,
      deliveryFeeOwner,
      ...(normalizedCoupon ? { couponCode: normalizedCoupon, discountAmount } : {}),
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
      await adminDb.runTransaction(async (tx) => {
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

        tx.set(orderRef, orderDoc);
      });
    } catch (txErr) {
      const msg = txErr instanceof Error ? txErr.message : 'Coupon could not be redeemed.';
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    return NextResponse.json({
      orderId: orderRef.id,
      order: orderDoc,
    });
  } catch (error) {
    console.error('Order creation error:', error);
    return NextResponse.json({ error: 'Failed to place order.' }, { status: 500 });
  }
}
