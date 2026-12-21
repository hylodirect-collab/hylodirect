import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminLayoutGate } from '@/components/admin/AdminLayoutGate';
import { createRouteMetadata } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return createRouteMetadata({
    locale,
    path: 'admin',
    title: { en: 'Admin Console', kn: 'ನಿರ್ವಾಹಕ ಕನ್ಸೋಲ್' },
    description: {
      en: 'HyloDirect administration portal.',
      kn: 'HyloDirect ನಿರ್ವಾಹಕ ಪೋರ್ಟಲ್.',
    },
    noIndex: true,
  });
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminLayoutGate>{children}</AdminLayoutGate>;
}
