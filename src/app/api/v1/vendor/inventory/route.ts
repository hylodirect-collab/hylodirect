import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  collectCursorBatches,
  getCachedCategories,
  getCachedMasterCatalogList,
  getCachedMasterItemCount,
  queryCollectionCursorPage,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import {
  markCityCatalogSummaryDirty,
  syncStoreProductStats,
} from '@/lib/cache/catalog-summaries.server';
import { resolveServerProductImage } from '@/lib/media/product-images.server';
import { findInlineBase64ImagePath, INLINE_BASE64_IMAGE_ERROR } from '@/lib/media/image-guard';
import { resolveStorePlanLimits } from '@/lib/platform/plans.server';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';

const DEFAULT_PRODUCT_PLACEHOLDER_PATH = '/assets/placeholders/products/default-product.svg';

function extractCloudinaryPublicId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('res.cloudinary.com')) return null;
    const uploadMarker = '/upload/';
    const idx = parsed.pathname.indexOf(uploadMarker);
    if (idx === -1) return null;
    let tail = parsed.pathname.slice(idx + uploadMarker.length);
    // Strip optional transformation/version segments (e.g. "f_auto,q_auto/v1700000000/")
    tail = tail.replace(/^(?:[^/]+\/)*v\d+\//, '');
    const publicId = tail.replace(/\.[a-z0-9]+$/i, '').trim();
    return publicId || null;
  } catch {
    return null;
  }
}

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[vendor/inventory] Request failed:', error);
  return NextResponse.json({ error: 'Could not update store inventory.' }, { status: 500 });
}

async function getOwnerStore(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireStoreOwnerRole(identity);
  const storeRef = adminDb.collection('stores').doc(identity.uid);
  const storeSnapshot = await storeRef.get();
  if (!storeSnapshot.exists) {
    throw new ApiAuthenticationError('Create your store profile first.', 404, 'STORE_REQUIRED');
  }
  return {
    identity,
    store: { id: storeSnapshot.id, ...storeSnapshot.data()! } as {
      id: string;
      name?: { en?: string; kn?: string };
      cityId?: string;
      subscriptionPlanId?: string;
      searchBoostWeight?: number;
      snapshotLimits?: {
        planId?: string;
        planNameEn?: string;
        maxItems?: number;
        searchBoostWeight?: number;
        expiresAt?: string;
      };
    },
  };
}

function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 72);
}

export async function GET(req: NextRequest) {
  try {
    const { store } = await getOwnerStore(req);
    const searchParams = req.nextUrl.searchParams;
    const scope = searchParams.get('scope')?.trim() || '';
    const storeCursor = searchParams.get('storeCursor')?.trim() || null;
    const masterCursor = searchParams.get('masterCursor')?.trim() || null;
    const categoryId = (searchParams.get('categoryId') || 'all').trim();
    const brandFilter = (searchParams.get('brand') || 'all').trim();
    const searchQuery = (searchParams.get('q') || '').trim().toLowerCase();

    if (scope === 'restock') {
      const restockLimit = clampPageSize(searchParams.get('limit'), 20, 1, 20);
      const restockPage = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
        collectionName: 'store_items',
        baseQuery: adminDb
          .collection('store_items')
          .where('storeId', '==', store.id)
          .where('stockQty', '==', 0),
        pageSize: restockLimit,
        cursor: storeCursor,
        useDocumentIdOrder: true,
      });
      return NextResponse.json({
        storeItems: restockPage.items.filter((item) => item.isDeleted !== true),
        nextStoreCursor: restockPage.nextCursor,
        hasMoreStoreItems: restockPage.hasMore,
      });
    }

    // Dedicated paginated Master Catalogue fetch (default 10, up to 50 items per page)
    if (scope === 'master') {
      const masterLimit = clampPageSize(searchParams.get('limit'), 10, 1, 50);
      const excludeShelf = searchParams.get('excludeShelf') === '1';

      // When excludeShelf=1, filter out items ALREADY on the seller's shelf BEFORE paginating
      // so Page 1 is always full and counts are exact.
      const [cachedMasters, shelfSnap] = await Promise.all([
        getCachedMasterCatalogList(),
        excludeShelf
          ? adminDb
              .collection('store_items')
              .where('storeId', '==', store.id)
              .select('masterItemId', 'isDeleted')
              .limit(500)
              .get()
          : Promise.resolve(null),
      ]);

      const addedIds = new Set<string>();
      if (shelfSnap) {
        for (const doc of shelfSnap.docs) {
          if (doc.get('isDeleted') === true) continue;
          const mid = doc.get('masterItemId');
          if (typeof mid === 'string' && mid.trim()) addedIds.add(mid.trim());
        }
      }

      const activeMasters = cachedMasters.filter((m) => m.isActive && m.isDeleted !== true);
      const brands = Array.from(
        new Set(activeMasters.filter((m) => m.brand).map((m) => String(m.brand).trim()))
      ).sort((a, b) => a.localeCompare(b));

      const filtered = activeMasters
        .filter((m) => {
          if (excludeShelf && addedIds.has(m.id)) return false;
          if (categoryId && categoryId !== 'all' && m.categoryId !== categoryId) return false;
          if (
            brandFilter &&
            brandFilter !== 'all' &&
            (m.brand || '').trim().toLowerCase() !== brandFilter.toLowerCase()
          ) {
            return false;
          }
          if (!searchQuery) return true;
          return (
            String(m.name?.en || '').toLowerCase().includes(searchQuery) ||
            String(m.name?.kn || '').toLowerCase().includes(searchQuery) ||
            String(m.brand || '').toLowerCase().includes(searchQuery) ||
            String(m.systemSku || m.id).toLowerCase().includes(searchQuery) ||
            String(m.barcode || '').toLowerCase().includes(searchQuery) ||
            Boolean(m.searchTokens?.some((t) => t.toLowerCase().includes(searchQuery)))
          );
        })
        .sort((a, b) => String(a.name?.en || '').localeCompare(String(b.name?.en || '')));

      const startIdx = masterCursor
        ? Math.max(0, filtered.findIndex((m) => m.id === masterCursor) + 1)
        : 0;
      const pageSlice = filtered.slice(startIdx, startIdx + masterLimit);
      const hasMoreMasters = startIdx + masterLimit < filtered.length;
      const nextMasterCursor =
        hasMoreMasters && pageSlice.length > 0 ? pageSlice[pageSlice.length - 1].id : null;

      return NextResponse.json({
        masterItems: pageSlice,
        masterTotalCount: filtered.length,
        nextMasterCursor,
        hasMoreMasters,
        brands,
      });
    }

    const pageSize = clampPageSize(searchParams.get('limit'), 50, 10, 50);
    const includeMasters = searchParams.get('includeMasters') === '1';

    const [storeItemsPage, categories, settings, masterTotalCount] = await Promise.all([
      queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
        collectionName: 'store_items',
        baseQuery: adminDb.collection('store_items').where('storeId', '==', store.id),
        pageSize,
        cursor: storeCursor,
      }),
      getCachedCategories(false),
      getPlatformSettings(),
      getCachedMasterItemCount(),
    ]);

    const visibleStoreItems = storeItemsPage.items.filter((i) => i.isDeleted !== true);
    let storeItemTotalCount = visibleStoreItems.length;
    let storeItemActiveCount = visibleStoreItems.filter((i) => {
      const st = String(i.status || 'APPROVED');
      return st === 'APPROVED' && i.isAvailable !== false;
    }).length;

    if (storeCursor || storeItemsPage.hasMore) {
      const allDocs = await collectCursorBatches(
        adminDb
          .collection('store_items')
          .where('storeId', '==', store.id)
          .select('isDeleted', 'status', 'isAvailable'),
        { batchSize: 100, maxDocs: 500 }
      );
      storeItemTotalCount = 0;
      storeItemActiveCount = 0;
      for (const doc of allDocs) {
        if (doc.get('isDeleted') === true) continue;
        storeItemTotalCount += 1;
        const st = String(doc.get('status') || 'APPROVED');
        if (st === 'APPROVED' && doc.get('isAvailable') !== false) {
          storeItemActiveCount += 1;
        }
      }
    }

    let masterItemsSlice: Awaited<ReturnType<typeof getCachedMasterCatalogList>> = [];
    let nextMasterCursor: string | null = null;
    let hasMoreMasters = false;
    if (includeMasters) {
      const masterLimit = clampPageSize(searchParams.get('masterLimit'), 10, 1, 20);
      const cachedMasters = await getCachedMasterCatalogList();
      const activeMasters = cachedMasters.filter((m) => m.isActive && m.isDeleted !== true);
      masterItemsSlice = activeMasters.slice(0, masterLimit);
      hasMoreMasters = masterLimit < activeMasters.length;
      nextMasterCursor =
        hasMoreMasters && masterItemsSlice.length > 0
          ? masterItemsSlice[masterItemsSlice.length - 1].id
          : null;
    }

    return NextResponse.json({
      masterItems: masterItemsSlice,
      masterTotalCount,
      nextMasterCursor,
      hasMoreMasters,
      storeItems: visibleStoreItems,
      storeItemTotalCount,
      storeItemActiveCount,
      nextStoreCursor: storeItemsPage.nextCursor,
      hasMoreStoreItems: storeItemsPage.hasMore,
      categories,
      settings: {
        minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
        maxImagesPerProduct: settings.maxImagesPerProduct,
        maxImageSizeMb: settings.maxImageSizeMb,
        allowedImageMimeTypes: settings.allowedImageMimeTypes,
        requireProductApproval: settings.requireProductApproval,
      },
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { identity, store } = await getOwnerStore(req);
    const body = (await req.json()) as Record<string, unknown>;
    const mode = typeof body.mode === 'string' ? body.mode : 'master_add';
    const settings = await getPlatformSettings();

    // Mode 1: Suggest matching Master SKUs before creating a new custom SKU (served from cached index)
    if (mode === 'suggest_matches') {
      const nameQuery = typeof body.nameEn === 'string' ? body.nameEn.trim().toLowerCase() : '';
      const brandQuery = typeof body.brand === 'string' ? body.brand.trim().toLowerCase() : '';
      const barcodeQuery = typeof body.barcode === 'string' ? body.barcode.trim().toLowerCase() : '';
      const tokens = nameQuery.split(/\s+/).filter((t) => t.length >= 3);

      const cachedMasters = await getCachedMasterCatalogList();
      const scored = cachedMasters
        .filter((m) => m.isDeleted !== true)
        .map((m) => {
          const mName = String(m.name?.en || '').toLowerCase();
          const mBrand = String(m.brand || '').toLowerCase();
          const mBarcode = String(m.barcode || '').toLowerCase();
          let score = 0;
          if (barcodeQuery && mBarcode && mBarcode === barcodeQuery) score += 100;
          if (brandQuery && (mBrand === brandQuery || mName.includes(brandQuery))) score += 15;
          for (const t of tokens) {
            if (mName.includes(t)) score += 20;
          }
          return {
            id: m.id,
            name: m.name || { en: m.id, kn: '' },
            unit: m.unit || m.packSize || '',
            brand: m.brand || '',
            categoryId: m.categoryId || '',
            imageUrl: m.imageUrl,
            suggestedMrp: m.suggestedMrp || m.mrp || 0,
            suggestedSellingPrice: m.suggestedSellingPrice || m.price || 0,
            score,
          };
        })
        .filter((x) => x.score >= 20)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);

      return NextResponse.json({ suggestions: scored });
    }

    // Mode 2: Bulk CSV import using targeted getAll lookups (zero collection scans)
    if (mode === 'bulk_import') {
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (rows.length === 0 || rows.length > 200) {
        return NextResponse.json({ error: 'Provide between 1 and 200 CSV rows.' }, { status: 400 });
      }
      const requestedMasterIds = Array.from(
        new Set(
          rows
            .map((r) => (typeof (r as { masterItemId?: unknown })?.masterItemId === 'string'
              ? String((r as { masterItemId: string }).masterItemId).trim()
              : ''))
            .filter((id) => Boolean(id) && !id.includes('/'))
        )
      );

      const masterDocs: FirebaseFirestore.DocumentSnapshot[] = [];
      const existingShelfDocs: FirebaseFirestore.DocumentSnapshot[] = [];
      for (let i = 0; i < requestedMasterIds.length; i += 50) {
        const chunk = requestedMasterIds.slice(i, i + 50);
        const [mSnaps, sSnaps] = await Promise.all([
          adminDb.getAll(...chunk.map((id) => adminDb.collection('master_items').doc(id))),
          adminDb.getAll(...chunk.map((id) => adminDb.collection('store_items').doc(`${store.id}_${id}`))),
        ]);
        masterDocs.push(...mSnaps);
        existingShelfDocs.push(...sSnaps);
      }
      const shelfCountAgg = await adminDb
        .collection('store_items')
        .where('storeId', '==', store.id)
        .count()
        .get();
      const currentShelfCount = Number(shelfCountAgg.data().count || 0);

      const masterMap = new Map(
        masterDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!])
      );
      const existingMasterIds = new Set(
        existingShelfDocs.filter((d) => d.exists).map((d) => String(d.get('masterItemId') || ''))
      );
      const resolvedPlan = await resolveStorePlanLimits(store);
      const maxItems = Math.max(1, resolvedPlan.maxItems);
      const boostWeight = resolvedPlan.searchBoostWeight || 1;

      const errors: Array<{ row: number; message: string }> = [];
      const batch = adminDb.batch();
      let importedCount = 0;
      const nowIso = new Date().toISOString();

      rows.forEach((rawRow, idx) => {
        const r = (typeof rawRow === 'object' && rawRow ? rawRow : {}) as Record<string, unknown>;
        const rowNum = idx + 1;
        const masterId = typeof r.masterItemId === 'string' ? r.masterItemId.trim() : '';
        const mrp = Number(r.mrp);
        const sellingPrice = Number(r.sellingPrice);
        const stockQty = r.stockQty !== undefined ? Math.max(0, Math.floor(Number(r.stockQty))) : 20;

        if (!masterId || !masterMap.has(masterId)) {
          errors.push({ row: rowNum, message: `Unknown masterItemId "${masterId || 'empty'}".` });
          return;
        }
        if (existingMasterIds.has(masterId)) {
          errors.push({ row: rowNum, message: `Product "${masterId}" is already on your shelf.` });
          return;
        }
        if (!Number.isFinite(sellingPrice) || sellingPrice <= 0 || !Number.isFinite(mrp) || mrp < sellingPrice) {
          errors.push({ row: rowNum, message: 'Selling price must be > 0 and <= MRP.' });
          return;
        }
        if (currentShelfCount + importedCount >= maxItems) {
          errors.push({ row: rowNum, message: `Shelf limit (${maxItems}) reached.` });
          return;
        }

        const master = masterMap.get(masterId)!;
        const docRef = adminDb.collection('store_items').doc(`${store.id}_${masterId}`);
        batch.set(
          docRef,
          {
            storeId: store.id,
            ownerUid: identity.uid,
            cityId: store.cityId,
            masterItemId: masterId,
            categoryId: master.categoryId || '',
            brand: master.brand || '',
            name: master.name || { en: 'Item', kn: 'ಉತ್ಪನ್ನ' },
            unit: master.unit || master.packSize || '',
            imageUrl: resolveServerProductImage(masterId, typeof master.imageUrl === 'string' ? master.imageUrl : '', 'medium'),
            ...(Array.isArray(master.images) && master.images.length > 0
              ? { images: master.images.filter((u): u is string => typeof u === 'string' && Boolean(u.trim())) }
              : {}),
            searchTokens: Array.isArray(master.searchTokens) ? master.searchTokens : [],
            mrp,
            sellingPrice,
            stockQty,
            isAvailable: stockQty > 0,
            status:
              settings.requireProductApproval && (store as { isApproved?: boolean }).isApproved !== true
                ? 'PENDING_APPROVAL'
                : 'APPROVED',
            skuSyncStatus: 'MASTER_LINKED',
            searchBoostWeight: boostWeight,
            updatedAt: nowIso,
            createdAt: nowIso,
          },
          { merge: true }
        );
        existingMasterIds.add(masterId);
        importedCount++;
      });

      if (importedCount > 0) {
        await batch.commit();
        const storeCityId = String(store.cityId || '').trim().toLowerCase();
        await Promise.all([
          syncStoreProductStats(store.id),
          storeCityId ? markCityCatalogSummaryDirty(storeCityId) : Promise.resolve(),
        ]);
        revalidateCacheTags([
          CACHE_TAGS.STORE_ITEMS,
          CACHE_TAGS.STORES,
          CACHE_TAGS.CITY_CATALOG,
          ...(storeCityId ? [cityCatalogTag(storeCityId)] : []),
          CACHE_TAGS.ADMIN_OVERVIEW,
        ]);
      }
      return NextResponse.json({ importedCount, errors });
    }

    const [currentCountAgg, resolvedPlan] = await Promise.all([
      adminDb.collection('store_items').where('storeId', '==', store.id).count().get(),
      resolveStorePlanLimits(store),
    ]);
    const currentShelfCount = Number(currentCountAgg.data().count || 0);
    const maxItems = Math.max(1, resolvedPlan.maxItems);
    const boostWeight = resolvedPlan.searchBoostWeight || 1;

    // Mode 3: Create a new Seller SKU (Option B)
    if (mode === 'custom_sku') {
      const nameEn = typeof body.nameEn === 'string' ? body.nameEn.trim().slice(0, 120) : '';
      const nameKn = typeof body.nameKn === 'string' && body.nameKn.trim() ? body.nameKn.trim().slice(0, 120) : nameEn;
      const brand = typeof body.brand === 'string' ? body.brand.trim().slice(0, 80) : '';
      const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim().slice(0, 80) : '';
      const subcategory = typeof body.subcategory === 'string' ? body.subcategory.trim().slice(0, 80) : '';
      const description = typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';
      const unit = typeof body.unit === 'string' ? body.unit.trim().slice(0, 40) : '';
      const sellerSku = typeof body.sellerSku === 'string' ? body.sellerSku.trim().slice(0, 50) : '';
      const barcode = typeof body.barcode === 'string' ? body.barcode.replace(/\D/g, '').trim().slice(0, 40) : '';
      const pendingMasterReview = body.pendingMasterReview === true;
      const mrp = Number(body.mrp);
      const sellingPrice = Number(body.sellingPrice);
      const stockQty = Math.max(0, Math.floor(Number(body.stockQty ?? 10)));
      const asDraft = body.asDraft === true;
      if (findInlineBase64ImagePath(body.images, 'images')) {
        return NextResponse.json(
          { error: INLINE_BASE64_IMAGE_ERROR, code: 'INLINE_BASE64_NOT_ALLOWED' },
          { status: 400 }
        );
      }
      const images = Array.isArray(body.images)
        ? body.images.filter((x): x is string => typeof x === 'string' && Boolean(x.trim())).slice(0, settings.maxImagesPerProduct)
        : [];
      const attrRaw = typeof body.attributes === 'object' && body.attributes ? (body.attributes as Record<string, unknown>) : {};
      const attributes = {
        ...(typeof attrRaw.size === 'string' && attrRaw.size.trim() ? { size: attrRaw.size.trim().slice(0, 40) } : {}),
        ...(typeof attrRaw.color === 'string' && attrRaw.color.trim() ? { color: attrRaw.color.trim().slice(0, 40) } : {}),
        ...(typeof attrRaw.material === 'string' && attrRaw.material.trim() ? { material: attrRaw.material.trim().slice(0, 40) } : {}),
        ...(typeof attrRaw.weight === 'string' && attrRaw.weight.trim() ? { weight: attrRaw.weight.trim().slice(0, 40) } : {}),
      };

      if (!nameEn || !categoryId || !unit || !Number.isFinite(sellingPrice) || sellingPrice <= 0 || !Number.isFinite(mrp) || mrp < sellingPrice) {
        return NextResponse.json(
          { error: 'Provide product name, category, unit/pack size, MRP, and a valid selling price (<= MRP).' },
          { status: 400 }
        );
      }
      if (currentShelfCount >= maxItems) {
        return NextResponse.json({ error: `Shelf limit reached (${maxItems} items).` }, { status: 409 });
      }

      // Duplicate check within seller's own store shelf using projected bounded cursor batches
      const shelfDocs = await collectCursorBatches(
        adminDb
          .collection('store_items')
          .where('storeId', '==', store.id)
          .select('name', 'unit', 'sellerSku'),
        { batchSize: 50, maxDocs: 400 }
      );
      const duplicateItem = shelfDocs.find((d) => {
        const existingName = String(d.get('name')?.en || '').toLowerCase();
        const existingUnit = String(d.get('unit') || '').toLowerCase();
        const existingSku = String(d.get('sellerSku') || '').toLowerCase();
        if (sellerSku && existingSku && existingSku === sellerSku.toLowerCase()) return true;
        return existingName === nameEn.toLowerCase() && existingUnit === unit.toLowerCase();
      });
      if (duplicateItem) {
        return NextResponse.json(
          { error: `"${nameEn}" (${unit}) or SKU already exists in your store.` },
          { status: 409 }
        );
      }

      const customSlug = `custom-${slugifyId(`${nameEn}-${unit}`)}-${Date.now().toString(36).slice(-4)}`;
      const storeItemRef = adminDb.collection('store_items').doc(`${store.id}_${customSlug}`);
      const nowIso = new Date().toISOString();
      const primaryImage = images[0] || '/assets/placeholders/products/default-product.svg';
      const itemStatus = asDraft
        ? 'DRAFT'
        : settings.requireProductApproval || settings.requireNewSkuReview
          ? 'PENDING_APPROVAL'
          : 'APPROVED';

      const payload = {
        storeId: store.id,
        ownerUid: identity.uid,
        cityId: store.cityId,
        masterItemId: customSlug,
        categoryId,
        subcategory,
        brand,
        description,
        sellerSku: sellerSku || `HYLO-${customSlug.slice(7, 15).toUpperCase()}`,
        barcode,
        ...(pendingMasterReview ? { pendingMasterReview: true } : {}),
        attributes,
        name: { en: nameEn, kn: nameKn },
        unit,
        imageUrl: primaryImage,
        images,
        searchTokens: [nameEn, nameKn, brand, categoryId, unit, sellerSku, barcode]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean),
        mrp,
        sellingPrice,
        stockQty,
        isAvailable: stockQty > 0,
        status: itemStatus,
        skuSyncStatus:
          settings.requireNewSkuReview || pendingMasterReview
            ? 'NEW_SKU_PENDING_REVIEW'
            : 'MASTER_LINKED',
        isSellerCreated: true,
        searchBoostWeight: boostWeight,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const txShelfError = await adminDb.runTransaction(async (tx) => {
        const activeSnap = await tx.get(
          adminDb
            .collection('store_items')
            .where('storeId', '==', store.id)
            .select('isDeleted')
            .limit(maxItems + 50)
        );
        const activeCount = activeSnap.docs.filter((d) => d.get('isDeleted') !== true).length;
        if (activeCount >= maxItems) {
          return `Shelf limit reached (${maxItems} items).`;
        }
        tx.set(storeItemRef, payload);

        if (!asDraft && (settings.requireNewSkuReview || pendingMasterReview)) {
          const subRef = adminDb.collection('seller_sku_submissions').doc(storeItemRef.id);
          tx.set(subRef, {
            id: subRef.id,
            storeId: store.id,
            ownerUid: identity.uid,
            ownerEmail: identity.email || '',
            storeName: store.name?.en || store.id,
            storeItemId: storeItemRef.id,
            sellerSku: payload.sellerSku,
            barcode,
            ...(pendingMasterReview ? { pendingMasterReview: true } : {}),
            name: { en: nameEn, kn: nameKn },
            brand,
            categoryId,
            subcategory,
            description,
            unit,
            attributes,
            mrp,
            sellingPrice,
            images,
            status: 'PENDING_REVIEW',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
        return null;
      });
      if (txShelfError) {
        return NextResponse.json({ error: txShelfError }, { status: 409 });
      }
      const storeCityId = String(store.cityId || '').trim().toLowerCase();
      await Promise.all([
        syncStoreProductStats(store.id),
        storeCityId ? markCityCatalogSummaryDirty(storeCityId) : Promise.resolve(),
      ]);
      revalidateCacheTags([
        CACHE_TAGS.STORE_ITEMS,
        CACHE_TAGS.STORES,
        CACHE_TAGS.CITY_CATALOG,
        ...(storeCityId ? [cityCatalogTag(storeCityId)] : []),
        CACHE_TAGS.ADMIN_OVERVIEW,
      ]);
      return NextResponse.json({ item: { id: storeItemRef.id, ...payload } }, { status: 201 });
    }

    // Mode 4 (Default): Add existing product from Master Catalogue (Option A)
    const masterItemId = typeof body.masterItemId === 'string' ? body.masterItemId.trim() : '';
    const sellingPrice = Number(body.sellingPrice);
    const mrp = Number(body.mrp);
    const stockQty = body.stockQty !== undefined ? Math.max(0, Math.floor(Number(body.stockQty))) : 25;
    if (
      !masterItemId ||
      masterItemId.includes('/') ||
      !Number.isFinite(sellingPrice) ||
      sellingPrice <= 0 ||
      !Number.isFinite(mrp) ||
      mrp < sellingPrice
    ) {
      return NextResponse.json({ error: 'Provide a valid product and price.' }, { status: 400 });
    }

    const masterRef = adminDb.collection('master_items').doc(masterItemId);
    const masterSnapshot = await masterRef.get();
    if (!masterSnapshot.exists || masterSnapshot.get('isActive') === false) {
      return NextResponse.json({ error: 'This product is no longer available to list.' }, { status: 404 });
    }

    const inventoryRef = adminDb.collection('store_items').doc(`${store.id}_${masterItemId}`);
    const currentItem = await inventoryRef.get();
    if (currentItem.exists) {
      return NextResponse.json(
        { error: 'This product is already added to your store inventory.' },
        { status: 409 }
      );
    }
    if (currentShelfCount >= maxItems) {
      return NextResponse.json({ error: `Shelf limit reached (${maxItems} items).` }, { status: 409 });
    }

    const master = masterSnapshot.data()!;
    const resolvedImage = resolveServerProductImage(
      masterItemId,
      typeof master.imageUrl === 'string' ? master.imageUrl : '',
      'medium'
    );
    const nowIso = new Date().toISOString();
    const payload = {
      storeId: store.id,
      ownerUid: identity.uid,
      cityId: store.cityId,
      masterItemId,
      categoryId: master.categoryId || '',
      brand: master.brand || '',
      name: master.name || { en: 'Item', kn: 'ಉತ್ಪನ್ನ' },
      unit: master.unit || master.packSize || '',
      ...(master.variantGroupId ? { variantGroupId: master.variantGroupId } : {}),
      ...(master.variantLabel ? { variantLabel: master.variantLabel } : {}),
      imageUrl: resolvedImage,
      images: Array.isArray(master.images) && master.images.length > 0 ? master.images : [resolvedImage],
      searchTokens: Array.isArray(master.searchTokens) ? master.searchTokens : [],
      mrp,
      sellingPrice,
      stockQty,
      isAvailable: stockQty > 0,
      status: body.asDraft === true ? 'DRAFT' : 'APPROVED',
      skuSyncStatus: 'MASTER_LINKED',
      searchBoostWeight: boostWeight,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const txAddError = await adminDb.runTransaction(async (tx) => {
      const [freshItem, activeSnap] = await Promise.all([
        tx.get(inventoryRef),
        tx.get(
          adminDb
            .collection('store_items')
            .where('storeId', '==', store.id)
            .select('isDeleted')
            .limit(maxItems + 50)
        ),
      ]);
      if (freshItem.exists && freshItem.get('isDeleted') !== true) {
        return { message: 'This product is already added to your store inventory.', status: 409 };
      }
      const activeCount = activeSnap.docs.filter((d) => d.get('isDeleted') !== true).length;
      if (activeCount >= maxItems) {
        return { message: `Shelf limit reached (${maxItems} items).`, status: 409 };
      }
      tx.set(inventoryRef, { ...payload, isDeleted: false }, { merge: true });
      return null;
    });
    if (txAddError) {
      return NextResponse.json({ error: txAddError.message }, { status: txAddError.status });
    }
    const storeCityId = String(store.cityId || '').trim().toLowerCase();
    await Promise.all([
      syncStoreProductStats(store.id),
      storeCityId ? markCityCatalogSummaryDirty(storeCityId) : Promise.resolve(),
    ]);
    revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.STORES,
      CACHE_TAGS.CITY_CATALOG,
      ...(storeCityId ? [cityCatalogTag(storeCityId)] : []),
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);
    return NextResponse.json({
      item: { id: inventoryRef.id, ...payload },
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { store, identity } = await getOwnerStore(req);
    const body = (await req.json()) as Record<string, unknown>;
    const storeItemId = typeof body.storeItemId === 'string' ? body.storeItemId : '';
    if (!storeItemId || storeItemId.includes('/')) {
      return NextResponse.json({ error: 'A valid storeItemId is required.' }, { status: 400 });
    }

    const itemRef = adminDb.collection('store_items').doc(storeItemId);
    const itemSnap = await itemRef.get();
    if (!itemSnap.exists || itemSnap.get('storeId') !== store.id) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }

    const existing = itemSnap.data()!;
    const settings = await getPlatformSettings();
    const mrp = body.mrp !== undefined ? Number(body.mrp) : Number(existing.mrp);
    const sellingPrice = body.sellingPrice !== undefined ? Number(body.sellingPrice) : Number(existing.sellingPrice);
    const stockQty =
      body.stockQty !== undefined
        ? Math.max(0, Math.floor(Number(body.stockQty)))
        : typeof existing.stockQty === 'number'
          ? existing.stockQty
          : 25;

    if (!Number.isFinite(sellingPrice) || sellingPrice <= 0 || !Number.isFinite(mrp) || mrp < sellingPrice) {
      return NextResponse.json({ error: 'Selling price must be > 0 and <= MRP.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const existingName =
      typeof existing.name === 'object' && existing.name
        ? (existing.name as { en?: string; kn?: string })
        : { en: '', kn: '' };
    const nextNameEn =
      typeof body.nameEn === 'string' && body.nameEn.trim()
        ? body.nameEn.trim().slice(0, 120)
        : String(existingName.en || '').trim();
    const nextNameKn =
      typeof body.nameKn === 'string'
        ? (body.nameKn.trim() ? body.nameKn.trim().slice(0, 120) : nextNameEn)
        : String(existingName.kn || nextNameEn).trim();
    const nextUnit =
      typeof body.unit === 'string' && body.unit.trim()
        ? body.unit.trim().slice(0, 40)
        : String(existing.unit || '').trim();
    const nextCategoryId =
      typeof body.categoryId === 'string' && body.categoryId.trim()
        ? body.categoryId.trim().slice(0, 80)
        : String(existing.categoryId || '').trim();
    const nextBrand =
      typeof body.brand === 'string'
        ? body.brand.trim().slice(0, 80)
        : String(existing.brand || '');
    const nextBarcode =
      typeof body.barcode === 'string'
        ? body.barcode.replace(/\s+/g, '').trim().slice(0, 40)
        : String(existing.barcode || '');
    const nextDescription =
      typeof body.description === 'string'
        ? body.description.trim().slice(0, 500)
        : String(existing.description || '');
    const nextDescriptionKn =
      typeof body.descriptionKn === 'string'
        ? body.descriptionKn.trim().slice(0, 500)
        : String(existing.descriptionKn || '');

    if (!nextNameEn || !nextUnit || !nextCategoryId) {
      return NextResponse.json(
        { error: 'Product name, category, and unit/pack size are required.' },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {
      mrp,
      sellingPrice,
      stockQty,
      isAvailable: body.isAvailable !== undefined ? Boolean(body.isAvailable) : stockQty > 0,
      name: { en: nextNameEn, kn: nextNameKn },
      unit: nextUnit,
      categoryId: nextCategoryId,
      brand: nextBrand,
      barcode: nextBarcode,
      description: nextDescription,
      descriptionKn: nextDescriptionKn,
      searchTokens: [
        nextNameEn,
        nextNameKn,
        nextBrand,
        nextCategoryId,
        nextUnit,
        typeof body.sellerSku === 'string' ? body.sellerSku.trim() : String(existing.sellerSku || ''),
        nextBarcode,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
      updatedAt: nowIso,
    };

    if (typeof body.sellerSku === 'string') patch.sellerSku = body.sellerSku.trim().slice(0, 50);
    if (Array.isArray(body.images)) {
      if (findInlineBase64ImagePath(body.images, 'images')) {
        return NextResponse.json(
          { error: INLINE_BASE64_IMAGE_ERROR, code: 'INLINE_BASE64_NOT_ALLOWED' },
          { status: 400 }
        );
      }
      const previousImages =
        Array.isArray(existing.images) && existing.images.length > 0
          ? existing.images.filter((x): x is string => typeof x === 'string' && Boolean(x.trim()))
          : typeof existing.imageUrl === 'string' &&
              existing.imageUrl.trim() &&
              !existing.imageUrl.includes('default-product')
            ? [existing.imageUrl.trim()]
            : [];
      const cleaned = body.images
        .filter((x): x is string => typeof x === 'string' && Boolean(x.trim()))
        .map((x) => x.trim())
        .slice(0, settings.maxImagesPerProduct);

      const masterItemId =
        typeof existing.masterItemId === 'string' ? existing.masterItemId.trim() : '';
      const isMasterLinked =
        Boolean(masterItemId) &&
        !existing.isSellerCreated &&
        !masterItemId.startsWith('custom-') &&
        !masterItemId.includes('/');

      let masterFallbackUrl = '';
      const masterImageUrls = new Set<string>();
      if (isMasterLinked && (cleaned.length === 0 || cleaned.length < previousImages.length)) {
        const masterSnap = await adminDb.collection('master_items').doc(masterItemId).get();
        if (masterSnap.exists) {
          const masterData = masterSnap.data() || {};
          const rawMasterPrimary =
            typeof masterData.imageUrl === 'string' ? masterData.imageUrl.trim() : '';
          if (rawMasterPrimary) {
            masterImageUrls.add(rawMasterPrimary);
          }
          if (Array.isArray(masterData.images)) {
            for (const entry of masterData.images) {
              if (typeof entry === 'string' && entry.trim()) {
                masterImageUrls.add(entry.trim());
              }
            }
          }
          const resolvedMaster = resolveServerProductImage(
            masterItemId,
            rawMasterPrimary,
            'medium'
          );
          if (resolvedMaster && !resolvedMaster.includes('default-product')) {
            masterFallbackUrl = resolvedMaster;
            masterImageUrls.add(resolvedMaster);
          } else if (rawMasterPrimary && !rawMasterPrimary.includes('default-product')) {
            masterFallbackUrl = rawMasterPrimary;
          }
        }
      }

      patch.images = cleaned;
      patch.imageUrl =
        cleaned[0] || masterFallbackUrl || DEFAULT_PRODUCT_PLACEHOLDER_PATH;

      if (cleaned.length < previousImages.length) {
        patch.imageUpdatedBy = identity.uid;
        patch.imageRemovedAt = FieldValue.serverTimestamp();

        const cleanedSet = new Set(cleaned);
        const removedSellerUrls = previousImages.filter(
          (url) =>
            !cleanedSet.has(url) &&
            !masterImageUrls.has(url) &&
            url.includes('res.cloudinary.com/')
        );

        if (removedSellerUrls.length > 0) {
          const publicIds = Array.from(
            new Set(
              removedSellerUrls
                .map((url) => extractCloudinaryPublicId(url))
                .filter((id): id is string => Boolean(id))
            )
          );
          await adminDb.collection('media_cleanup_queue').add({
            status: 'pending',
            storeId: store.id,
            storeItemId,
            ownerUid: identity.uid,
            urls: removedSellerUrls,
            publicIds,
            queuedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }
    if (body.resubmit === true || (existing.status === 'DRAFT' && body.publish === true)) {
      patch.status =
        settings.requireProductApproval && (existing.isSellerCreated || store.id)
          ? 'PENDING_APPROVAL'
          : 'APPROVED';
      patch.moderationNote = '';
      if (existing.isSellerCreated && settings.requireNewSkuReview) {
        await adminDb
          .collection('seller_sku_submissions')
          .doc(storeItemId)
          .set(
            {
              id: storeItemId,
              storeId: store.id,
              ownerUid: identity.uid,
              storeName: store.name?.en || store.id,
              storeItemId,
              name: { en: nextNameEn, kn: nextNameKn },
              brand: nextBrand,
              categoryId: nextCategoryId,
              description: nextDescription,
              descriptionKn: nextDescriptionKn,
              barcode: nextBarcode,
              unit: nextUnit,
              mrp,
              sellingPrice,
              images: patch.images ?? existing.images ?? [],
              status: 'PENDING_REVIEW',
              updatedAt: nowIso,
            },
            { merge: true }
          );
      }
    }

    await itemRef.update(patch);
    const storeCityId = String(store.cityId || '').trim().toLowerCase();
    revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      ...(storeCityId ? [cityCatalogTag(storeCityId)] : []),
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);
    const updated = await itemRef.get();
    return NextResponse.json({ item: { id: updated.id, ...updated.data() } });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { store, identity } = await getOwnerStore(req);
    const body = (await req.json()) as {
      storeItemId?: unknown;
      isAvailable?: unknown;
      stockQty?: unknown;
      sellingPrice?: unknown;
      mrp?: unknown;
    };
    if (typeof body.storeItemId !== 'string' || body.storeItemId.includes('/')) {
      return NextResponse.json({ error: 'Provide a valid inventory item.' }, { status: 400 });
    }
    const itemRef = adminDb.collection('store_items').doc(body.storeItemId);
    const item = await itemRef.get();
    if (!item.exists || item.get('storeId') !== store.id) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }

    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (typeof body.isAvailable === 'boolean') patch.isAvailable = body.isAvailable;
    if (body.stockQty !== undefined) {
      const qty = Math.max(0, Math.floor(Number(body.stockQty)));
      if (!Number.isFinite(qty)) {
        return NextResponse.json({ error: 'Invalid stock quantity.' }, { status: 400 });
      }
      patch.stockQty = qty;
      if (body.isAvailable === undefined) patch.isAvailable = qty > 0;
    }
    if (body.sellingPrice !== undefined) {
      const selling = Number(body.sellingPrice);
      const mrp = body.mrp !== undefined ? Number(body.mrp) : Number(item.get('mrp') || selling);
      if (!Number.isFinite(selling) || selling <= 0 || mrp < selling) {
        return NextResponse.json({ error: 'Selling price must be > 0 and <= MRP.' }, { status: 400 });
      }
      patch.sellingPrice = selling;
      patch.mrp = mrp;
    }

    await itemRef.update(patch);
    const storeCityId = String(store.cityId || '').trim().toLowerCase();
    revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      ...(storeCityId ? [cityCatalogTag(storeCityId)] : []),
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);

    if (typeof patch.stockQty === 'number') {
      const prevQty = typeof item.get('stockQty') === 'number' ? Number(item.get('stockQty')) : 99;
      const itemName = String(item.get('name')?.en || item.id);
      if (patch.stockQty === 0 && prevQty > 0) {
        await dispatchPersonalizedNotification({
          uid: identity.uid,
          category: 'inventory_alerts',
          title: `Out of Stock Alert: ${itemName}`,
          message: `Hi {{sellerName}}, "${itemName}" stock reached 0 units and has been marked unavailable on your shelf.`,
          referenceId: item.id,
          actionHref: '/en/vendor/dashboard',
        });
      } else if (patch.stockQty > 0 && patch.stockQty <= 5 && prevQty > 5) {
        await dispatchPersonalizedNotification({
          uid: identity.uid,
          category: 'inventory_alerts',
          title: `Low Stock Warning: ${itemName}`,
          message: `Hi {{sellerName}}, only ${patch.stockQty} unit(s) remaining for "${itemName}". Consider restocking soon.`,
          referenceId: item.id,
          actionHref: '/en/vendor/dashboard',
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { store } = await getOwnerStore(req);
    const itemId = new URL(req.url).searchParams.get('storeItemId') || '';
    if (!itemId || itemId.includes('/')) {
      return NextResponse.json({ error: 'A valid inventory item is required.' }, { status: 400 });
    }
    const itemRef = adminDb.collection('store_items').doc(itemId);
    const item = await itemRef.get();
    if (!item.exists || item.get('storeId') !== store.id) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }
    await itemRef.delete();
    await adminDb.collection('seller_sku_submissions').doc(itemId).delete().catch(() => undefined);
    await syncStoreProductStats(store.id).catch(() => undefined);
    const storeCityId = String(store.cityId || '').trim().toLowerCase();
    revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      ...(storeCityId ? [cityCatalogTag(storeCityId)] : []),
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
