import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createRouteMetadata } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; storeId: string; itemId: string }>;
}): Promise<Metadata> {
  const { locale, storeId, itemId } = await params;
  return createRouteMetadata({
    locale,
    path: `store/${encodeURIComponent(storeId)}/product/${encodeURIComponent(itemId)}`,
    title: { en: 'Product Details', kn: 'ಉತ್ಪನ್ನದ ವಿವರಗಳು' },
    description: {
      en: 'View product details and availability from a trusted neighborhood store.',
      kn: 'ವಿಶ್ವಾಸಾರ್ಹ ನೆರೆಹೊರೆಯ ಅಂಗಡಿಯ ಉತ್ಪನ್ನದ ವಿವರಗಳು ಮತ್ತು ಲಭ್ಯತೆಯನ್ನು ನೋಡಿ.',
    },
  });
}

export default function ProductMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
