import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { collectCursorBatches } from '@/lib/cache/firestore-cache.server';
import type { SellerOfferBanner, StoreBundle } from '@/types/phase4';

export const CACHE_TAGS_P4 = {
  SELLER_BANNERS: 'seller-banners',
  STORE_BUNDLES: 'store-bundles',
  STORE_THEMES: 'store-themes',
} as const;

export function storeBannersTag(storeId: string): string {
  return `seller-banners:${storeId.trim()}`;
}

export function storeBundlesTag(storeId: string): string {
  return `store-bundles:${storeId.trim()}`;
}

export function isBannerCurrentlyActive(banner: SellerOfferBanner, nowMs = Date.now()): boolean {
  if (banner.isDeleted) return false;
  if (banner.isPaused) return false;
  if (banner.status !== 'APPROVED') return false;
  if (banner.startAt) {
    const startMs = Date.parse(banner.startAt);
    if (Number.isFinite(startMs) && startMs > nowMs) return false;
  }
  if (banner.endAt) {
    const endMs = Date.parse(banner.endAt);
    if (Number.isFinite(endMs) && endMs < nowMs) return false;
  }
  return true;
}

export function deriveBannerEffectiveStatus(banner: SellerOfferBanner, nowMs = Date.now()): string {
  if (banner.isDeleted || banner.status === 'ARCHIVED') return 'ARCHIVED';
  if (banner.isPaused && banner.status === 'APPROVED') return 'PAUSED';
  if (banner.status !== 'APPROVED') return banner.status;

  if (banner.endAt) {
    const endMs = Date.parse(banner.endAt);
    if (Number.isFinite(endMs) && endMs < nowMs) return 'EXPIRED';
  }
  if (banner.startAt) {
    const startMs = Date.parse(banner.startAt);
    if (Number.isFinite(startMs) && startMs > nowMs) return 'SCHEDULED';
  }
  return 'LIVE';
}

export async function getCachedApprovedBannersForStore(storeId: string): Promise<SellerOfferBanner[]> {
  const cleanStoreId = storeId.trim();
  if (!cleanStoreId) return [];

  const runner = unstable_cache(
    async (): Promise<SellerOfferBanner[]> => {
      const snap = await adminDb
        .collection('seller_banners')
        .where('storeId', '==', cleanStoreId)
        .where('status', '==', 'APPROVED')
        .limit(25)
        .get();

      return snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as SellerOfferBanner)
        .filter((b) => !b.isDeleted && !b.isPaused)
        .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || b.updatedAt.localeCompare(a.updatedAt));
    },
    ['p4-store-banners', cleanStoreId],
    {
      revalidate: 300,
      tags: [CACHE_TAGS_P4.SELLER_BANNERS, storeBannersTag(cleanStoreId)],
    }
  );

  return runner();
}

export async function getCachedApprovedCityBanners(cityId: string): Promise<SellerOfferBanner[]> {
  const cleanCityId = (cityId || 'shiggaon').trim().toLowerCase();

  const runner = unstable_cache(
    async (): Promise<SellerOfferBanner[]> => {
      const docs = await collectCursorBatches(
        adminDb
          .collection('seller_banners')
          .where('cityId', '==', cleanCityId)
          .where('status', '==', 'APPROVED'),
        { batchSize: 40, maxDocs: 80 }
      );

      return docs
        .map((d) => ({ id: d.id, ...d.data() }) as SellerOfferBanner)
        .filter((b) => !b.isDeleted && !b.isPaused)
        .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || b.updatedAt.localeCompare(a.updatedAt));
    },
    ['p4-city-banners', cleanCityId],
    {
      revalidate: 300,
      tags: [CACHE_TAGS_P4.SELLER_BANNERS],
    }
  );

  return runner();
}

export async function getCachedApprovedStoreBundles(
  cityId: string,
  storeId?: string
): Promise<StoreBundle[]> {
  const cleanCityId = (cityId || 'shiggaon').trim().toLowerCase();
  const cleanStoreId = storeId?.trim() || '';

  const runner = unstable_cache(
    async (): Promise<StoreBundle[]> => {
      const baseQuery = cleanStoreId
        ? adminDb
            .collection('store_bundles')
            .where('storeId', '==', cleanStoreId)
            .where('status', '==', 'APPROVED')
        : adminDb
            .collection('store_bundles')
            .where('cityId', '==', cleanCityId)
            .where('status', '==', 'APPROVED');

      const docs = await collectCursorBatches(baseQuery, { batchSize: 50, maxDocs: 150 });
      return docs
        .map((d) => ({ id: d.id, ...d.data() }) as StoreBundle)
        .filter((b) => !b.isDeleted && b.isAvailable !== false)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    ['p4-store-bundles', cleanCityId, cleanStoreId || 'all'],
    {
      revalidate: 300,
      tags: [
        CACHE_TAGS_P4.STORE_BUNDLES,
        ...(cleanStoreId ? [storeBundlesTag(cleanStoreId)] : []),
      ],
    }
  );

  return runner();
}
