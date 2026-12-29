import { unstable_cache } from 'next/cache';
import { withMemoryTtlCache } from '@/lib/cache/ttl-memory-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  collectCursorBatches,
  getCachedCategories,
  getCachedCities,
  getCachedPublicStoresByCity,
} from '@/lib/cache/firestore-cache.server';
import {
  CACHE_TAGS_P4,
  getCachedApprovedStoreBundles,
} from '@/lib/cache/phase4-cache.server';
import { computeRealItemBadges, mergeMerchandisingConfig } from '@/lib/merchandising/defaults';
import { resolveServerProductImage } from '@/lib/media/product-images.server';
import { CatalogSearchItem, CityCatalogBundle, PublicStoreSummary } from '@/types/inventory';

const SALES_STATUSES = new Set([
  'ACCEPTED',
  'PAID',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]);

const getCachedEngagementSignalsRaw = unstable_cache(
  async (): Promise<{
    ratingAgg: Record<string, { sum: number; count: number }>;
    metricsMap: Record<
      string,
      { viewCount: number; cartAddCount: number; orderCount7d?: number; lastOrderedAt?: string }
    >;
  }> => {
    const [reviewsSnap, metricsSnap] = await Promise.all([
      adminDb
        .collection('product_reviews')
        .where('status', '==', 'approved')
        .select('storeItemId', 'rating')
        .limit(60)
        .get(),
      adminDb
        .collection('product_metrics')
        .orderBy('viewCount', 'desc')
        .select('viewCount', 'cartAddCount', 'orderCount7d', 'lastOrderedAt')
        .limit(40)
        .get(),
    ]);

    const ratingAgg: Record<string, { sum: number; count: number }> = {};
    for (const revDoc of reviewsSnap.docs) {
      const sid = String(revDoc.get('storeItemId') || '');
      const rating = Number(revDoc.get('rating') || 0);
      if (!sid || rating < 1 || rating > 5) continue;
      const prev = ratingAgg[sid] || { sum: 0, count: 0 };
      ratingAgg[sid] = { sum: prev.sum + rating, count: prev.count + 1 };
    }

    const metricsMap: Record<
      string,
      { viewCount: number; cartAddCount: number; orderCount7d?: number; lastOrderedAt?: string }
    > = {};
    for (const mDoc of metricsSnap.docs) {
      const orderCount7d = mDoc.get('orderCount7d');
      const lastOrderedAt = mDoc.get('lastOrderedAt');
      metricsMap[mDoc.id] = {
        viewCount: Number(mDoc.get('viewCount') || 0),
        cartAddCount: Number(mDoc.get('cartAddCount') || 0),
        ...(typeof orderCount7d === 'number' && Number.isFinite(orderCount7d)
          ? { orderCount7d }
          : {}),
        ...(typeof lastOrderedAt === 'string' && lastOrderedAt ? { lastOrderedAt } : {}),
      };
    }

    return { ratingAgg, metricsMap };
  },
  ['hylo-cached-engagement-signals-v1'],
  { tags: [CACHE_TAGS.ENGAGEMENT], revalidate: 1800 }
);

function getCachedEngagementSignals() {
  return withMemoryTtlCache(
    'engagement-signals:global',
    { ttlMs: 10 * 60_000, tags: [CACHE_TAGS.ENGAGEMENT] },
    () => getCachedEngagementSignalsRaw()
  );
}

const getCachedCitySalesSignalsRaw = unstable_cache(
  async (
    cityId: string
  ): Promise<{
    salesByItem: Record<string, number>;
    recentSalesByItem: Record<string, number>;
  }> => {
    const ordersSnap = await adminDb
      .collection('orders')
      .where('cityId', '==', cityId)
      .select('status', 'createdAt', 'items')
      .limit(30)
      .get();

    const recentCutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const salesByItem: Record<string, number> = {};
    const recentSalesByItem: Record<string, number> = {};
    for (const orderDoc of ordersSnap.docs) {
      const status = String(orderDoc.get('status') || '');
      if (!SALES_STATUSES.has(status)) continue;
      const createdAtMs = Date.parse(String(orderDoc.get('createdAt') || ''));
      const isRecent = !Number.isNaN(createdAtMs) && createdAtMs >= recentCutoffMs;
      const orderItems = orderDoc.get('items');
      if (!Array.isArray(orderItems)) continue;
      for (const entry of orderItems) {
        const sid = typeof entry?.storeItemId === 'string' ? entry.storeItemId : '';
        const qty = Math.max(1, Number(entry?.qty || 1));
        if (!sid) continue;
        salesByItem[sid] = (salesByItem[sid] || 0) + qty;
        if (isRecent) {
          recentSalesByItem[sid] = (recentSalesByItem[sid] || 0) + qty;
        }
      }
    }

    return { salesByItem, recentSalesByItem };
  },
  ['hylo-cached-city-sales-signals-v2'],
  { tags: [CACHE_TAGS.CITY_SALES_SIGNALS], revalidate: 900 }
);

function getCachedCitySalesSignals(cityId: string) {
  const cleanCity = cityId.trim().toLowerCase();
  return withMemoryTtlCache(
    `city-sales-signals:${cleanCity}`,
    { ttlMs: 5 * 60_000, tags: [CACHE_TAGS.CITY_SALES_SIGNALS] },
    () => getCachedCitySalesSignalsRaw(cleanCity)
  );
}

async function buildCityCatalogBundle(cityId: string): Promise<CityCatalogBundle> {
  const [summarySnap, configMetaSnap] = await Promise.all([
    adminDb.collection('city_catalog_summaries').doc(cityId).get().catch(() => null),
    adminDb.collection('platform_settings').doc('public_config_meta').get(),
  ]);
  const liveConfigVersion = configMetaSnap.exists ? String(configMetaSnap.data()?.version || '1') : '1';
  if (summarySnap?.exists && summarySnap.get('dirty') !== true) {
    const cachedBundle = summarySnap.get('bundle') as CityCatalogBundle | undefined;
    const generatedAtMs = cachedBundle?.generatedAt ? Date.parse(cachedBundle.generatedAt) : 0;
    const isFresh = generatedAtMs > 0 && Date.now() - generatedAtMs < 30 * 60_000;
    if (
      isFresh &&
      cachedBundle &&
      Array.isArray(cachedBundle.items) &&
      Array.isArray(cachedBundle.stores) &&
      String(cachedBundle.configVersion || '') === liveConfigVersion
    ) {
      return cachedBundle;
    }
  }

  const [
    citiesList,
    categories,
    baseStores,
    itemDocs,
    salesSignals,
    engagementSignals,
    merchSnap,
    approvedBundles,
  ] = await Promise.all([
    getCachedCities(),
    getCachedCategories(false),
    getCachedPublicStoresByCity(cityId),
    collectCursorBatches(
      adminDb
        .collection('store_items')
        .where('cityId', '==', cityId)
        .where('isAvailable', '==', true)
        .select(
          'storeId',
          'masterItemId',
          'brand',
          'isCombo',
          'itemType',
          'isDeleted',
          'status',
          'categoryId',
          'searchTokens',
          'mrp',
          'sellingPrice',
          'stockQty',
          'isAvailable',
          'name',
          'unit',
          'variantGroupId',
          'variantLabel',
          'imageUrl',
          'hasVerifiedImage',
          'orderCount7d',
          'lastOrderedAt',
          'updatedAt',
          'createdAt'
        ),
      { batchSize: 50, maxDocs: 450 }
    ),
    getCachedCitySalesSignals(cityId),
    getCachedEngagementSignals(),
    adminDb.collection('platform_settings').doc('storefront_merchandising').get(),
    getCachedApprovedStoreBundles(cityId),
  ]);

  const activeCategories = categories.filter((c) => c.isActive !== false);
  const nowMs = Date.now();
  const merchandising = mergeMerchandisingConfig(
    merchSnap.exists ? (merchSnap.data() as Record<string, unknown>) : null
  );

  const cityEntry = citiesList.find((c) => c.id === cityId);
  const systemDeliveryFee = cityEntry
    ? Number((cityEntry as { systemDeliveryFee?: unknown }).systemDeliveryFee ?? 25)
    : 25;

  const categoryMap = new Map(activeCategories.map((c) => [c.id, c]));

  const salesByItem = new Map<string, number>(Object.entries(salesSignals.salesByItem));
  const recentSalesByItem = new Map<string, number>(Object.entries(salesSignals.recentSalesByItem));
  const ratingAgg = new Map<string, { sum: number; count: number }>(
    Object.entries(engagementSignals.ratingAgg)
  );
  const metricsMap = new Map<
    string,
    { viewCount: number; cartAddCount: number; orderCount7d?: number; lastOrderedAt?: string }
  >(Object.entries(engagementSignals.metricsMap));

  const stores: PublicStoreSummary[] = baseStores.map((s) => ({
    ...s,
    itemCount: 0,
    maxDiscountPercent: 0,
    topCategoryIds: [],
  }));
  const storeMap = new Map<string, PublicStoreSummary>(stores.map((s) => [s.id, s]));

  stores.sort((a, b) => {
    if (a.isOpen !== b.isOpen) return Number(b.isOpen) - Number(a.isOpen);
    return b.searchBoostWeight - a.searchBoostWeight;
  });

  const storeCategoryTracker = new Map<string, Map<string, number>>();
  const storeRatingAgg = new Map<string, { sum: number; count: number }>();
  const storeItemById = new Map<string, Record<string, unknown>>();
  const items: CatalogSearchItem[] = [];

  for (const d of itemDocs) {
    const data = d.data();
    storeItemById.set(d.id, data);
    if (data.isDeleted === true) continue;
    const itemStatus = typeof data.status === 'string' ? data.status : '';
    if (itemStatus && itemStatus !== 'APPROVED') continue;
    const parentStore = storeMap.get(data.storeId);
    if (!parentStore) continue;

    const cat = categoryMap.get(data.categoryId);
    if (data.categoryId && !cat && activeCategories.length > 0) continue;
    const tokens = Array.isArray(data.searchTokens) ? data.searchTokens.join(' ') : '';
    const mrp = Number(data.mrp ?? data.sellingPrice ?? 0);
    const sellingPrice = Number(data.sellingPrice ?? 0);
    const savingsInr = Math.max(0, mrp - sellingPrice);
    const discountPercent =
      mrp > sellingPrice && mrp > 0 ? Math.round((savingsInr / mrp) * 100) : 0;

    const salesCount = salesByItem.get(d.id) || 0;
    const recentSalesCount = recentSalesByItem.get(d.id) || 0;
    const metrics = metricsMap.get(d.id);
    const viewCount = metrics?.viewCount || 0;
    const cartAddCount = metrics?.cartAddCount || 0;
    const ratingEntry = ratingAgg.get(d.id);
    const averageRating = ratingEntry
      ? Math.round((ratingEntry.sum / ratingEntry.count) * 10) / 10
      : null;
    const reviewCount = ratingEntry?.count || 0;
    const updatedAt = String(data.updatedAt || data.createdAt || '');
    const orderCount7d =
      typeof data.orderCount7d === 'number' && Number.isFinite(data.orderCount7d)
        ? data.orderCount7d
        : metrics?.orderCount7d;
    const lastOrderedAt =
      typeof data.lastOrderedAt === 'string' && data.lastOrderedAt
        ? data.lastOrderedAt
        : metrics?.lastOrderedAt;

    const badges = computeRealItemBadges(
      {
        discountPercent,
        savingsInr,
        salesCount,
        recentSalesCount,
        viewCount,
        cartAddCount,
        averageRating,
        reviewCount,
        updatedAt,
      },
      nowMs,
      merchandising.minDiscountForBestValue
    );
    if (
      merchandising.storeBestsellers?.[data.storeId]?.includes(d.id) &&
      !badges.includes('bestseller')
    ) {
      badges.push('bestseller');
    }

    const stockQty =
      typeof data.stockQty === 'number' && Number.isFinite(data.stockQty)
        ? Math.max(0, Math.floor(data.stockQty))
        : undefined;
    const inStock = stockQty === undefined ? data.isAvailable !== false : stockQty > 0;
    const isCombo =
      data.isCombo === true || data.itemType === 'combo' || data.categoryId === 'combos';

    items.push({
      id: d.id,
      storeId: data.storeId,
      masterItemId: typeof data.masterItemId === 'string' ? data.masterItemId : undefined,
      brand: typeof data.brand === 'string' ? data.brand : undefined,
      isCombo,
      stockQty,
      inStock,
      isAvailable: data.isAvailable !== false,
      isDeleted: data.isDeleted === true,
      status: (itemStatus || 'APPROVED') as CatalogSearchItem['status'],
      ...(typeof data.hasVerifiedImage === 'boolean'
        ? { hasVerifiedImage: data.hasVerifiedImage }
        : {}),
      ...(typeof orderCount7d === 'number' ? { orderCount7d } : {}),
      ...(typeof lastOrderedAt === 'string' ? { lastOrderedAt } : {}),
      ...(typeof data.createdAt === 'string' && data.createdAt ? { createdAt: data.createdAt } : {}),
      storeNameEn: parentStore.name.en,
      storeNameKn: parentStore.name.kn,
      storeIsOpen: parentStore.isOpen,
      hasOwnDelivery: parentStore.hasOwnDelivery,
      deliveryFee: parentStore.deliveryFee,
      freeDeliveryMinCart: parentStore.freeDeliveryMinCart,
      pickupPrepMinutes: parentStore.pickupPrepMinutes,
      categoryId: data.categoryId ?? 'general',
      categoryNameEn: cat?.name?.en ?? 'General',
      categoryNameKn: cat?.name?.kn ?? 'ಸಾಮಾನ್ಯ',
      nameEn: data.name?.en ?? '',
      nameKn: data.name?.kn ?? '',
      unit: data.unit ?? '',
      variantGroupId: typeof data.variantGroupId === 'string' ? data.variantGroupId : undefined,
      variantLabel:
        data.variantLabel && typeof data.variantLabel === 'object' ? data.variantLabel : undefined,
      imageUrl: resolveServerProductImage(
        typeof data.masterItemId === 'string' ? data.masterItemId : d.id,
        typeof data.imageUrl === 'string' ? data.imageUrl : '',
        'medium'
      ),
      searchTokensText: tokens,
      mrp,
      sellingPrice,
      discountPercent,
      savingsInr,
      searchBoostWeight: Number(parentStore.searchBoostWeight ?? 1),
      salesCount,
      recentSalesCount,
      viewCount,
      cartAddCount,
      averageRating,
      reviewCount,
      updatedAt,
      badges,
    });

    parentStore.itemCount = (parentStore.itemCount || 0) + 1;
    if (discountPercent > (parentStore.maxDiscountPercent || 0)) {
      parentStore.maxDiscountPercent = discountPercent;
    }
    const catCounts = storeCategoryTracker.get(parentStore.id) || new Map<string, number>();
    const catId = String(data.categoryId || 'general');
    catCounts.set(catId, (catCounts.get(catId) || 0) + 1);
    storeCategoryTracker.set(parentStore.id, catCounts);

    if (ratingEntry && ratingEntry.count > 0) {
      const sAgg = storeRatingAgg.get(parentStore.id) || { sum: 0, count: 0 };
      const sum = ratingAgg.get(d.id)?.sum || 0;
      const cnt = ratingAgg.get(d.id)?.count || 0;
      storeRatingAgg.set(parentStore.id, { sum: sAgg.sum + sum, count: sAgg.count + cnt });
    }
    if (!parentStore.popularItems) parentStore.popularItems = [];
    if (parentStore.popularItems.length < 3 && inStock) {
      parentStore.popularItems.push({
        id: d.id,
        nameEn: String(data.name?.en ?? ''),
        nameKn: String(data.name?.kn ?? data.name?.en ?? ''),
        sellingPrice,
        unit: String(data.unit ?? ''),
      });
    }
  }

  // Append active approved multi-item Store Bundles with live constituent stock derivation
  for (const bundle of approvedBundles) {
    const parentStore = storeMap.get(bundle.storeId);
    if (!parentStore || !Array.isArray(bundle.constituents) || bundle.constituents.length < 2) continue;

    let minBundleStock = Infinity;
    for (const c of bundle.constituents) {
      const constituentDoc = storeItemById.get(c.storeItemId);
      if (!constituentDoc || constituentDoc.isAvailable === false || constituentDoc.isDeleted === true) {
        minBundleStock = 0;
        break;
      }
      const rawStock =
        typeof constituentDoc.stockQty === 'number' && Number.isFinite(constituentDoc.stockQty)
          ? Math.max(0, Math.floor(constituentDoc.stockQty))
          : 50;
      const possible = Math.floor(rawStock / Math.max(1, c.qtyPerBundle || 1));
      if (possible < minBundleStock) minBundleStock = possible;
    }

    const stockQty = Number.isFinite(minBundleStock) ? minBundleStock : 0;
    const inStock = stockQty > 0;
    const mrp = Math.max(bundle.bundlePrice, bundle.mrp || bundle.bundlePrice);
    const sellingPrice = bundle.bundlePrice;
    const savingsInr = Math.max(0, mrp - sellingPrice);
    const discountPercent = mrp > sellingPrice && mrp > 0 ? Math.round((savingsInr / mrp) * 100) : 0;
    const cat = categoryMap.get(bundle.categoryId);
    const constituentNames = bundle.constituents.map((c) => c.name?.en || '').join(' ');

    items.push({
      id: bundle.id,
      storeId: bundle.storeId,
      masterItemId: bundle.id,
      isCombo: true,
      bundleId: bundle.id,
      bundleConstituents: bundle.constituents,
      stockQty,
      inStock,
      storeNameEn: parentStore.name.en,
      storeNameKn: parentStore.name.kn,
      storeIsOpen: parentStore.isOpen,
      hasOwnDelivery: parentStore.hasOwnDelivery,
      deliveryFee: parentStore.deliveryFee,
      freeDeliveryMinCart: parentStore.freeDeliveryMinCart,
      pickupPrepMinutes: parentStore.pickupPrepMinutes,
      categoryId: bundle.categoryId || 'bundles',
      categoryNameEn: cat?.name?.en ?? 'Combo Packs',
      categoryNameKn: cat?.name?.kn ?? 'ಕಾಂಬೊ ಪ್ಯಾಕ್‌ಗಳು',
      nameEn: bundle.name.en,
      nameKn: bundle.name.kn || bundle.name.en,
      unit: `Combo (${bundle.constituents.length} items)`,
      imageUrl: bundle.imageUrl,
      searchTokensText: `${bundle.name.en} ${bundle.name.kn} combo bundle kit ${constituentNames}`.toLowerCase(),
      mrp,
      sellingPrice,
      discountPercent,
      savingsInr,
      searchBoostWeight: Number(parentStore.searchBoostWeight ?? 1) + 0.1,
      salesCount: salesByItem.get(bundle.id) || 0,
      recentSalesCount: recentSalesByItem.get(bundle.id) || 0,
      viewCount: 0,
      cartAddCount: 0,
      averageRating: null,
      reviewCount: 0,
      updatedAt: bundle.updatedAt,
      badges: discountPercent >= 10 ? ['best_value'] : [],
    });

    parentStore.itemCount = (parentStore.itemCount || 0) + 1;
    if (discountPercent > (parentStore.maxDiscountPercent || 0)) {
      parentStore.maxDiscountPercent = discountPercent;
    }
  }

  for (const store of stores) {
    const pinnedIds = merchandising.storePopularPins?.[store.id] || [];
    if (pinnedIds.length > 0) {
      const storeInStock = items.filter((it) => it.storeId === store.id && it.inStock !== false);
      const pinnedEntries = pinnedIds
        .map((pid) => storeInStock.find((it) => it.id === pid))
        .filter((it): it is CatalogSearchItem => Boolean(it))
        .map((it) => ({
          id: it.id,
          nameEn: it.nameEn,
          nameKn: it.nameKn || it.nameEn,
          sellingPrice: it.sellingPrice,
          unit: it.unit,
        }));
      const remaining = (store.popularItems || []).filter(
        (p) => !pinnedEntries.some((pe) => pe.id === p.id)
      );
      store.popularItems = [...pinnedEntries, ...remaining].slice(0, 3);
    }

    const catCounts = storeCategoryTracker.get(store.id);
    if (catCounts) {
      store.topCategoryIds = [...catCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id]) => id);
    }
    const rAgg = storeRatingAgg.get(store.id);
    const orderRatingCount = Math.max(
      0,
      Math.floor(Number(store.orderRatingCount ?? store.ratingCount ?? 0) || 0)
    );
    store.orderRatingCount = orderRatingCount;
    store.ratingCount = orderRatingCount;
    // Keep completed-order store ratings strictly separate from product_reviews counts
    store.productReviewCount = rAgg?.count || 0;
    store.reviewCount = orderRatingCount;
  }

  const bundle: CityCatalogBundle = {
    cityId,
    systemDeliveryFee,
    configVersion: liveConfigVersion,
    generatedAt: new Date().toISOString(),
    stores,
    categories: activeCategories,
    items,
    merchandising,
  };

  try {
    const serializedBytes = Buffer.byteLength(JSON.stringify(bundle), 'utf8');
    await adminDb
      .collection('city_catalog_summaries')
      .doc(cityId)
      .set(
        {
          cityId,
          totalStores: stores.length,
          totalItems: items.length,
          configVersion: liveConfigVersion,
          dirty: false,
          updatedAt: bundle.generatedAt,
          ...(serializedBytes < 750_000 ? { bundle } : { bundle: null }),
        },
        { merge: true }
      );
  } catch {
    // Non-blocking summary cache write
  }

  return bundle;
}

export function getCachedCityCatalog(cityId: string): Promise<CityCatalogBundle> {
  const cleanCity = cityId.trim().toLowerCase() || 'shiggaon';
  const tags = [
    CACHE_TAGS.CITY_CATALOG,
    cityCatalogTag(cleanCity),
    CACHE_TAGS.CATEGORIES,
    CACHE_TAGS.STORES,
    CACHE_TAGS.CITIES,
    CACHE_TAGS_P4.STORE_BUNDLES,
  ];
  return withMemoryTtlCache(
    `city-catalog:${cleanCity}`,
    { ttlMs: 5 * 60_000, tags },
    () => {
      const cached = unstable_cache(
        async () => buildCityCatalogBundle(cleanCity),
        ['hylodirect-city-catalog-v2', cleanCity],
        {
          tags,
          revalidate: 900,
        }
      );
      return cached();
    }
  );
}
