import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createRouteMetadata } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; storeId: string }>;
}): Promise<Metadata> {
  const { locale, storeId } = await params;
  return createRouteMetadata({
    locale,
    path: `store/${encodeURIComponent(storeId)}`,
    title: { en: 'Neighborhood Store', kn: 'ನೆರೆಹೊರೆಯ ಅಂಗಡಿ' },
    description: {
      en: 'Browse products and delivery options from this verified Shiggaon store.',
      kn: 'ಈ ಪರಿಶೀಲಿತ ಶಿಗ್ಗಾವಿ ಅಂಗಡಿಯ ಉತ್ಪನ್ನಗಳು ಮತ್ತು ಡೆಲಿವರಿ ಆಯ್ಕೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ.',
    },
  });
}

export default function StoreMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
