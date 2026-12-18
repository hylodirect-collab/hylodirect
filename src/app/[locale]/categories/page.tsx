import type { Metadata } from 'next';
import { CategoriesExplorerView } from '@/components/storefront/CategoriesExplorerView';

export const metadata: Metadata = {
  title: 'All Categories | HyloDirect',
  description: 'Browse all local grocery and essential product categories from verified neighbourhood stores.',
};

export default function CategoriesPage() {
  return <CategoriesExplorerView initialSlug="all" />;
}
