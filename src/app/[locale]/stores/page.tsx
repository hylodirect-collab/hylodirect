import type { Metadata } from 'next';
import {
  StoresDirectoryClient,
  type StoresDirectoryResponse,
} from '@/components/storefront/StoresDirectoryClient';
import { getCachedDirectoryByCity } from '@/lib/cache/firestore-cache.server';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'All Neighbourhood Shops | HyloDirect',
  description:
    'Discover verified local neighbourhood stores, check live status and delivery options, and shop directly with HyloDirect.',
};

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
