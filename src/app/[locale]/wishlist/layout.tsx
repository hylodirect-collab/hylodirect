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
    path: 'wishlist',
    title: { en: 'Wishlist', kn: 'ಇಚ್ಛಾಪಟ್ಟಿ' },
    description: {
      en: 'Keep your favorite products from Shiggaon neighborhood stores in one place.',
      kn: 'ಶಿಗ್ಗಾವಿಯ ನೆರೆಹೊರೆಯ ಅಂಗಡಿಗಳ ನಿಮ್ಮ ಮೆಚ್ಚಿನ ಉತ್ಪನ್ನಗಳನ್ನು ಒಂದೇ ಸ್ಥಳದಲ್ಲಿ ಇರಿಸಿ.',
    },
  });
}

export default function WishlistMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
