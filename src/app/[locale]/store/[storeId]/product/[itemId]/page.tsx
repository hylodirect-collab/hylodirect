import { getInitialStoreProductPayload } from '@/lib/cache/storefront.server';
import ProductDetailClient from './ProductDetailClient';

export default async function ProductPage({
  params,
}: {
  params: Promise<{ locale: string; storeId: string; itemId: string }>;
}) {
  const { storeId, itemId } = await params;
  const initialData = await getInitialStoreProductPayload(storeId, itemId).catch(() => null);
  return <ProductDetailClient initialData={initialData} />;
}
