import { NextRequest, NextResponse } from 'next/server';
import {
  clampPageSize,
  getCachedCities,
  getCachedDirectoryByCity,
} from '@/lib/cache/firestore-cache.server';
import { rankStoresForUser } from '@/lib/ranking/storeRanking';
import { getRankingConfig } from '@/lib/ranking/config';
import { isTopRated, resolveOrderRatingCount } from '@/lib/ratings/constants';
import { resolveStoreVertical } from '@/lib/store/verticals';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const cityId = (sp.get('cityId') || 'shiggaon').trim().toLowerCase();
    const categoryId = (sp.get('categoryId') || 'all').trim().toLowerCase();
    const vertical = (sp.get('vertical') || 'all').trim().toLowerCase();
    const openOnly = sp.get('openOnly') === '1';
    const freeDelivery = sp.get('freeDelivery') === '1';
    const fastPickup = sp.get('fastPickup') === '1';
    const topRated = sp.get('topRated') === '1';
    const offersOnly = sp.get('offers') === '1';
    const search = (sp.get('search') || '').trim().toLowerCase();
    const cursor = sp.get('cursor')?.trim() || null;
    const limit = clampPageSize(sp.get('limit'), 12, 10, 20);

    const [directory, cities, rankingConfig] = await Promise.all([
      getCachedDirectoryByCity(cityId),
      getCachedCities(),
      getRankingConfig(cityId),
    ]);

    const filtered = rankStoresForUser(
      directory.stores.filter((store) => {
        if (openOnly && !store.isOpen) return false;
        if (freeDelivery && !(store.hasOwnDelivery && (store.deliveryFee === 0 || store.freeDeliveryMinCart > 0))) {
          return false;
        }
        if (fastPickup && (store.pickupPrepMinutes ?? 15) > 20) return false;
        if (topRated && !isTopRated(store.averageRating, resolveOrderRatingCount(store))) return false;
        if (offersOnly && (store.maxDiscountPercent || 0) <= 0 && !store.activeBannerBadge) return false;
        if (vertical && vertical !== 'all' && resolveStoreVertical(store) !== vertical) {
          return false;
        }
        if (
          categoryId &&
          categoryId !== 'all' &&
          !(store.topCategoryIds || []).some((c) => c.toLowerCase() === categoryId)
        ) {
          return false;
        }
        if (!search) return true;
        const haystack = `${store.name.en} ${store.name.kn} ${store.storeCategory || ''} ${store.addressLine || ''} ${store.landmark || ''}`.toLowerCase();
        return haystack.includes(search);
      }),
      null,
      { cityId, planBoostConfig: rankingConfig.planBoost ?? null }
    );

    const totalCount = filtered.length;
    const startIdx = cursor
      ? Math.max(0, filtered.findIndex((s) => s.id === cursor) + 1)
      : 0;
    const pageStores = filtered.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < totalCount;
    const nextCursor =
      hasMore && pageStores.length > 0 ? pageStores[pageStores.length - 1].id : null;

    return NextResponse.json(
      {
        cityId,
        stores: pageStores,
        totalCount,
        nextCursor,
        hasMore,
        categories: directory.categories,
        cities: cities.filter((c) => c.isActive !== false).map((c) => ({
          id: c.id,
          name: c.name || { en: c.id, kn: c.id },
          pincodes: c.pincodes || [],
        })),
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=30, s-maxage=180, stale-while-revalidate=300',
        },
      }
    );
  } catch (error) {
    console.error('[stores/public GET] error:', error);
    return NextResponse.json(
      { error: 'Unable to load neighborhood stores right now.' },
      { status: 500 }
    );
  }
}
