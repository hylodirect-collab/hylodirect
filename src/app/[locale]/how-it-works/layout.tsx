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
    path: 'how-it-works',
    title: { en: 'How HyloDirect Works', kn: 'HyloDirect ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ' },
    description: {
      en: 'Learn how to shop local stores and pay after your order is accepted.',
      kn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ಖರೀದಿಸುವ ಮತ್ತು ಆರ್ಡರ್ ಸ್ವೀಕರಿಸಿದ ನಂತರ ಪಾವತಿಸುವ ವಿಧಾನ ತಿಳಿಯಿರಿ.',
    },
  });
}

export default function HowItWorksMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
