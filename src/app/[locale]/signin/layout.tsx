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
    path: 'signin',
    title: { en: 'Sign In', kn: 'ಲಾಗಿನ್' },
    description: {
      en: 'Sign in to shop and manage your HyloDirect account.',
      kn: 'ಖರೀದಿ ಮಾಡಲು ಮತ್ತು ನಿಮ್ಮ HyloDirect ಖಾತೆಯನ್ನು ನಿರ್ವಹಿಸಲು ಲಾಗಿನ್ ಮಾಡಿ.',
    },
    noIndex: true,
  });
}

export default function SignInMetadataLayout({ children }: { children: ReactNode }) {
  return children;
}
