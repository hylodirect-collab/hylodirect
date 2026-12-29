import { NextRequest, NextResponse } from 'next/server';
import { consolidateCatalogItems } from '@/lib/catalog/consolidateCatalogItems';
import {
  clampPageSize,
  getCachedCities,
  getCachedDirectoryByCity,
} from '@/lib/cache/firestore-cache.server';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const cityId = (sp.get('cityId') || 'shiggaon').trim().toLowerCase();
    const slug = (sp.get('slug') || 'all').trim().toLowerCase();
    const sort = sp.get('sort') || 'relevance';
    const search = (sp.get('search') || '').trim().toLowerCase();
    const cursor = sp.get('cursor')?.trim() || null;
    const limit = clampPageSize(sp.get('limit'), 24, 12, 50);

    const [directory, cities] = await Promise.all([
      getCachedDirectoryByCity(cityId),
      getCachedCities(),
    ]);

    const activeCategory =
      slug && slug !== 'all'
        ? directory.categories.find((c) => c.id.toLowerCase() === slug) || null
        : null;

    const consolidated = consolidateCatalogItems(directory.items);

    let filtered = consolidated.filter((item) => {
      if (slug && slug !== 'all' && item.categoryId.toLowerCase() !== slug) {
        return false;
      }
      if (!search) return true;
      const haystack = `${item.nameEn} ${item.nameKn} ${item.storeNameEn} ${item.storeNameKn} ${item.categoryNameEn} ${item.unit} ${item.searchTokensText}`.toLowerCase();
      return haystack.includes(search);
    });

    if (sort === 'discount') {
      filtered = [...filtered].sort(
        (a, b) => b.discountPercent - a.discountPercent || b.savingsInr - a.savingsInr
      );
    } else if (sort === 'price_asc') {
      filtered = [...filtered].sort((a, b) => a.sellingPrice - b.sellingPrice);
    } else if (sort === 'price_desc') {
      filtered = [...filtered].sort((a, b) => b.sellingPrice - a.sellingPrice);
    } else {
      filtered = [...filtered].sort(
        (a, b) =>
          Number(b.storeIsOpen) - Number(a.storeIsOpen) ||
          b.searchBoostWeight - a.searchBoostWeight ||
          b.discountPercent - a.discountPercent
      );
    }

    const totalCount = filtered.length;
    const startIdx = cursor
      ? Math.max(0, filtered.findIndex((i) => i.id === cursor) + 1)
      : 0;
    const pageItems = filtered.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < totalCount;
    const nextCursor =
      hasMore && pageItems.length > 0 ? pageItems[pageItems.length - 1].id : null;

    return NextResponse.json(
      {
        cityId,
        categories: directory.categories,
        activeCategory,
        items: pageItems,
        totalCount,
        nextCursor,
        hasMore,
        storesCount: directory.stores.length,
        cities: cities.filter((c) => c.isActive !== false).map((c) => ({
          id: c.id,
          name: c.name || { en: c.id, kn: c.id },
          pincodes: c.pincodes || [],
        })),
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=30, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (error) {
    console.error('[catalog/categories GET] error:', error);
    return NextResponse.json(
      { error: 'Unable to load category items right now.' },
      { status: 500 }
    );
  }
}
