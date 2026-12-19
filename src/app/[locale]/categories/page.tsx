import type { Metadata } from 'next';
import { consolidateCatalogItems } from '@/lib/catalog/consolidateCatalogItems';
import {
  CategoriesExplorerView,
  type CategoriesApiResponse,
} from '@/components/storefront/CategoriesExplorerView';
import { getCachedDirectoryByCity } from '@/lib/cache/firestore-cache.server';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'All Categories | HyloDirect',
  description: 'Browse all local grocery and essential product categories from verified neighbourhood stores.',
};

export default async function CategoriesPage() {
  let initialData: CategoriesApiResponse | null = null;
  try {
    const dir = await getCachedDirectoryByCity('shiggaon');
    const consolidated = consolidateCatalogItems(dir.items);
    const sorted = [...consolidated].sort(
      (a, b) =>
        Number(b.storeIsOpen) - Number(a.storeIsOpen) ||
        b.discountPercent - a.discountPercent ||
        a.sellingPrice - b.sellingPrice
    );
    const slice = sorted.slice(0, 24);
    initialData = {
      cityId: 'shiggaon',
      categories: dir.categories,
      activeCategory: null,
      items: slice,
      totalCount: sorted.length,
      nextCursor: sorted.length > 24 ? slice[slice.length - 1]?.id || null : null,
      hasMore: sorted.length > 24,
      storesCount: dir.stores.length,
    };
  } catch {
    initialData = null;
  }

  return <CategoriesExplorerView initialSlug="all" initialData={initialData} />;
}
