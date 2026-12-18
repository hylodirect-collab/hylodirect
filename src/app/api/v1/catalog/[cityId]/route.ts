import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { computeRealItemBadges, mergeMerchandisingConfig } from '@/lib/merchandising/defaults';
import {
  resolveServerCategoryImage,
  resolveServerProductImage,
} from '@/lib/media/product-images.server';
import { CategoryConfig } from '@/types/admin';
import {
  CatalogSearchItem,
  CityCatalogBundle,
  PublicStoreSummary,
} from '@/types/inventory';

const SALES_STATUSES = new Set([
  'ACCEPTED',
  'PAID',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]);

const getCachedCityCatalog = unstable_cache(
  async (cityId: string): Promise<CityCatalogBundle> => {
    const [
      citySnap,
      categoriesSnap,
      storesSnap,
      itemsSnap,
      ordersSnap,
      reviewsSnap,
      metricsSnap,
      merchSnap,
      configMetaSnap,
    ] = await Promise.all([
      adminDb.collection('cities').doc(cityId).get(),
      adminDb.collection('categories').where('isActive', '==', true).get(),
      adminDb
        .collection('stores')
        .where('cityId', '==', cityId)
        .where('isApproved', '==', true)
        .get(),
      adminDb
        .collection('store_items')
        .where('cityId', '==', cityId)
        .where('isAvailable', '==', true)
        .get(),
      adminDb
        .collection('orders')
        .where('cityId', '==', cityId)
        .limit(400)
        .get(),
      adminDb
        .collection('product_reviews')
        .where('status', '==', 'approved')
        .limit(500)
        .get(),
      adminDb.collection('product_metrics').limit(1000).get(),
      adminDb.collection('platform_settings').doc('storefront_merchandising').get(),
      adminDb.collection('platform_settings').doc('public_config_meta').get(),
    ]);

    const nowMs = Date.now();
    const recentCutoffMs = nowMs - 14 * 24 * 60 * 60 * 1000;
    const merchandising = mergeMerchandisingConfig(
      merchSnap.exists ? (merchSnap.data() as Record<string, unknown>) : null
    );

    const systemDeliveryFee = citySnap.exists
      ? Number(citySnap.data()?.systemDeliveryFee ?? 25)
      : 25;

    const categories: CategoryConfig[] = categoriesSnap.docs
      .filter((d) => d.get('isDeleted') !== true)
      .map((d) => {
        const raw = d.data() as Omit<CategoryConfig, 'id'>;
        return {
          id: d.id,
          ...raw,
          imageUrl: resolveServerCategoryImage(d.id, raw.imageUrl),
        } as CategoryConfig;
      })
      .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));

    const categoryMap = new Map<string, CategoryConfig>();
    for (const c of categories) categoryMap.set(c.id, c);

    // Aggregate real order sales & recent 14-day sales velocity
    const salesByItem = new Map<string, number>();
    const recentSalesByItem = new Map<string, number>();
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
        salesByItem.set(sid, (salesByItem.get(sid) || 0) + qty);
        if (isRecent) {
          recentSalesByItem.set(sid, (recentSalesByItem.get(sid) || 0) + qty);
        }
      }
    }

    // Aggregate real approved ratings
    const ratingAgg = new Map<string, { sum: number; count: number }>();
    for (const revDoc of reviewsSnap.docs) {
      const sid = String(revDoc.get('storeItemId') || '');
      const rating = Number(revDoc.get('rating') || 0);
      if (!sid || rating < 1 || rating > 5) continue;
      const prev = ratingAgg.get(sid) || { sum: 0, count: 0 };
      ratingAgg.set(sid, { sum: prev.sum + rating, count: prev.count + 1 });
    }

    // Aggregate real view & add-to-cart telemetry
    const metricsMap = new Map<string, { viewCount: number; cartAddCount: number }>();
    for (const mDoc of metricsSnap.docs) {
      metricsMap.set(mDoc.id, {
        viewCount: Number(mDoc.get('viewCount') || 0),
        cartAddCount: Number(mDoc.get('cartAddCount') || 0),
      });
    }

    const stores: PublicStoreSummary[] = [];
    const storeMap = new Map<string, PublicStoreSummary>();

    for (const d of storesSnap.docs) {
      const data = d.data();
      if (data.isDeleted === true || data.isPausedForDues || data.isActive === false) continue;

      const summary: PublicStoreSummary = {
        id: d.id,
        name: data.name ?? { en: 'Local Store', kn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' },
        phone: data.phone ?? '',
        cityId: data.cityId ?? cityId,
        pincodes: data.pincodes ?? [],
        isOpen: Boolean(data.isOpen),
        closedNote: data.closedNote ?? '',
        hasOwnDelivery: Boolean(data.hasOwnDelivery),
        deliveryFee: Number(data.deliveryFee ?? 0),
        freeDeliveryMinCart: Number(data.freeDeliveryMinCart ?? 0),
        minOrderValue: Number(data.minOrderValue ?? 0),
        selfPickupEnabled: data.selfPickupEnabled !== false,
        pickupPrepMinutes: Number(data.pickupPrepMinutes ?? 15),
        systemDeliveryEnabled: Boolean(data.systemDeliveryEnabled),
        searchBoostWeight: Number(data.searchBoostWeight ?? 1),
        addressLine: data.place?.addressLine ?? '',
        landmark: data.place?.landmark ?? '',
        openingHours: data.place?.openingHours ?? '',
        itemCount: 0,
        maxDiscountPercent: 0,
        topCategoryIds: [],
      };

      stores.push(summary);
      storeMap.set(d.id, summary);
    }

    stores.sort((a, b) => {
      if (a.isOpen !== b.isOpen) return Number(b.isOpen) - Number(a.isOpen);
      return b.searchBoostWeight - a.searchBoostWeight;
    });

    const storeCategoryTracker = new Map<string, Map<string, number>>();
    const items: CatalogSearchItem[] = [];

    for (const d of itemsSnap.docs) {
      const data = d.data();
      if (data.isDeleted === true) continue;
      const itemStatus = typeof data.status === 'string' ? data.status : '';
      if (itemStatus && itemStatus !== 'APPROVED') continue;
      const parentStore = storeMap.get(data.storeId);
      if (!parentStore) continue;

      const cat = categoryMap.get(data.categoryId);
      // Hide products whose assigned category has been deleted/disabled so Trash & Restore cleanly controls visibility
      if (data.categoryId && !cat && categories.length > 0) continue;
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

      items.push({
        id: d.id,
        storeId: data.storeId,
        masterItemId: typeof data.masterItemId === 'string' ? data.masterItemId : undefined,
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
    }

    for (const store of stores) {
      const catCounts = storeCategoryTracker.get(store.id);
      if (catCounts) {
        store.topCategoryIds = [...catCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([id]) => id);
      }
    }

    return {
      cityId,
      systemDeliveryFee,
      configVersion: configMetaSnap.exists ? String(configMetaSnap.data()?.version || '1') : '1',
      generatedAt: new Date().toISOString(),
      stores,
      categories,
      items,
      merchandising,
    };
  },
  ['hylodirect-city-catalog'],
  { revalidate: 15 }
);

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ cityId: string }> }
) {
  try {
    const { cityId } = await params;
    const cleanCityId = cityId.trim().toLowerCase();
    const bundle = await getCachedCityCatalog(cleanCityId);

    return NextResponse.json(bundle, {
      headers: {
        'Cache-Control': 'public, max-age=5, s-maxage=15, must-revalidate',
      },
    });
  } catch (error) {
    console.error('Catalog API error:', error);
    return NextResponse.json({ error: 'Failed to load city catalog' }, { status: 500 });
  }
}
