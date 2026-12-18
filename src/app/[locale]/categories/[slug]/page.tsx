import type { Metadata } from 'next';
import { CategoriesExplorerView } from '@/components/storefront/CategoriesExplorerView';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const label = decodeURIComponent(slug).replace(/-/g, ' ');
  return {
    title: `${label} | Categories | HyloDirect`,
    description: `Shop ${label} from trusted local neighbourhood stores on HyloDirect.`,
  };
}

export default async function CategorySlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <CategoriesExplorerView initialSlug={decodeURIComponent(slug)} />;
}
