import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireSameOrigin, SESSION_COOKIE_NAME } from '@/lib/api/auth';
import { validateCouponEligibility } from '@/lib/offers/coupon-engine';

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const body = (await req.json()) as {
      code?: string;
      subtotal?: number;
      deliveryFee?: number;
      pincode?: string | null;
    };
    const identity = req.cookies.get(SESSION_COOKIE_NAME)?.value
      ? await requireApiIdentity(req)
      : null;

    const result = await validateCouponEligibility({
      code: body.code || '',
      subtotal: Number(body.subtotal || 0),
      deliveryFee: Number(body.deliveryFee || 0),
      userId: identity?.uid || null,
      pincode: body.pincode || null,
    });

    return NextResponse.json(result, { status: result.valid ? 200 : 400 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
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
