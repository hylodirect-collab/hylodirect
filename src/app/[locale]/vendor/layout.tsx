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
    path: 'vendor',
    title: { en: 'Seller Portal', kn: 'ಮಾರಾಟಗಾರರ ಪೋರ್ಟಲ್' },
    description: {
      en: 'HyloDirect seller and store management portal.',
      kn: 'HyloDirect ಮಾರಾಟಗಾರ ಮತ್ತು ಅಂಗಡಿ ನಿರ್ವಹಣಾ ಪೋರ್ಟಲ್.',
    },
    noIndex: true,
  });
}

export default function VendorPortalLayout({ children }: { children: ReactNode }) {
  return children;
}
