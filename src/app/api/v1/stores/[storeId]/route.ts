import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { getIdentityRoles, getOptionalApiIdentity } from '@/lib/api/auth';
import {
  CACHE_TAGS,
  clampPageSize,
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
import { tryNormalizeDisplayTemplate, tryNormalizeTemplateAccent } from '@/lib/store/display-templates';
import { DEFAULT_STORE_THEME, getReadableForegroundHex, isValidHexColor } from '@/lib/store/theme-guardrails';
import type { StoreProfile } from '@/types/catalog';
import type { StoreItem } from '@/types/inventory';
import type { StoreBundle } from '@/types/phase4';

function normalizeStoreTheme(raw: unknown): StoreProfile['theme'] {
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

function toPublicStoreProfile(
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
    pickupPrepMinutes: Number(d.pickupPrepMinutes ?? 15),
    systemDeliveryEnabled: Boolean(d.systemDeliveryEnabled),
    searchBoostWeight: Number(d.searchBoostWeight ?? 1),
    isApproved: Boolean(d.isApproved),
    isPausedForDues: Boolean(d.isPausedForDues),
    duesBalance: Number(d.duesBalance ?? d.duesAmount ?? 0),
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

function getCachedStoreProfile(storeId: string): Promise<StoreProfile | null> {
  const runner = unstable_cache(
    async (): Promise<StoreProfile | null> => {
      const snap = await adminDb.collection('stores').doc(storeId).get();
      if (!snap.exists) return null;
      return toPublicStoreProfile(snap.id, snap.data() || {});
    },
    ['hylo-store-profile-v1', storeId],
    { tags: [CACHE_TAGS.STORES, storeTag(storeId)], revalidate: 600 }
  );
  return runner();
}

function getCachedStoreItemsPage(
  storeId: string,
  cursor: string | null,
  pageSize: number
): Promise<{ items: StoreItem[]; nextCursor: string | null; hasMore: boolean }> {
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
    ['hylo-store-items-page-v1', storeId, cursor || 'first', String(pageSize)],
    { tags: [CACHE_TAGS.STORE_ITEMS, storeTag(storeId)], revalidate: 300 }
  );
  return runner();
}

function getCachedStoreItemById(storeId: string, itemId: string): Promise<StoreItem | null> {
  const runner = unstable_cache(
    async (): Promise<StoreItem | null> => {
      const snap = await adminDb.collection('store_items').doc(itemId).get();
      if (!snap.exists) return null;
      const data = snap.data() as StoreItem & { isDeleted?: boolean };
      if (data.storeId !== storeId || data.isDeleted === true) return null;
      return { ...data, id: snap.id };
    },
    ['hylo-store-item-detail-v1', storeId, itemId],
    { tags: [CACHE_TAGS.STORE_ITEMS, storeTag(storeId)], revalidate: 300 }
  );
  return runner();
}

function getCachedStoreBundlesList(storeId: string): Promise<StoreBundle[]> {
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

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ storeId: string }> }
) {
  try {
    const { storeId } = await params;
    const cleanStoreId = (storeId || '').trim();
    if (!cleanStoreId || cleanStoreId.includes('/')) {
      return NextResponse.json({ error: 'Invalid storeId' }, { status: 400 });
    }

    const sp = req.nextUrl.searchParams;
    const metaOnly = sp.get('metaOnly') === '1';
    const previewRequested = sp.get('preview') === '1';
    const itemId = sp.get('itemId')?.trim() || '';
    const cursor = sp.get('cursor')?.trim() || null;
    const limit = clampPageSize(sp.get('limit'), 24, 10, 50);

    let store: StoreProfile | null = null;
    let previewAuthorized = false;

    if (previewRequested) {
      const identity = await getOptionalApiIdentity(req);
      if (identity) {
        const freshSnap = await adminDb.collection('stores').doc(cleanStoreId).get();
        if (freshSnap.exists) {
          const raw = freshSnap.data() || {};
          const roles = getIdentityRoles(identity);
          const isOwner = identity.uid === cleanStoreId || identity.uid === String(raw.ownerUid || '');
          const isAdminOrSubAdmin =
            roles.includes('admin') ||
            Boolean(identity.adminRole) ||
            (Array.isArray(identity.roles) &&
              (identity.roles.includes('admin') || identity.roles.includes('subadmin')));
          if (isOwner || isAdminOrSubAdmin) {
            previewAuthorized = true;
            store = toPublicStoreProfile(freshSnap.id, raw, true);
          }
        }
      }
    }

    if (!store) {
      store = await getCachedStoreProfile(cleanStoreId);
    }
    if (!store) {
      return NextResponse.json({ store: null, items: [], bundles: [], banners: [] }, { status: 404 });
    }
    if ((!store.isApproved || store.isPausedForDues) && !previewAuthorized) {
      return NextResponse.json(
        { store: null, items: [], bundles: [], banners: [], previewAuthorized: false },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const cacheHeader = previewAuthorized
      ? 'no-store'
      : 'public, max-age=0, s-maxage=60, stale-while-revalidate=120';

    if (metaOnly) {
      return NextResponse.json(
        { store, previewAuthorized },
        {
          headers: {
            'Cache-Control': cacheHeader,
          },
        }
      );
    }

    if (itemId && !itemId.includes('/')) {
      if (!store.isApproved || store.isPausedForDues) {
        return NextResponse.json({ store: null, item: null, variants: [], relatedItems: [] });
      }
      const [item, itemsPage] = await Promise.all([
        getCachedStoreItemById(cleanStoreId, itemId),
        getCachedStoreItemsPage(cleanStoreId, null, limit),
      ]);
      if (!item) {
        return NextResponse.json({ store: null, item: null, variants: [], relatedItems: [] });
      }
      const pool = itemsPage.items;
      const variants = item.variantGroupId
        ? pool.filter((c) => c.variantGroupId === item.variantGroupId)
        : [];
      const relatedItems = pool.filter((c) => c.id !== item.id && c.isAvailable);

      return NextResponse.json(
        { store, item, variants, relatedItems },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
          },
        }
      );
    }

    const [itemsPage, rawBundles, rawBanners] = await Promise.all([
      getCachedStoreItemsPage(cleanStoreId, cursor, limit),
      cursor ? Promise.resolve([]) : getCachedStoreBundlesList(cleanStoreId),
      cursor ? Promise.resolve([]) : getCachedApprovedBannersForStore(cleanStoreId),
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

    return NextResponse.json(
      {
        store,
        previewAuthorized,
        items: itemsPage.items,
        nextCursor: itemsPage.nextCursor,
        hasMore: itemsPage.hasMore,
        bundles,
        banners,
      },
      {
        headers: {
          'Cache-Control': cacheHeader,
        },
      }
    );
  } catch (error) {
    console.error('[stores/[storeId] GET] error:', error);
    return NextResponse.json({ error: 'Failed to load store details.' }, { status: 500 });
  }
}
