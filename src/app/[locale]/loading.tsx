'use client';

import { useLocale } from 'next-intl';
import { HyloFullPageLoader } from '@/components/common/HyloLoaders';

export default function Loading() {
  const locale = useLocale() === 'kn' ? 'kn' : 'en';
  return <HyloFullPageLoader locale={locale} operation="app" />;
}
