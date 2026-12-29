import { unstable_cache } from 'next/cache';
import { withMemoryTtlCache } from '@/lib/cache/ttl-memory-cache.server';
import {
  CACHE_TAGS,
  queryCollectionCursorPage,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import {
  CACHE_TAGS_P4,
  getCachedApprovedBannersForStore,
  isBannerCurrentlyActive,
  storeBannersTag,
  storeBundlesTag,
} from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { getConfiguredCloudinaryCloudName, sanitizeTrustedCloudinaryUrl } from '@/lib/payments/upi';
import { tryNormalizeDisplayTemplate, tryNormalizeTemplateAccent } from '@/lib/store/display-templates';
import { DEFAULT_STORE_THEME, getReadableForegroundHex, isValidHexColor } from '@/lib/store/theme-guardrails';
import type { StoreProfile } from '@/types/catalog';
import type { StoreItem } from '@/types/inventory';
import type { SellerOfferBanner, StoreBundle } from '@/types/phase4';

export function normalizeStoreTheme(raw: unknown): StoreProfile['theme'] {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const rawHex = typeof r.accentHex === 'string' ? r.accentHex.trim() : '';
  const accentHex = isValidHexColor(rawHex) ? rawHex : DEFAULT_STORE_THEME.accentHex;
  const rawSoft = typeof r.softSurfaceHex === 'string' ? r.softSurfaceHex.trim() : '';
  const rawFg = typeof r.accentForegroundHex === 'string' ? r.accentForegroundHex.trim() : '';
  return {
    ...DEFAULT_STORE_THEME,
    presetId: typeof r.presetId === 'string' && r.presetId ? r.presetId : DEFAULT_STORE_THEME.presetId,
    accentHex,
    accentForegroundHex: isValidHexColor(rawFg) ? rawFg : getReadableForegroundHex(accentHex),
    softSurfaceHex: isValidHexColor(rawSoft) ? rawSoft : DEFAULT_STORE_THEME.softSurfaceHex,
    layoutTemplate:
      r.layoutTemplate === 'compact_list' ||
      r.layoutTemplate === 'featured_hero' ||
      r.layoutTemplate === 'classic_grid'
        ? r.layoutTemplate
        : DEFAULT_STORE_THEME.layoutTemplate,
    fontPreset:
      r.fontPreset === 'editorial_serif' ||
      r.fontPreset === 'rounded_friendly' ||
      r.fontPreset === 'hylo_sans'
        ? r.fontPreset
        : DEFAULT_STORE_THEME.fontPreset,
    tagline: typeof r.tagline === 'string' ? r.tagline : '',
    story: typeof r.story === 'string' ? r.story : '',
    highlightBadges: Array.isArray(r.highlightBadges)
      ? r.highlightBadges.filter((b): b is string => typeof b === 'string' && b.trim().length > 0).slice(0, 3)
      : [],
    logoUrl: typeof r.logoUrl === 'string' ? r.logoUrl : '',
    coverBannerUrl: typeof r.coverBannerUrl === 'string' ? r.coverBannerUrl : '',
    status:
      r.status === 'DRAFT' ||
      r.status === 'PENDING_REVIEW' ||
      r.status === 'CHANGES_REQUESTED' ||
      r.status === 'REJECTED' ||
      r.status === 'APPROVED'
        ? r.status
        : 'APPROVED',
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
    ...(typeof r.rejectionNote === 'string' ? { rejectionNote: r.rejectionNote } : {}),
  };
}

export function toPublicStoreProfile(
  id: string,
  d: Record<string, unknown>,
  includePending = false
): StoreProfile {
  return {
    id,
    ownerUid: String(d.ownerUid || id),
    ownerEmail: '',
    name: (d.name as { en: string; kn: string }) || { en: 'Local Store', kn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' },
    phone: String(d.phone || ''),
    upiId: String(d.upiId || ''),
    ...(sanitizeTrustedCloudinaryUrl(d.upiQrImageUrl, getConfiguredCloudinaryCloudName())
      ? {
          upiQrImageUrl: sanitizeTrustedCloudinaryUrl(
            d.upiQrImageUrl,
            getConfiguredCloudinaryCloudName()
          )!,
        }
      : {}),
    cityId: String(d.cityId || 'shiggaon'),
    pincodes: Array.isArray(d.pincodes) ? d.pincodes.filter((p): p is string => typeof p === 'string') : [],
    storeCategory: typeof d.storeCategory === 'string' ? d.storeCategory : undefined,
    logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : undefined,
    bannerUrl: typeof d.bannerUrl === 'string' ? d.bannerUrl : undefined,
    displayTemplate: tryNormalizeDisplayTemplate(d.displayTemplate),
    adminTemplateOverride: tryNormalizeDisplayTemplate(d.adminTemplateOverride),
    templateAccent: tryNormalizeTemplateAccent(d.templateAccent),
    theme: normalizeStoreTheme(d.theme),
    isOpen: Boolean(d.isOpen),
    closedNote: typeof d.closedNote === 'string' ? d.closedNote : '',
    schedule: (d.schedule as StoreProfile['schedule']) ?? null,
    manualOverride: (d.manualOverride as StoreProfile['manualOverride']) ?? null,
    hasOwnDelivery: Boolean(d.hasOwnDelivery),
    deliveryFee: Number(d.deliveryFee ?? 0),
    freeDeliveryMinCart: Number(d.freeDeliveryMinCart ?? 0),
    minOrderValue: Number(d.minOrderValue ?? 0),
    selfPickupEnabled: d.selfPickupEnabled !== false,
    allowCashOnPickup: d.allowCashOnPickup === true,
    pickupPrepMinutes: Number(d.pickupPrepMinutes ?? 15),
    systemDeliveryEnabled: Boolean(d.systemDeliveryEnabled),
    searchBoostWeight: Number(d.searchBoostWeight ?? 1),
    ...(() => {
      const orderRatingCount = Math.max(
        0,
        Math.floor(Number(d.orderRatingCount ?? d.ratingCount ?? 0) || 0)
      );
      const rawAvg = Number(d.averageRating);
      const rawSum = Number(d.ratingSum);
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
        reviewCount: orderRatingCount,
      };
    })(),
    isApproved: Boolean(d.isApproved),
    isPausedForDues: Boolean(d.isPausedForDues),
    duesBalance: includePending ? Number(d.duesBalance ?? d.duesAmount ?? 0) : 0,
    storeVersion: typeof d.storeVersion === 'number' ? d.storeVersion : undefined,
    ...(includePending
      ? {
          hasPendingChanges: d.hasPendingChanges === true,
          pendingChanges:
            d.pendingChanges && typeof d.pendingChanges === 'object'
              ? (d.pendingChanges as Record<string, unknown>)
              : null,
          pendingChangesMeta:
            d.pendingChangesMeta && typeof d.pendingChangesMeta === 'object'
              ? (d.pendingChangesMeta as StoreProfile['pendingChangesMeta'])
              : null,
        }
      : {}),
    place: (d.place as StoreProfile['place']) || {
      addressLine: '',
      googlePlaceId: null,
      googleMapsUrl: null,
      location: null,
      openingHours: '',
    },
    createdAt: String(d.createdAt || ''),
    updatedAt: String(d.updatedAt || ''),
  };
}

export function getCachedStoreProfile(storeId: string): Promise<StoreProfile | null> {
  const tags = [CACHE_TAGS.STORES, storeTag(storeId)];
  return withMemoryTtlCache(
    `store-profile:${storeId}`,
    { ttlMs: 5 * 60_000, tags },
    () => {
      const runner = unstable_cache(
        async (): Promise<StoreProfile | null> => {
          const snap = await adminDb.collection('stores').doc(storeId).get();
          if (!snap.exists) return null;
          return toPublicStoreProfile(snap.id, snap.data() || {});
        },
        ['hylo-store-profile-v1', storeId],
        { tags, revalidate: 600 }
      );
      return runner();
    }
  );
}

export function getCachedStoreItemsPage(
  storeId: string,
  cursor: string | null,
  pageSize: number
): Promise<{ items: StoreItem[]; nextCursor: string | null; hasMore: boolean }> {
  const tags = [CACHE_TAGS.STORE_ITEMS, storeTag(storeId)];
  const cursorKey = cursor || 'first';
  return withMemoryTtlCache(
    `store-items-page:${storeId}:${cursorKey}:${pageSize}`,
    { ttlMs: 2 * 60_000, tags },
    () => {
      const runner = unstable_cache(
        async () => {
          const page = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
            collectionName: 'store_items',
            baseQuery: adminDb.collection('store_items').where('storeId', '==', storeId),
            pageSize,
            cursor,
          });

          const items = page.items
            .filter((it) => it.isDeleted !== true && (!it.status || it.status === 'APPROVED'))
            .map((it) => it as unknown as StoreItem)
            .sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable));

          return {
            items,
            nextCursor: page.nextCursor,
            hasMore: page.hasMore,
          };
        },
        ['hylo-store-items-page-v1', storeId, cursorKey, String(pageSize)],
        { tags, revalidate: 300 }
      );
      return runner();
    }
  );
}

export function getCachedStoreItemById(storeId: string, itemId: string): Promise<StoreItem | null> {
  const tags = [CACHE_TAGS.STORE_ITEMS, storeTag(storeId)];
  return withMemoryTtlCache(
    `store-item-detail:${storeId}:${itemId}`,
    { ttlMs: 2 * 60_000, tags },
    () => {
      const runner = unstable_cache(
        async (): Promise<StoreItem | null> => {
          const snap = await adminDb.collection('store_items').doc(itemId).get();
          if (!snap.exists) return null;
          const data = snap.data() as StoreItem & { isDeleted?: boolean };
          if (data.storeId !== storeId || data.isDeleted === true) return null;
          return { ...data, id: snap.id };
        },
        ['hylo-store-item-detail-v1', storeId, itemId],
        { tags, revalidate: 300 }
      );
      return runner();
    }
  );
}

export function getCachedStoreBundlesList(storeId: string): Promise<StoreBundle[]> {
  const runner = unstable_cache(
    async (): Promise<StoreBundle[]> => {
      const snap = await adminDb
        .collection('store_bundles')
        .where('storeId', '==', storeId)
        .where('status', '==', 'APPROVED')
        .limit(20)
        .get();
      return snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as StoreBundle)
        .filter((b) => !b.isDeleted && b.isAvailable !== false);
    },
    ['hylo-store-bundles-list-v1', storeId],
    { tags: [CACHE_TAGS_P4.STORE_BUNDLES, storeBundlesTag(storeId), storeTag(storeId)], revalidate: 300 }
  );
  return runner();
}

export async function getInitialStorefrontPayload(storeId: string): Promise<{
  store: StoreProfile;
  items: StoreItem[];
  nextCursor: string | null;
  hasMore: boolean;
  bundles: StoreBundle[];
  banners: SellerOfferBanner[];
} | null> {
  const cleanStoreId = (storeId || '').trim();
  if (!cleanStoreId || cleanStoreId.includes('/')) return null;

  const store = await getCachedStoreProfile(cleanStoreId);
  if (!store || !store.isApproved || store.isPausedForDues) return null;

  const [itemsPage, rawBundles, rawBanners] = await Promise.all([
    getCachedStoreItemsPage(cleanStoreId, null, 24),
    getCachedStoreBundlesList(cleanStoreId),
    getCachedApprovedBannersForStore(cleanStoreId),
  ]);

  const itemMap = new Map(itemsPage.items.map((i) => [i.id, i]));
  const bundles = rawBundles.map((b) => {
    let minStock = Infinity;
    for (const c of b.constituents || []) {
      const docItem = itemMap.get(c.storeItemId);
      if (!docItem || docItem.isAvailable === false) {
        minStock = 0;
        break;
      }
      const s = typeof docItem.stockQty === 'number' ? Math.max(0, docItem.stockQty) : 50;
      minStock = Math.min(minStock, Math.floor(s / Math.max(1, c.qtyPerBundle || 1)));
    }
    return {
      ...b,
      availableStock: Number.isFinite(minStock) ? minStock : b.availableStock ?? 0,
    };
  });

  const nowMs = Date.now();
  const banners = rawBanners.filter((b) => isBannerCurrentlyActive(b, nowMs)).slice(0, 12);
  return {
    store,
    items: itemsPage.items,
    nextCursor: itemsPage.nextCursor,
    hasMore: itemsPage.hasMore,
    bundles,
    banners,
  };
}

export async function getInitialStoreProductPayload(
  storeId: string,
  itemId: string
): Promise<{
  store: StoreProfile;
  item: StoreItem;
  variants: StoreItem[];
  relatedItems: StoreItem[];
} | null> {
  const cleanStoreId = (storeId || '').trim();
  const cleanItemId = (itemId || '').trim();
  if (!cleanStoreId || cleanStoreId.includes('/') || !cleanItemId || cleanItemId.includes('/')) {
    return null;
  }

  const store = await getCachedStoreProfile(cleanStoreId);
  if (!store || !store.isApproved || store.isPausedForDues) return null;

  const [item, itemsPage] = await Promise.all([
    getCachedStoreItemById(cleanStoreId, cleanItemId),
    getCachedStoreItemsPage(cleanStoreId, null, 24),
  ]);
  if (!item) return null;

  const pool = itemsPage.items;
  const variants = item.variantGroupId
    ? pool.filter((c) => c.variantGroupId === item.variantGroupId)
    : [];
  const relatedItems = pool.filter((c) => c.id !== item.id && c.isAvailable);
  return { store, item, variants, relatedItems };
}
