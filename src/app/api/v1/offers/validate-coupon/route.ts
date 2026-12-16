import { NextRequest, NextResponse } from 'next/server';
import { validateCouponEligibility } from '@/lib/offers/coupon-engine';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      code?: string;
      subtotal?: number;
      deliveryFee?: number;
      userId?: string | null;
      pincode?: string | null;
    };

    const result = await validateCouponEligibility({
      code: body.code || '',
      subtotal: Number(body.subtotal || 0),
      deliveryFee: Number(body.deliveryFee || 0),
      userId: body.userId || null,
      pincode: body.pincode || null,
    });

    return NextResponse.json(result, { status: result.valid ? 200 : 400 });
  } catch (error) {
    console.error('[offers/validate-coupon] error:', error);
    return NextResponse.json(
      {
        valid: false,
        reason: 'Unable to validate coupon right now.',
        discountAmount: 0,
        waivesDelivery: false,
        finalPayable: 0,
      },
      { status: 500 }
    );
  }
}
