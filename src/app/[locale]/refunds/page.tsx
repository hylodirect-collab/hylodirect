import type { Metadata } from 'next';
import { PublicPolicyPage } from '@/components/common/PublicPolicyPage';
import { getPublicPolicyMetadata } from '@/lib/seo/policy-metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return getPublicPolicyMetadata(locale, 'refunds');
}

export default async function RefundsPage({
  params,
}: {
  params: Promise<{ locale: 'en' | 'kn' }>;
}) {
  const { locale } = await params;
  return <PublicPolicyPage locale={locale} route="refunds" />;
}
