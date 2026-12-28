import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/common/LegalDocumentView';
import { getPublicPolicyMetadata } from '@/lib/seo/policy-metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return getPublicPolicyMetadata(locale, 'terms-of-service');
}

export default async function TermsOfServicePage({
  params,
}: {
  params: Promise<{ locale: 'en' | 'kn' }>;
}) {
  const { locale } = await params;
  return <LegalDocumentPage locale={locale} slug="terms-of-service" />;
}
