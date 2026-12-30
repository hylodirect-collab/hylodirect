import { revalidateTag, unstable_cache } from 'next/cache';
import {
  invalidateMemoryCacheTags,
  withMemoryTtlCache,
} from '@/lib/cache/ttl-memory-cache.server';
import {
  FieldPath,
  type CollectionReference,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { deriveStoreApprovalStatus, getPlatformSettings } from '@/lib/platform/settings.server';
import { resolveServerCategoryImage, resolveServerProductImage } from '@/lib/media/product-images.server';
import { getConfiguredCloudinaryCloudName, sanitizeTrustedCloudinaryUrl } from '@/lib/payments/upi';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { extractValidCoords } from '@/lib/logistics/eta';
import type { CategoryConfig } from '@/types/admin';
import type { CatalogSearchItem, PublicStoreSummary } from '@/types/inventory';
import { tryNormalizeDisplayTemplate, tryNormalizeTemplateAccent } from '@/lib/store/display-templates';

export const CACHE_TAGS = {
  CATEGORIES: 'categories',
  MASTER_ITEMS: 'master_items',
  STORES: 'stores',
  STORE_ITEMS: 'store_items',
  CITIES: 'cities',
  CITY_CATALOG: 'city-catalog',
  CITY_SALES_SIGNALS: 'city-sales-signals',
  ADMIN_OVERVIEW: 'admin-overview',
  RECOMMENDATIONS: 'customer-recommendations',
  SETTINGS: 'platform-settings',
  GLOBAL_CONFIG: 'global-config',
  PLANS: 'subscription-plans',
  PUBLIC_OFFERS: 'public_offers',
  ENGAGEMENT: 'product-engagement',
  RANKING_CONFIG: 'ranking-config',
} as const;

export function cityCatalogTag(cityId: string): string {
  return `city-catalog:${cityId.trim().toLowerCase()}`;
}

export function storeTag(storeId: string): string {
  return `store:${storeId.trim()}`;
}

export function rankingConfigTag(cityId: string): string {
  return `ranking-config:${cityId.trim().toLowerCase()}`;
}

/**
 * Invalidate one or more server cache tags using Next.js 16 stale-free profile ({ expire: 0 }).
 * Safe to invoke outside HTTP request contexts (e.g. CLI seed scripts).
 */
export function revalidateCacheTags(tags: readonly string[]): void {
  const unique = Array.from(new Set(tags.filter(Boolean)));
  invalidateMemoryCacheTags(unique);
  for (const tag of unique) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {
      // Ignore outside Next.js request/cache runtime (e.g., CLI scripts)
    }
  }
}

export interface CursorPageResult<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export function clampPageSize(rawLimit: unknown, fallback = 30, min = 1, max = 50): number {
  const n = Number(rawLimit);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/**
 * Cursor-paginated Firestore reader with strict upper bounds (20-50 per page by default).
 * Uses document snapshots for startAfter so cursors remain stable under concurrent writes.
 */
export async function queryCollectionCursorPage<T extends { id: string }>(params: {
  collectionName: string;
  baseQuery?: Query<DocumentData>;
  pageSize?: number;
  cursor?: string | null;
  useDocumentIdOrder?: boolean;
}): Promise<CursorPageResult<T>> {
  const pageSize = clampPageSize(params.pageSize, 30, 1, 50);
  const colRef: CollectionReference<DocumentData> = adminDb.collection(params.collectionName);
  let q: Query<DocumentData> = params.baseQuery || colRef;
  if (params.useDocumentIdOrder) {
    q = q.orderBy(FieldPath.documentId());
  }

  if (params.cursor && !params.cursor.includes('/')) {
    const cursorSnap = await colRef.doc(params.cursor).get();
    if (cursorSnap.exists) {
      q = q.startAfter(cursorSnap);
    }
  }

  const snap = await q.limit(pageSize + 1).get();
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  const items = pageDocs.map((d) => ({ ...d.data(), id: d.id }) as T);
  const nextCursor = hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;

  return { items, nextCursor, hasMore };
}

/**
 * Collects bounded documents via sequential cursor pages (pageSize <= 50), avoiding
 * any single unbounded .get() or LIMIT 1000 query. Intended for cached read-through builders.
 */
export async function collectCursorBatches(
  baseQuery: Query<DocumentData>,
  options: { batchSize?: number; maxDocs?: number } = {}
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const batchSize = clampPageSize(options.batchSize, 50, 10, 50);
  const maxDocs = Math.max(batchSize, Math.min(2000, options.maxDocs ?? 500));
  const collected: QueryDocumentSnapshot<DocumentData>[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

  while (collected.length < maxDocs) {
    const remaining = maxDocs - collected.length;
    const take = Math.min(batchSize, remaining);
    let q = baseQuery.limit(take);
    if (lastDoc) {
      q = q.startAfter(lastDoc);
    }
    const snap = await q.get();
    if (snap.empty) break;
    collected.push(...snap.docs);
    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < take) break;
  }

  return collected;
}

/**
 * Cached categories list (TTL: 30 minutes in-memory + 1 hour Next.js cache, invalidated on category/seed/trash writes).
 */
const getCachedCategoriesRaw = unstable_cache(
  async (includeDeleted = false): Promise<Array<CategoryConfig & { isDeleted?: boolean }>> => {
    const docs = await collectCursorBatches(adminDb.collection('categories'), {
      batchSize: 50,
      maxDocs: 200,
    });
    return docs
      .map((d) => {
        const raw = d.data() as Omit<CategoryConfig, 'id'> & { isDeleted?: boolean };
        return {
          id: d.id,
          ...raw,
          imageUrl: resolveServerCategoryImage(d.id, raw.imageUrl),
        };
      })
      .filter((c) => includeDeleted || c.isDeleted !== true)
      .sort((a, b) => Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99));
  },
  ['hylo-cached-categories-v1'],
  { tags: [CACHE_TAGS.CATEGORIES], revalidate: 3600 }
);

export function getCachedCategories(
  includeDeleted = false
): Promise<Array<CategoryConfig & { isDeleted?: boolean }>> {
  return withMemoryTtlCache(
    `categories:${includeDeleted ? 'all' : 'active'}`,
    { ttlMs: 30 * 60_000, tags: [CACHE_TAGS.CATEGORIES] },
    () => getCachedCategoriesRaw(includeDeleted)
  );
}

/**
 * Cached cities list (TTL: 30 minutes in-memory + 1 hour Next.js cache, invalidated on city/settings/seed writes).
 */
const getCachedCitiesRaw = unstable_cache(
  async (): Promise<Array<{ id: string } & Record<string, unknown>>> => {
    const snap = await adminDb.collection('cities').limit(50).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  },
  ['hylo-cached-cities-v1'],
  { tags: [CACHE_TAGS.CITIES], revalidate: 3600 }
);

export function getCachedCities(): Promise<Array<{ id: string } & Record<string, unknown>>> {
  return withMemoryTtlCache(
    'cities:all',
    { ttlMs: 30 * 60_000, tags: [CACHE_TAGS.CITIES] },
    () => getCachedCitiesRaw()
  );
}

/**
 * Cached category counts (uses pre-aggregated city_catalog_summaries/global_category_counts
 * first with bounded read-through fallback so cold starts avoid scanning thousands of items).
 */
export const getCachedCategoryCounts = unstable_cache(
  async (): Promise<Record<string, { masterCount: number; storeItemCount: number }>> => {
    const summarySnap = await adminDb
      .collection('city_catalog_summaries')
      .doc('global_category_counts')
      .get()
      .catch(() => null);
    if (summarySnap?.exists && summarySnap.get('dirty') !== true) {
      const cachedCounts = summarySnap.get('counts');
      if (cachedCounts && typeof cachedCounts === 'object') {
        return cachedCounts as Record<string, { masterCount: number; storeItemCount: number }>;
      }
    }

    const [masterDocs, storeItemDocs] = await Promise.all([
      collectCursorBatches(
        adminDb.collection('master_items').select('categoryId', 'isDeleted'),
        { batchSize: 50, maxDocs: 800 }
      ),
      collectCursorBatches(
        adminDb.collection('store_items').select('categoryId', 'isDeleted'),
        { batchSize: 50, maxDocs: 1000 }
      ),
    ]);

    const counts: Record<string, { masterCount: number; storeItemCount: number }> = {};
    for (const d of masterDocs) {
      if (d.get('isDeleted') === true) continue;
      const cid = String(d.get('categoryId') || '');
      if (!counts[cid]) counts[cid] = { masterCount: 0, storeItemCount: 0 };
      counts[cid].masterCount++;
    }
    for (const d of storeItemDocs) {
      if (d.get('isDeleted') === true) continue;
      const cid = String(d.get('categoryId') || '');
      if (!counts[cid]) counts[cid] = { masterCount: 0, storeItemCount: 0 };
      counts[cid].storeItemCount++;
    }

    await adminDb
      .collection('city_catalog_summaries')
      .doc('global_category_counts')
      .set({ counts, dirty: false, updatedAt: new Date().toISOString() }, { merge: true })
      .catch(() => undefined);

    return counts;
  },
  ['hylo-cached-category-counts-v2'],
  {
    tags: [CACHE_TAGS.CATEGORIES, CACHE_TAGS.MASTER_ITEMS, CACHE_TAGS.STORE_ITEMS],
    revalidate: 1800,
  }
);

/**
 * Cached total master item count via Firestore count() aggregation (1 read per 30 minutes).
 */
export const getCachedMasterItemCount = unstable_cache(
  async (): Promise<number> => {
    const agg = await adminDb
      .collection('master_items')
      .where('isActive', '==', true)
      .count()
      .get();
    return Number(agg.data().count || 0);
  },
  ['hylo-cached-master-count-v1'],
  { tags: [CACHE_TAGS.MASTER_ITEMS], revalidate: 1800 }
);

export interface CachedMasterItemSummary {
  id: string;
  systemSku?: string;
  brand?: string;
  subcategory?: string;
  description?: string;
  barcode?: string;
  attributes?: Record<string, unknown>;
  name: { en: string; kn: string };
  unit?: string;
  packSize?: string;
  variantGroupId?: string;
  variantLabel?: { en?: string; kn?: string };
  categoryId: string;
  imageUrl: string;
  images?: string[];
  searchTokens?: string[];
  suggestedMrp?: number;
  suggestedSellingPrice?: number;
  mrp?: number;
  price?: number;
  isActive: boolean;
  isDeleted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Cached master catalog summaries collected in bounded 50-doc cursor batches (TTL: 5 minutes).
 * Used by Vendor inventory catalog browsing, SKU match suggestions, and Admin moderation.
 */
export const getCachedMasterCatalogList = unstable_cache(
  async (): Promise<CachedMasterItemSummary[]> => {
    const docs = await collectCursorBatches(
      adminDb.collection('master_items').orderBy(FieldPath.documentId()),
      { batchSize: 50, maxDocs: 1500 }
    );
    return docs.map((d) => {
      const m = d.data();
      return {
        id: d.id,
        systemSku: typeof m.systemSku === 'string' ? m.systemSku : undefined,
        brand: typeof m.brand === 'string' ? m.brand : undefined,
        subcategory: typeof m.subcategory === 'string' ? m.subcategory : undefined,
        description: typeof m.description === 'string' ? m.description : undefined,
        barcode: typeof m.barcode === 'string' ? m.barcode : undefined,
        attributes:
          typeof m.attributes === 'object' && m.attributes
            ? (m.attributes as Record<string, unknown>)
            : undefined,
        name: (m.name as { en: string; kn: string }) || {
          en: String(m.nameEn || d.id),
          kn: String(m.nameKn || ''),
        },
        unit: typeof m.unit === 'string' ? m.unit : undefined,
        packSize: typeof m.packSize === 'string' ? m.packSize : undefined,
        variantGroupId: typeof m.variantGroupId === 'string' ? m.variantGroupId : undefined,
        variantLabel:
          typeof m.variantLabel === 'object' && m.variantLabel
            ? (m.variantLabel as { en?: string; kn?: string })
            : undefined,
        categoryId: String(m.categoryId || ''),
        imageUrl: resolveServerProductImage(
          d.id,
          typeof m.imageUrl === 'string' ? m.imageUrl : '',
          'thumbnail'
        ),
        images: Array.isArray(m.images)
          ? m.images.filter((u): u is string => typeof u === 'string')
          : undefined,
        searchTokens: Array.isArray(m.searchTokens)
          ? m.searchTokens.filter((t): t is string => typeof t === 'string')
          : undefined,
        suggestedMrp: typeof m.suggestedMrp === 'number' ? m.suggestedMrp : undefined,
        suggestedSellingPrice:
          typeof m.suggestedSellingPrice === 'number' ? m.suggestedSellingPrice : undefined,
        mrp: typeof m.mrp === 'number' ? m.mrp : undefined,
        price: typeof m.price === 'number' ? m.price : undefined,
        isActive: m.isActive !== false,
        isDeleted: m.isDeleted === true,
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : undefined,
        updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : undefined,
      };
    });
  },
  ['hylo-cached-master-catalog-list-v1'],
  { tags: [CACHE_TAGS.MASTER_ITEMS], revalidate: 1800 }
);

/**
 * Cached public approved stores summary per city (TTL: 5 minutes in-memory + 15 min Next.js cache, excludes private owner/bank fields).
 */
const getCachedPublicStoresByCityRaw = unstable_cache(
  async (cityId: string): Promise<PublicStoreSummary[]> => {
    const cleanCity = cityId.trim().toLowerCase();
    const docs = await collectCursorBatches(
      adminDb
        .collection('stores')
        .where('cityId', '==', cleanCity)
        .where('isApproved', '==', true),
      { batchSize: 50, maxDocs: 200 }
    );

    const stores: PublicStoreSummary[] = [];
    for (const d of docs) {
      const data = d.data();
      if (data.isDeleted === true || data.isPausedForDues || data.isActive === false) continue;
      const availability = evaluateStoreAvailability({
        isOpen: Boolean(data.isOpen),
        closedNote: data.closedNote ?? '',
        isPausedForDues: Boolean(data.isPausedForDues),
        isApproved: data.isApproved !== false,
        schedule: data.schedule ?? null,
        manualOverride: data.manualOverride ?? null,
      });
      stores.push({
        id: d.id,
        name: data.name ?? { en: 'Local Store', kn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' },
        phone: data.phone ?? '',
        cityId: data.cityId ?? cleanCity,
        pincodes: data.pincodes ?? [],
        isOpen: availability.isOpen,
        closedNote: data.closedNote ?? '',
        schedule: data.schedule ?? null,
        manualOverride: data.manualOverride ?? null,
        isApproved: true,
        isActive: data.isActive !== false,
        isPausedForDues: Boolean(data.isPausedForDues),
        isDeleted: Boolean(data.isDeleted),
        hasOwnDelivery: Boolean(data.hasOwnDelivery),
        deliveryFee: Number(data.deliveryFee ?? 0),
        freeDeliveryMinCart: Number(data.freeDeliveryMinCart ?? 0),
        minOrderValue: Number(data.minOrderValue ?? 0),
        selfPickupEnabled: data.selfPickupEnabled !== false,
        pickupPrepMinutes: Number(data.pickupPrepMinutes ?? 15),
        systemDeliveryEnabled: Boolean(data.systemDeliveryEnabled),
        searchBoostWeight: Number(data.searchBoostWeight ?? 1),
        ...(data.acceptanceStats && typeof data.acceptanceStats === 'object'
          ? { acceptanceStats: data.acceptanceStats as PublicStoreSummary['acceptanceStats'] }
          : {}),
        ...(typeof data.storeAcceptanceRate === 'number' && Number.isFinite(data.storeAcceptanceRate)
          ? { storeAcceptanceRate: data.storeAcceptanceRate }
          : {}),
        ...(() => {
          const orderRatingCount = Math.max(
            0,
            Math.floor(Number(data.orderRatingCount ?? data.ratingCount ?? 0) || 0)
          );
          const rawAvg = Number(data.averageRating);
          const rawSum = Number(data.ratingSum);
          const ratingSum =
            Number.isFinite(rawSum) && rawSum >= 0
              ? rawSum
              : orderRatingCount > 0 && Number.isFinite(rawAvg) && rawAvg > 0
                ? Math.round(rawAvg * orderRatingCount * 10) / 10
                : 0;
          const averageRating =
            orderRatingCount > 0
              ? Number.isFinite(rawAvg) && rawAvg > 0
                ? Math.round(rawAvg * 10) / 10
                : Math.round((ratingSum / orderRatingCount) * 10) / 10
              : null;
          return {
            averageRating,
            ratingSum,
            ratingCount: orderRatingCount,
            orderRatingCount,
            productReviewCount: 0,
            reviewCount: orderRatingCount,
          };
        })(),
        addressLine: data.place?.addressLine ?? '',
        landmark: data.place?.landmark ?? '',
        openingHours: data.place?.openingHours ?? '',
        ...(extractValidCoords(data.place?.location)
          ? { location: extractValidCoords(data.place?.location)! }
          : {}),
        itemCount: 0,
        maxDiscountPercent: 0,
        topCategoryIds: [],
        storeCategory: typeof data.storeCategory === 'string' ? data.storeCategory : undefined,
        logoUrl:
          typeof data.logoUrl === 'string' && data.logoUrl
            ? data.logoUrl
            : typeof data.theme?.logoUrl === 'string' && data.theme?.status === 'APPROVED'
              ? data.theme.logoUrl
              : undefined,
        bannerUrl:
          typeof data.bannerUrl === 'string' && data.bannerUrl
            ? data.bannerUrl
            : typeof data.theme?.coverBannerUrl === 'string' &&
                data.theme.coverBannerUrl &&
                data.theme?.status === 'APPROVED'
              ? data.theme.coverBannerUrl
              : undefined,
        ...(sanitizeTrustedCloudinaryUrl(data.upiQrImageUrl, getConfiguredCloudinaryCloudName())
          ? {
              upiQrImageUrl: sanitizeTrustedCloudinaryUrl(
                data.upiQrImageUrl,
                getConfiguredCloudinaryCloudName()
              )!,
            }
          : {}),
        accentHex:
          typeof data.theme?.accentHex === 'string' && data.theme?.status === 'APPROVED'
            ? data.theme.accentHex
            : typeof data.accentHex === 'string'
              ? data.accentHex
              : undefined,
        activeBannerBadge:
          typeof data.primaryOfferPill === 'string' && data.primaryOfferPill.trim()
            ? data.primaryOfferPill.trim()
            : undefined,
        displayTemplate: tryNormalizeDisplayTemplate(data.displayTemplate),
        adminTemplateOverride: tryNormalizeDisplayTemplate(data.adminTemplateOverride),
        templateAccent: tryNormalizeTemplateAccent(data.templateAccent),
        theme:
          data.theme && data.theme.status === 'APPROVED'
            ? {
                accentHex:
                  typeof data.theme.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(data.theme.accentHex.trim())
                    ? data.theme.accentHex.trim()
                    : '#1E3A8A',
                tagline: typeof data.theme.tagline === 'string' ? data.theme.tagline : undefined,
                highlightBadges: Array.isArray(data.theme.highlightBadges)
                  ? data.theme.highlightBadges.filter((b: unknown): b is string => typeof b === 'string').slice(0, 3)
                  : [],
                presetId: typeof data.theme.presetId === 'string' ? data.theme.presetId : 'hylo_navy',
                status: data.theme.status,
              }
            : null,
      });
    }
    return stores;
  },
  ['hylo-cached-public-stores-by-city-v1'],
  { tags: [CACHE_TAGS.STORES], revalidate: 900 }
);

export function getCachedPublicStoresByCity(cityId: string): Promise<PublicStoreSummary[]> {
  const cleanCity = cityId.trim().toLowerCase();
  return withMemoryTtlCache(
    `public-stores:${cleanCity}`,
    { ttlMs: 5 * 60_000, tags: [CACHE_TAGS.STORES, cityCatalogTag(cleanCity)] },
    () => getCachedPublicStoresByCityRaw(cleanCity)
  );
}

/**
 * Cached admin stores summary + per-store item counts (TTL: 2 minutes).
 */
export const getCachedAdminStoresSummary = unstable_cache(
  async () => {
    const [storeDocs, settings] = await Promise.all([
      collectCursorBatches(adminDb.collection('stores').orderBy(FieldPath.documentId()), {
        batchSize: 50,
        maxDocs: 250,
      }),
      getPlatformSettings(),
    ]);

    const hasInlineStats = (stats: unknown): stats is {
      total: number;
      pending: number;
      approved: number;
      rejected: number;
      customSkus: number;
    } => Boolean(stats && typeof stats === 'object' && typeof (stats as { total?: unknown }).total === 'number');

    const storesMissingStats = storeDocs.filter((d) => !hasInlineStats(d.get('productStats')));
    const itemStats = new Map<
      string,
      { total: number; pending: number; approved: number; rejected: number; customSkus: number }
    >();

    // Only scan store_items in bounded batches for legacy stores lacking productStats
    if (storesMissingStats.length > 0) {
      const itemDocs = await collectCursorBatches(
        adminDb.collection('store_items').select('storeId', 'status', 'isSellerCreated', 'isDeleted'),
        { batchSize: 50, maxDocs: 800 }
      );
      for (const d of itemDocs) {
        if (d.get('isDeleted') === true) continue;
        const sid = String(d.get('storeId') || '');
        if (!sid) continue;
        const st = itemStats.get(sid) || {
          total: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          customSkus: 0,
        };
        st.total++;
        const status = String(d.get('status') || 'APPROVED');
        if (status === 'PENDING_APPROVAL') st.pending++;
        else if (status === 'REJECTED' || status === 'CHANGES_REQUESTED') st.rejected++;
        else if (status === 'APPROVED') st.approved++;
        if (d.get('isSellerCreated')) st.customSkus++;
        itemStats.set(sid, st);
      }
    }

    const ownerUids = Array.from(
      new Set(
        storeDocs
          .map((d) => String(d.get('ownerUid') || d.id))
          .filter((id) => Boolean(id) && !id.includes('/'))
      )
    );
    const userMap = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < ownerUids.length; i += 50) {
      const refs = ownerUids.slice(i, i + 50).map((uid) => adminDb.collection('users').doc(uid));
      if (refs.length === 0) continue;
      const snaps = await adminDb.getAll(...refs);
      for (const s of snaps) {
        if (s.exists) userMap.set(s.id, s.data() || {});
      }
    }

    const stores = storeDocs.map((d) => {
      const data = d.data();
      const owner = userMap.get(String(data.ownerUid || d.id));
      const approvalStatus = deriveStoreApprovalStatus(data);
      const stats = hasInlineStats(data.productStats)
        ? data.productStats
        : itemStats.get(d.id) || {
            total: 0,
            pending: 0,
            approved: 0,
            rejected: 0,
            customSkus: 0,
          };
      return {
        id: d.id,
        ...data,
        approvalStatus,
        ownerName: String(owner?.displayName || owner?.name || data.ownerName || ''),
        ownerEmail: String(data.ownerEmail || owner?.email || ''),
        productStats: stats,
      };
    });

    return {
      stores,
      minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
    };
  },
  ['hylo-cached-admin-stores-summary-v2'],
  { tags: [CACHE_TAGS.STORES, CACHE_TAGS.STORE_ITEMS], revalidate: 600 }
);

/**
 * Cached guest category popularity & co-purchase graph per city (TTL: 10 minutes in-memory + 15 min Next.js cache).
 * Decoupled from CITY_CATALOG invalidations so order churn never triggers repeat scans.
 */
const getCachedGuestRecommendationsRaw = unstable_cache(
  async (cityId: string): Promise<{
    categoryIds: string[];
    frequentlyBoughtMap: Record<string, string[]>;
  }> => {
    const cleanCity = cityId.trim().toLowerCase();
    const cityOrdersSnap = await adminDb
      .collection('orders')
      .where('cityId', '==', cleanCity)
      .select('status', 'items')
      .limit(30)
      .get();

    const cityCategoryCounts = new Map<string, number>();
    const coPurchaseCounts = new Map<string, Map<string, number>>();

    for (const order of cityOrdersSnap.docs) {
      const status = String(order.get('status') || '');
      if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(status)) continue;
      const items = order.get('items');
      if (!Array.isArray(items)) continue;
      const itemIds: string[] = [];
      for (const item of items) {
        const categoryId = typeof item?.categoryId === 'string' ? item.categoryId.trim() : '';
        if (categoryId) {
          cityCategoryCounts.set(categoryId, (cityCategoryCounts.get(categoryId) || 0) + 1);
        }
        const sid = typeof item?.storeItemId === 'string' ? item.storeItemId.trim() : '';
        if (sid) itemIds.push(sid);
      }
      if (itemIds.length > 1) {
        for (const a of itemIds) {
          const mapA = coPurchaseCounts.get(a) || new Map<string, number>();
          for (const b of itemIds) {
            if (a === b) continue;
            mapA.set(b, (mapA.get(b) || 0) + 1);
          }
          coPurchaseCounts.set(a, mapA);
        }
      }
    }

    const categoryIds = [...cityCategoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id]) => id);

    const frequentlyBoughtMap: Record<string, string[]> = {};
    for (const [sid, map] of coPurchaseCounts.entries()) {
      frequentlyBoughtMap[sid] = [...map.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([id]) => id);
    }

    return { categoryIds, frequentlyBoughtMap };
  },
  ['hylo-cached-guest-recommendations-v2'],
  { tags: [CACHE_TAGS.RECOMMENDATIONS], revalidate: 900 }
);

export function getCachedGuestRecommendations(cityId: string): Promise<{
  categoryIds: string[];
  frequentlyBoughtMap: Record<string, string[]>;
}> {
  const cleanCity = cityId.trim().toLowerCase();
  return withMemoryTtlCache(
    `guest-recs:${cleanCity}`,
    { ttlMs: 10 * 60_000, tags: [CACHE_TAGS.RECOMMENDATIONS] },
    () => getCachedGuestRecommendationsRaw(cleanCity)
  );
}

/**
 * Cached enriched public stores & approved catalog items for directory pages (/categories, /stores).
 * Reuses getCachedCityCatalog so store_items, stores, and categories are never scanned twice.
 */
export async function getCachedDirectoryByCity(cityId: string): Promise<{
  stores: PublicStoreSummary[];
  categories: Array<CategoryConfig & { itemCount: number }>;
  items: CatalogSearchItem[];
}> {
  const cleanCity = cityId.trim().toLowerCase() || 'shiggaon';
  const { getCachedCityCatalog } = await import('@/lib/cache/city-catalog.server');
  const bundle = await getCachedCityCatalog(cleanCity);

  const catCounts = new Map<string, number>();
  for (const item of bundle.items) {
    catCounts.set(item.categoryId, (catCounts.get(item.categoryId) || 0) + 1);
  }

  return {
    stores: bundle.stores,
    categories: bundle.categories.map((c) => ({
      ...c,
      itemCount: catCounts.get(c.id) || 0,
    })),
    items: bundle.items,
  };
}
