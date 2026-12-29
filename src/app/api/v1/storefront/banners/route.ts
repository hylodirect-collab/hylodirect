import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import {
  getCachedApprovedBannersForStore,
  getCachedApprovedCityBanners,
  isBannerCurrentlyActive,
} from '@/lib/cache/phase4-cache.server';

export async function GET(req: NextRequest) {
  try {
    const storeId = req.nextUrl.searchParams.get('storeId')?.trim() || '';
    const cityId = req.nextUrl.searchParams.get('cityId')?.trim() || '';
    const placement = req.nextUrl.searchParams.get('placement')?.trim() || '';
    if (!storeId && !cityId) {
      return NextResponse.json({ banners: [] });
    }
    const nowMs = Date.now();

    const raw = storeId
      ? await getCachedApprovedBannersForStore(storeId)
      : await getCachedApprovedCityBanners(cityId);

    const active = raw
      .filter((b) => isBannerCurrentlyActive(b, nowMs))
      .filter((b) => (!placement ? true : b.placements.includes(placement as never)))
      .slice(0, 12);

    return NextResponse.json(
      { banners: active },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
        },
      }
    );
  } catch (error) {
    console.error('[storefront/banners GET] error:', error);
    return NextResponse.json({ banners: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { bannerId?: string; event?: 'impression' | 'click' };
    const bannerId = typeof body.bannerId === 'string' ? body.bannerId.trim() : '';
    const event = body.event === 'click' ? 'click' : body.event === 'impression' ? 'impression' : null;
    if (!bannerId || bannerId.includes('/') || !event) {
      return NextResponse.json({ error: 'Invalid banner event payload.' }, { status: 400 });
    }

    const field = event === 'click' ? 'clicks' : 'impressions';
    await adminDb
      .collection('seller_banners')
      .doc(bannerId)
      .update({
        [field]: FieldValue.increment(1),
      })
      .catch(() => null);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
