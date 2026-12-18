'use client';

import { openDB } from 'idb';
import MiniSearch from 'minisearch';
import { CatalogSearchItem, CityCatalogBundle } from '@/types/inventory';

const DB_NAME = 'hylodirect-catalog-cache';
const STORE_NAME = 'city_bundles';
const CLIENT_TTL_MS = 30 * 1000; // 30 seconds max before revalidating config/catalog

export async function invalidateCityCatalogCache(cityId?: string): Promise<void> {
  try {
    const db = await getCatalogDb();
    if (cityId) {
      await db.delete(STORE_NAME, cityId);
    } else {
      await db.clear(STORE_NAME);
    }
  } catch {
    // ignore IndexedDB unavailable
  }
}

interface CachedRecord {
  cityId: string;
  cachedAt: number;
  bundle: CityCatalogBundle;
}

async function getCatalogDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'cityId' });
      }
    },
  });
}

export async function fetchCityCatalogWithIndexedDB(
  cityId: string,
  forceRefresh = false,
  expectedConfigVersion?: string
): Promise<CityCatalogBundle> {
  const db = await getCatalogDb();

  if (!forceRefresh) {
    const cached = (await db.get(STORE_NAME, cityId)) as CachedRecord | undefined;
    const hasEnrichedSchema =
      Boolean(cached?.bundle?.merchandising) &&
      (cached?.bundle?.items?.length === 0 || Array.isArray(cached?.bundle?.items?.[0]?.badges));
    const versionMatches =
      !expectedConfigVersion ||
      expectedConfigVersion === '0' ||
      cached?.bundle?.configVersion === expectedConfigVersion;
    if (cached && hasEnrichedSchema && versionMatches && Date.now() - cached.cachedAt < CLIENT_TTL_MS) {
      return cached.bundle;
    }
  }

  const res = await fetch(
    `/api/v1/catalog/${encodeURIComponent(cityId)}${forceRefresh ? `?v=${Date.now()}` : ''}`,
    { cache: forceRefresh ? 'no-store' : 'default' }
  );
  if (!res.ok) {
    // Fallback to stale IndexedDB cache if offline/poor 4G
    const stale = (await db.get(STORE_NAME, cityId)) as CachedRecord | undefined;
    if (stale) return stale.bundle;
    throw new Error('Unable to load town catalog.');
  }

  const bundle = (await res.json()) as CityCatalogBundle;
  await db.put(STORE_NAME, {
    cityId,
    cachedAt: Date.now(),
    bundle,
  } satisfies CachedRecord);

  return bundle;
}

export function createBilingualSearchIndex(items: CatalogSearchItem[]) {
  const miniSearch = new MiniSearch<CatalogSearchItem>({
    fields: [
      'nameEn',
      'nameKn',
      'searchTokensText',
      'categoryNameEn',
      'categoryNameKn',
      'storeNameEn',
      'storeNameKn',
    ],
    storeFields: [
      'id',
      'storeId',
      'masterItemId',
      'storeNameEn',
      'storeNameKn',
      'storeIsOpen',
      'hasOwnDelivery',
      'deliveryFee',
      'freeDeliveryMinCart',
      'pickupPrepMinutes',
      'categoryId',
      'categoryNameEn',
      'categoryNameKn',
      'nameEn',
      'nameKn',
      'unit',
      'variantGroupId',
      'variantLabel',
      'imageUrl',
      'mrp',
      'sellingPrice',
      'discountPercent',
      'savingsInr',
      'searchBoostWeight',
      'salesCount',
      'recentSalesCount',
      'viewCount',
      'cartAddCount',
      'averageRating',
      'reviewCount',
      'updatedAt',
      'badges',
    ],
    searchOptions: {
      boost: { nameEn: 3, nameKn: 3, searchTokensText: 2.5, categoryNameEn: 1.5 },
      prefix: true,
      fuzzy: 0.2,
    },
  });

  miniSearch.addAll(items);
  return miniSearch;
}

export function searchCatalogWithPlanBoost(
  index: MiniSearch<CatalogSearchItem>,
  query: string
): CatalogSearchItem[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const rawResults = index.search(trimmed);

  // Apply store subscription searchBoostWeight while keeping open stores prioritized
  return rawResults
    .map((hit) => {
      const item = hit as unknown as CatalogSearchItem & { score: number };
      const boostFactor = 1 + Math.max(0, (item.searchBoostWeight || 1) - 1) * 0.25;
      const openBonus = item.storeIsOpen ? 1.15 : 0.7;
      return {
        item,
        finalScore: item.score * boostFactor * openBonus,
      };
    })
    .sort((a, b) => b.finalScore - a.finalScore)
    .slice(0, 24)
    .map((entry) => entry.item);
}