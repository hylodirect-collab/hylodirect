import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createRouteMetadata } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return createRouteMetadata({
    locale,
    path: 'cart',
    title: { en: 'Your Cart', kn: 'ನಿಮ್ಮ ಬುಟ್ಟಿ' },
    description: {
      en: 'Review items selected from your local HyloDirect store.',
      kn: 'ನಿಮ್ಮ ಸ್ಥಳೀಯ HyloDirect ಅಂಗಡಿಯಿಂದ ಆಯ್ಕೆ ಮಾಡಿದ ವಸ್ತುಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
    },
    noIndex: true,
  });
}

export default function CartMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
