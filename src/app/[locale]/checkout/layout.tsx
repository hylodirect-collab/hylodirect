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
    path: 'checkout',
    title: { en: 'Checkout', kn: 'ಚೆಕ್‌ಔಟ್' },
    description: {
      en: 'Review your basket and complete your HyloDirect order.',
      kn: 'ನಿಮ್ಮ ಬುಟ್ಟಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು HyloDirect ಆರ್ಡರ್ ಪೂರ್ಣಗೊಳಿಸಿ.',
    },
    noIndex: true,
  });
}

export default function CheckoutMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
