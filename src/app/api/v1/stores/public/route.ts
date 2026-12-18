import { NextRequest, NextResponse } from 'next/server';
import {
  clampPageSize,
  getCachedCities,
  getCachedDirectoryByCity,
} from '@/lib/cache/firestore-cache.server';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const cityId = (sp.get('cityId') || 'shiggaon').trim().toLowerCase();
    const categoryId = (sp.get('categoryId') || 'all').trim().toLowerCase();
    const openOnly = sp.get('openOnly') === '1';
    const search = (sp.get('search') || '').trim().toLowerCase();
    const cursor = sp.get('cursor')?.trim() || null;
    const limit = clampPageSize(sp.get('limit'), 24, 12, 50);

    const [directory, cities] = await Promise.all([
      getCachedDirectoryByCity(cityId),
      getCachedCities(),
    ]);

    const filtered = directory.stores.filter((store) => {
      if (openOnly && !store.isOpen) return false;
      if (
        categoryId &&
        categoryId !== 'all' &&
        !(store.topCategoryIds || []).some((c) => c.toLowerCase() === categoryId)
      ) {
        return false;
      }
      if (!search) return true;
      const haystack = `${store.name.en} ${store.name.kn} ${store.addressLine || ''} ${store.landmark || ''}`.toLowerCase();
      return haystack.includes(search);
    });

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
          'Cache-Control': 'public, max-age=15, s-maxage=180, stale-while-revalidate=60',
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
