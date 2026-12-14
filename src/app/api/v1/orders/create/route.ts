import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { FulfillmentMode, OrderLineItem, OrderRecord } from '@/types/order';

interface CreateOrderBody {
  storeId: string;
  fulfillmentMode: FulfillmentMode;
  customerPhone: string;
  deliveryAddress: string;
  pincode: string;
  items: Array<{ storeItemId: string; qty: number }>;
}

function generateFourDigitOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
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
        name: itemData.name ?? { en: 'Item', kn: '\u0C89\u0C9F\u0CAA\u0CA8\u0CCD\u0CA8' },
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

    const grandTotal = itemsSubtotal + deliveryFee;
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
      pincode: (body.pincode || storeData.pincodes?.[0] || '581205').trim(),
      storeId: body.storeId,
      storeOwnerUid: String(storeData.ownerUid || ''),
      storeName: storeData.name ?? { en: 'Local Store', kn: '\u0CB8\u0CCD\u0CA5\u0CB3\u0CC0\u0CAF \u0C85\u0C82\u0C97\u0CA1\u0CBF' },
      storeUpiId: String(storeData.upiId || ''),
      cityId,
      fulfillmentMode: mode,
      items: lineItems,
      itemsSubtotal,
      deliveryFee,
      deliveryFeeOwner,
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

    await orderRef.set(orderDoc);

    return NextResponse.json({
      orderId: orderRef.id,
      order: orderDoc,
    });
  } catch (error) {
    console.error('Order creation error:', error);
    return NextResponse.json({ error: 'Failed to place order.' }, { status: 500 });
  }
}