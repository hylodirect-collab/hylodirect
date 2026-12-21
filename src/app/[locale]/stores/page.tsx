import type { Metadata } from 'next';
import {
  StoresDirectoryClient,
  type StoresDirectoryResponse,
} from '@/components/storefront/StoresDirectoryClient';
import { getCachedDirectoryByCity } from '@/lib/cache/firestore-cache.server';
import { createRouteMetadata } from '@/lib/seo/metadata';

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return createRouteMetadata({
    locale,
    path: 'stores',
    title: { en: 'Neighborhood Stores', kn: 'ನೆರೆಹೊರೆಯ ಅಂಗಡಿಗಳು' },
    description: {
      en: 'Discover verified local stores, check delivery options, and shop directly.',
      kn: 'ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳನ್ನು ಕಂಡುಹಿಡಿದು ನೇರವಾಗಿ ಖರೀದಿಸಿ.',
    },
  });
}

export default async function AllStoresPage() {
  let initialData: StoresDirectoryResponse | null = null;
  try {
    const dir = await getCachedDirectoryByCity('shiggaon');
    const slice = dir.stores.slice(0, 12);
    initialData = {
      cityId: 'shiggaon',
      stores: slice,
      totalCount: dir.stores.length,
      nextCursor: dir.stores.length > 12 ? slice[slice.length - 1]?.id || null : null,
      hasMore: dir.stores.length > 12,
      categories: dir.categories,
    };
  } catch {
    initialData = null;
  }

  return <StoresDirectoryClient initialData={initialData} />;
}
