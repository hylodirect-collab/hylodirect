import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getOptionalApiIdentity,
  requireSameOrigin,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { validateCouponEligibility, type CouponCartItemInput } from '@/lib/offers/coupon-engine';

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const body = (await req.json()) as {
      code?: string;
      subtotal?: number;
      cartTotal?: number;
      deliveryFee?: number;
      pincode?: string | null;
      locale?: 'en' | 'kn';
      items?: Array<{ storeItemId?: string; qty?: number }>;
    };

    const identity = await getOptionalApiIdentity(req);

    // Resolve authoritative categoryId and lineTotal from store_items when cart items are provided
    let resolvedItems: CouponCartItemInput[] | undefined;
    let authoritativeSubtotal = Math.max(0, Number(body.subtotal ?? body.cartTotal ?? 0));

    if (Array.isArray(body.items) && body.items.length > 0) {
      resolvedItems = [];
      let sum = 0;
      const itemSnaps = await Promise.all(
        body.items
          .filter((i) => typeof i?.storeItemId === 'string' && i.storeItemId && !i.storeItemId.includes('/'))
          .slice(0, 50)
          .map(async (i) => ({
            qty: Math.max(1, Math.floor(Number(i.qty || 1))),
            snap: await adminDb.collection('store_items').doc(i.storeItemId!).get(),
          }))
      );
      for (const entry of itemSnaps) {
        if (!entry.snap.exists) continue;
        const unitPrice = Number(entry.snap.get('sellingPrice') || 0);
        const lineTotal = unitPrice * entry.qty;
        sum += lineTotal;
        resolvedItems.push({
          storeItemId: entry.snap.id,
          categoryId: String(entry.snap.get('categoryId') || ''),
          lineTotal,
        });
      }
      if (resolvedItems.length > 0) {
        authoritativeSubtotal = sum;
      }
    }

    const result = await validateCouponEligibility({
      code: body.code || '',
      subtotal: authoritativeSubtotal,
      deliveryFee: Number(body.deliveryFee || 0),
      userId: identity?.uid || null,
      pincode: body.pincode || null,
      items: resolvedItems,
      locale: body.locale === 'kn' ? 'kn' : 'en',
    });

    return NextResponse.json(result, {
      status: result.valid ? 200 : 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        {
          valid: false,
          reason: error.message,
          error: error.message,
          code: error.code,
          discountAmount: 0,
          itemDiscountAmount: 0,
          deliveryDiscountAmount: 0,
          totalSavingsAmount: 0,
          waivesDelivery: false,
          finalPayable: 0,
        },
        { status: error.status }
      );
    }
    console.error('[offers/validate-coupon] error:', error);
    return NextResponse.json(
      {
        valid: false,
        reason: "We couldn't verify this coupon right now. Please try again.",
        discountAmount: 0,
        itemDiscountAmount: 0,
        deliveryDiscountAmount: 0,
        totalSavingsAmount: 0,
        waivesDelivery: false,
        finalPayable: 0,
      },
      { status: 500 }
    );
  }
}
