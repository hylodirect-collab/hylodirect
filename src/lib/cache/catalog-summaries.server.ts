import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  collectCursorBatches,
  getCachedCategories,
  getCachedCities,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';

export const SUMMARY_COLLECTION = 'city_catalog_summaries';
export const GLOBAL_CATEGORY_COUNTS_DOC_ID = 'global_category_counts';

export interface CategoryCountEntry {
  masterCount: number;
  storeItemCount: number;
}

export interface StoreProductStats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  customSkus: number;
}

export async function markCityCatalogSummaryDirty(cityId?: string | null): Promise<void> {
  const cleanCity = (cityId || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const writes: Promise<unknown>[] = [
    adminDb
      .collection(SUMMARY_COLLECTION)
      .doc(GLOBAL_CATEGORY_COUNTS_DOC_ID)
      .set({ dirty: true, updatedAt: nowIso }, { merge: true })
      .catch(() => undefined),
  ];
  if (cleanCity && !cleanCity.includes('/')) {
    writes.push(
      adminDb
        .collection(SUMMARY_COLLECTION)
        .doc(cleanCity)
        .set({ dirty: true, updatedAt: nowIso }, { merge: true })
        .catch(() => undefined)
    );
  }
  await Promise.all(writes);
}

/**
 * Recomputes bounded per-store product stats onto stores/{storeId}.productStats
 * so admin dashboards avoid scanning all store_items across the collection.
 */
export async function syncStoreProductStats(storeId: string): Promise<StoreProductStats | null> {
  const cleanId = storeId.trim();
  if (!cleanId || cleanId.includes('/')) return null;

  const docs = await collectCursorBatches(
    adminDb
      .collection('store_items')
      .where('storeId', '==', cleanId)
      .select('status', 'isSellerCreated', 'isDeleted'),
    { batchSize: 50, maxDocs: 500 }
  );

  const stats: StoreProductStats = {
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    customSkus: 0,
  };
  for (const d of docs) {
    if (d.get('isDeleted') === true) continue;
    stats.total++;
    const status = String(d.get('status') || 'APPROVED');
    if (status === 'PENDING_APPROVAL') stats.pending++;
    else if (status === 'REJECTED' || status === 'CHANGES_REQUESTED') stats.rejected++;
    else if (status === 'APPROVED') stats.approved++;
    if (d.get('isSellerCreated')) stats.customSkus++;
  }

  await adminDb
    .collection('stores')
    .doc(cleanId)
    .set({ productStats: stats, productStatsUpdatedAt: new Date().toISOString() }, { merge: true })
    .catch(() => undefined);

  return stats;
}

/**
 * Recomputes global category item counts in bounded cursor batches and caches them
 * in city_catalog_summaries/global_category_counts.
 */
export async function recomputeGlobalCategoryCounts(): Promise<Record<string, CategoryCountEntry>> {
  const [masterDocs, storeItemDocs] = await Promise.all([
    collectCursorBatches(
      adminDb.collection('master_items').select('categoryId', 'isDeleted'),
      { batchSize: 50, maxDocs: 800 }
    ),
    collectCursorBatches(
      adminDb.collection('store_items').select('categoryId', 'isDeleted', 'cityId'),
      { batchSize: 50, maxDocs: 1200 }
    ),
  ]);

  const counts: Record<string, CategoryCountEntry> = {};
  const cityCategoryCounts = new Map<string, Record<string, number>>();
  const cityItemTotals = new Map<string, number>();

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

    const cityId = String(d.get('cityId') || '').trim().toLowerCase();
    if (cityId && !cityId.includes('/')) {
      cityItemTotals.set(cityId, (cityItemTotals.get(cityId) || 0) + 1);
      const map = cityCategoryCounts.get(cityId) || {};
      map[cid] = (map[cid] || 0) + 1;
      cityCategoryCounts.set(cityId, map);
    }
  }

  const nowIso = new Date().toISOString();
  await adminDb
    .collection(SUMMARY_COLLECTION)
    .doc(GLOBAL_CATEGORY_COUNTS_DOC_ID)
    .set({ counts, dirty: false, updatedAt: nowIso }, { merge: false });

  await Promise.all(
    Array.from(cityItemTotals.entries()).map(([cityId, totalItems]) =>
      adminDb
        .collection(SUMMARY_COLLECTION)
        .doc(cityId)
        .set(
          {
            cityId,
            totalItems,
            categoryCounts: cityCategoryCounts.get(cityId) || {},
            dirty: true,
            updatedAt: nowIso,
          },
          { merge: true }
        )
        .catch(() => undefined)
    )
  );

  return counts;
}

/**
 * Admin-triggered bounded recomputation for store productStats and city/category summaries.
 */
export async function recomputeAllCatalogSummaries(targetCityId?: string): Promise<{
  storesUpdated: number;
  categoriesTracked: number;
  citiesUpdated: string[];
}> {
  const [storeDocs, itemDocs, cities, categories, counts] = await Promise.all([
    collectCursorBatches(adminDb.collection('stores').select('cityId', 'isApproved', 'isDeleted'), {
      batchSize: 50,
      maxDocs: 500,
    }),
    collectCursorBatches(
      adminDb.collection('store_items').select('storeId', 'status', 'isSellerCreated', 'isDeleted'),
      { batchSize: 50, maxDocs: 1500 }
    ),
    getCachedCities(),
    getCachedCategories(false),
    recomputeGlobalCategoryCounts(),
  ]);

  const itemStats = new Map<string, StoreProductStats>();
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

  const nowIso = new Date().toISOString();
  const approvedStoresByCity = new Map<string, number>();
  for (let i = 0; i < storeDocs.length; i += 200) {
    const slice = storeDocs.slice(i, i + 200);
    const batch = adminDb.batch();
    for (const sDoc of slice) {
      const stats = itemStats.get(sDoc.id) || {
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        customSkus: 0,
      };
      batch.set(
        sDoc.ref,
        { productStats: stats, productStatsUpdatedAt: nowIso },
        { merge: true }
      );
      if (sDoc.get('isApproved') === true && sDoc.get('isDeleted') !== true) {
        const cId = String(sDoc.get('cityId') || 'shiggaon').trim().toLowerCase();
        approvedStoresByCity.set(cId, (approvedStoresByCity.get(cId) || 0) + 1);
      }
    }
    await batch.commit();
  }

  const cityIds = Array.from(
    new Set([
      ...cities.map((c) => c.id.trim().toLowerCase()),
      ...(targetCityId ? [targetCityId.trim().toLowerCase()] : []),
    ].filter(Boolean))
  );
  await Promise.all(
    cityIds.map((cityId) =>
      adminDb
        .collection(SUMMARY_COLLECTION)
        .doc(cityId)
        .set(
          {
            cityId,
            approvedStoresCount: approvedStoresByCity.get(cityId) || 0,
            activeCategoriesCount: categories.length,
            dirty: true,
            updatedAt: nowIso,
          },
          { merge: true }
        )
    )
  );

  revalidateCacheTags([
    CACHE_TAGS.CATEGORIES,
    CACHE_TAGS.MASTER_ITEMS,
    CACHE_TAGS.STORES,
    CACHE_TAGS.STORE_ITEMS,
    CACHE_TAGS.CITY_CATALOG,
    CACHE_TAGS.ADMIN_OVERVIEW,
    ...storeDocs.slice(0, 50).map((d) => storeTag(d.id)),
    ...cityIds.map(cityCatalogTag),
  ]);

  return {
    storesUpdated: storeDocs.length,
    categoriesTracked: Object.keys(counts).length,
    citiesUpdated: cityIds,
  };
}
