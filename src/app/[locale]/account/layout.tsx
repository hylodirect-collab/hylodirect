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
    path: 'account',
    title: { en: 'My Account', kn: 'ನನ್ನ ಖಾತೆ' },
    description: {
      en: 'Manage your HyloDirect profile and delivery preferences.',
      kn: 'ನಿಮ್ಮ HyloDirect ಪ್ರೊಫೈಲ್ ಮತ್ತು ಡೆಲಿವರಿ ಆಯ್ಕೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ.',
    },
    noIndex: true,
  });
}

export default function AccountMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
