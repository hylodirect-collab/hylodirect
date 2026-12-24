import { NextRequest, NextResponse } from 'next/server';
import {
  getCachedPublicCoupons,
  getCachedPublicOfferCards,
} from '@/lib/offers/public-offers.server';
import type { OfferPlacement } from '@/types/promotional-offers';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const audienceParam = searchParams.get('audience') === 'store_owner' ? 'store_owner' : 'customer';
    const placementParam = (searchParams.get('placement') ||
      (audienceParam === 'store_owner'
        ? 'store_owner_landing_carousel'
        : 'customer_landing_carousel')) as OfferPlacement;
    const pincode = (searchParams.get('pincode') || '').trim();
    const storeStatus = (searchParams.get('storeStatus') || '').trim().toLowerCase();
    const locale: 'en' | 'kn' = searchParams.get('locale') === 'kn' ? 'kn' : 'en';
    const includeCoupons = searchParams.get('includeCoupons') === '1';

    const [cards, coupons] = await Promise.all([
      getCachedPublicOfferCards({
        audience: audienceParam,
        placement: placementParam,
        pincode,
        storeStatus,
        locale,
      }),
      includeCoupons
        ? getCachedPublicCoupons({ pincode, locale }).catch(() => [])
        : Promise.resolve(undefined),
    ]);

    return NextResponse.json(
      {
        audience: audienceParam,
        placement: placementParam,
        count: cards.length,
        offers: cards,
        ...(includeCoupons ? { coupons: coupons || [] } : {}),
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=180',
        },
      }
    );
  } catch (error) {
    console.error('[offers/public] error:', error);
    return NextResponse.json(
      { audience: 'customer', placement: 'customer_landing_carousel', count: 0, offers: [] },
      { status: 200 }
    );
  }
}
