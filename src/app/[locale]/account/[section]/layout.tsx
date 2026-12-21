import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createRouteMetadata } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}): Promise<Metadata> {
  const { locale, section } = await params;
  const title = section.replace(/-/g, ' ');
  return createRouteMetadata({
    locale,
    path: `account/${encodeURIComponent(section)}`,
    title: { en: `${title} Account Settings`, kn: 'ಖಾತೆ ಸೆಟ್ಟಿಂಗ್‌ಗಳು' },
    description: {
      en: `Manage your ${title} preferences in your HyloDirect account.`,
      kn: 'ನಿಮ್ಮ HyloDirect ಖಾತೆಯ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ನಿರ್ವಹಿಸಿ.',
    },
  });
}

export default function AccountSectionMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
