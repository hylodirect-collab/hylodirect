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
    path: 'partner',
    title: { en: 'Become a HyloDirect Partner', kn: 'HyloDirect ಪಾಲುದಾರರಾಗಿ' },
    description: {
      en: 'Bring your neighborhood store online with HyloDirect.',
      kn: 'HyloDirect ಮೂಲಕ ನಿಮ್ಮ ನೆರೆಹೊರೆಯ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತಂದುಕೊಳ್ಳಿ.',
    },
  });
}

export default function PartnerMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
