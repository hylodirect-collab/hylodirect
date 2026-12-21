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
    path: 'account/addresses',
    title: { en: 'Saved Addresses', kn: 'ಉಳಿಸಿದ ವಿಳಾಸಗಳು' },
    description: {
      en: 'Manage saved delivery addresses for your HyloDirect orders.',
      kn: 'ನಿಮ್ಮ HyloDirect ಆರ್ಡರ್‌ಗಳಿಗಾಗಿ ಉಳಿಸಿದ ಡೆಲಿವರಿ ವಿಳಾಸಗಳನ್ನು ನಿರ್ವಹಿಸಿ.',
    },
  });
}

export default function AddressesMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
