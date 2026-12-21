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
    path: 'orders',
    title: { en: 'My Orders', kn: 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' },
    description: {
      en: 'Track your HyloDirect orders, pickup details, and delivery status.',
      kn: 'ನಿಮ್ಮ HyloDirect ಆರ್ಡರ್‌ಗಳು, ಪಿಕಪ್ ವಿವರಗಳು ಮತ್ತು ಡೆಲಿವರಿ ಸ್ಥಿತಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.',
    },
    noIndex: true,
  });
}

export default function OrdersMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
