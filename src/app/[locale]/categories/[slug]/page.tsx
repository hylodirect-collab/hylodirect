import type { Metadata } from 'next';
import { consolidateCatalogItems } from '@/lib/catalog/consolidateCatalogItems';
import {
  CategoriesExplorerView,
  type CategoriesApiResponse,
} from '@/components/storefront/CategoriesExplorerView';
import { getCachedDirectoryByCity } from '@/lib/cache/firestore-cache.server';
import { createRouteMetadata } from '@/lib/seo/metadata';

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const label = decodeURIComponent(slug).replace(/-/g, ' ');
  return createRouteMetadata({
    locale,
    path: `categories/${encodeURIComponent(slug)}`,
    title: {
      en: `${label} Categories`,
      kn: `${label} ವರ್ಗಗಳು`,
    },
    description: {
      en: `Shop ${label} from trusted local neighborhood stores.`,
      kn: `ವಿಶ್ವಾಸಾರ್ಹ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ${label} ಉತ್ಪನ್ನಗಳನ್ನು ಖರೀದಿಸಿ.`,
    },
  });
}

export default async function CategorySlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cleanSlug = decodeURIComponent(slug).trim().toLowerCase();

  let initialData: CategoriesApiResponse | null = null;
  try {
    const dir = await getCachedDirectoryByCity('shiggaon');
    const activeCat = dir.categories.find((c) => c.id.toLowerCase() === cleanSlug) || null;
    const consolidated = consolidateCatalogItems(dir.items);
    const filtered = consolidated
      .filter((i) => i.categoryId.toLowerCase() === cleanSlug)
      .sort(
        (a, b) =>
          Number(b.storeIsOpen) - Number(a.storeIsOpen) ||
          b.discountPercent - a.discountPercent ||
          a.sellingPrice - b.sellingPrice
      );
    const slice = filtered.slice(0, 24);
    initialData = {
      cityId: 'shiggaon',
      categories: dir.categories,
      activeCategory: activeCat,
      items: slice,
      totalCount: filtered.length,
      nextCursor: filtered.length > 24 ? slice[slice.length - 1]?.id || null : null,
      hasMore: filtered.length > 24,
      storesCount: dir.stores.length,
    };
  } catch {
    initialData = null;
  }

  return <CategoriesExplorerView initialSlug={cleanSlug} initialData={initialData} />;
}
