import { getInitialStorefrontPayload } from '@/lib/cache/storefront.server';
import StorefrontClient from './StorefrontClient';

export default async function StorefrontPage({
  params,
}: {
  params: Promise<{ locale: string; storeId: string }>;
}) {
  const { storeId } = await params;
  const initialData = await getInitialStorefrontPayload(storeId).catch(() => null);
  return <StorefrontClient initialData={initialData} />;
}
