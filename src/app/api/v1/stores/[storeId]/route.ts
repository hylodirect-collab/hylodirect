import { NextRequest, NextResponse } from 'next/server';
import { getIdentityRoles, getOptionalApiIdentity } from '@/lib/api/auth';
import { clampPageSize } from '@/lib/cache/firestore-cache.server';
import {
  getCachedApprovedBannersForStore,
  isBannerCurrentlyActive,
} from '@/lib/cache/phase4-cache.server';
import {
  getCachedStoreBundlesList,
  getCachedStoreItemById,
  getCachedStoreItemsPage,
  getCachedStoreProfile,
  toPublicStoreProfile,
} from '@/lib/cache/storefront.server';
import { adminDb } from '@/lib/firebase/admin';
import type { StoreProfile } from '@/types/catalog';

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
            (Array.isArray(identity.roles) && identity.roles.includes('admin'));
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
