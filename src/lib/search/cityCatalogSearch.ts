'use client';

import { openDB } from 'idb';
import MiniSearch from 'minisearch';
import { CatalogSearchItem, CityCatalogBundle } from '@/types/inventory';

const DB_NAME = 'hylodirect-catalog-cache';
const STORE_NAME = 'city_bundles';
const CLIENT_TTL_MS = 180 * 1000; // 3 minutes client TTL with instant configVersion invalidation
const MEMORY_CATALOG_CACHE = new Map<string, CachedRecord>();

export function peekSyncCityCatalog(
  cityId: string,
  expectedConfigVersion?: string
): CityCatalogBundle | null {
  const mem = MEMORY_CATALOG_CACHE.get(cityId);
  if (!mem) return null;
  const versionMatches =
    !expectedConfigVersion ||
    expectedConfigVersion === '0' ||
    mem.bundle.configVersion === expectedConfigVersion;
  if (!versionMatches || Date.now() - mem.cachedAt > CLIENT_TTL_MS) return null;
  return mem.bundle;
}

export function seedCityCatalogMemoryCache(cityId: string, bundle: CityCatalogBundle): void {
  MEMORY_CATALOG_CACHE.set(cityId, { cityId, cachedAt: Date.now(), bundle });
}

export async function invalidateCityCatalogCache(cityId?: string): Promise<void> {
  if (cityId) MEMORY_CATALOG_CACHE.delete(cityId);
  else MEMORY_CATALOG_CACHE.clear();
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
  if (!forceRefresh) {
    const syncHit = peekSyncCityCatalog(cityId, expectedConfigVersion);
    if (syncHit) return syncHit;
  }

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
      MEMORY_CATALOG_CACHE.set(cityId, cached);
      return cached.bundle;
    }
  }

  const res = await fetch(
    `/api/v1/catalog/${encodeURIComponent(cityId)}${forceRefresh ? `?v=${Date.now()}` : ''}`,
    { cache: forceRefresh ? 'no-store' : 'default' }
  );
  if (!res.ok) {
    const stale = (await db.get(STORE_NAME, cityId)) as CachedRecord | undefined;
    if (stale) return stale.bundle;
    throw new Error('Unable to load town catalog.');
  }

  const bundle = (await res.json()) as CityCatalogBundle;
  const record: CachedRecord = { cityId, cachedAt: Date.now(), bundle };
  MEMORY_CATALOG_CACHE.set(cityId, record);
  await db.put(STORE_NAME, record);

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