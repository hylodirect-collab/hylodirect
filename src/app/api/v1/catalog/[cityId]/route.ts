import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { CategoryConfig } from '@/types/admin';
import {
  CatalogSearchItem,
  CityCatalogBundle,
  PublicStoreSummary,
} from '@/types/inventory';

const getCachedCityCatalog = unstable_cache(
  async (cityId: string): Promise<CityCatalogBundle> => {
    const [citySnap, categoriesSnap, storesSnap, itemsSnap] = await Promise.all([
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
    ]);

    const systemDeliveryFee = citySnap.exists
      ? Number(citySnap.data()?.systemDeliveryFee ?? 25)
      : 25;

    const categories: CategoryConfig[] = categoriesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() } as CategoryConfig))
      .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));

    const categoryMap = new Map<string, CategoryConfig>();
    for (const c of categories) categoryMap.set(c.id, c);

    const stores: PublicStoreSummary[] = [];
    const storeMap = new Map<string, PublicStoreSummary>();

    for (const d of storesSnap.docs) {
      const data = d.data();
      if (data.isPausedForDues) continue;

      const summary: PublicStoreSummary = {
        id: d.id,
        name: data.name ?? { en: 'Local Store', kn: '\u0CB8\u0CCD\u0CA5\u0CB3\u0CC0\u0CAF \u0C85\u0C82\u0C97\u0CA1\u0CBF' },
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
      };

      stores.push(summary);
      storeMap.set(d.id, summary);
    }

    // Sort open stores first, then by subscription searchBoostWeight
    stores.sort((a, b) => {
      if (a.isOpen !== b.isOpen) return Number(b.isOpen) - Number(a.isOpen);
      return b.searchBoostWeight - a.searchBoostWeight;
    });

    const items: CatalogSearchItem[] = [];
    for (const d of itemsSnap.docs) {
      const data = d.data();
      const parentStore = storeMap.get(data.storeId);
      if (!parentStore) continue; // skip items from unapproved or dues-paused stores

      const cat = categoryMap.get(data.categoryId);
      const tokens = Array.isArray(data.searchTokens) ? data.searchTokens.join(' ') : '';

      items.push({
        id: d.id,
        storeId: data.storeId,
        storeNameEn: parentStore.name.en,
        storeNameKn: parentStore.name.kn,
        storeIsOpen: parentStore.isOpen,
        hasOwnDelivery: parentStore.hasOwnDelivery,
        deliveryFee: parentStore.deliveryFee,
        freeDeliveryMinCart: parentStore.freeDeliveryMinCart,
        categoryId: data.categoryId ?? 'general',
        categoryNameEn: cat?.name?.en ?? 'General',
        categoryNameKn: cat?.name?.kn ?? '\u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CCD\u0CAF',
        nameEn: data.name?.en ?? '',
        nameKn: data.name?.kn ?? '',
        unit: data.unit ?? '',
        imageUrl: data.imageUrl ?? '',
        searchTokensText: tokens,
        mrp: Number(data.mrp ?? data.sellingPrice ?? 0),
        sellingPrice: Number(data.sellingPrice ?? 0),
        searchBoostWeight: Number(parentStore.searchBoostWeight ?? 1),
      });
    }

    return {
      cityId,
      systemDeliveryFee,
      generatedAt: new Date().toISOString(),
      stores,
      categories,
      items,
    };
  },
  ['hylodirect-city-catalog'],
  { revalidate: 300 }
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
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    console.error('Catalog API error:', error);
    return NextResponse.json({ error: 'Failed to load city catalog' }, { status: 500 });
  }
}