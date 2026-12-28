import { permanentRedirect } from 'next/navigation';

export default async function LegacyTermsRedirectPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === 'kn' ? 'kn' : 'en';
  permanentRedirect(`/${safeLocale}/terms-of-service`);
}
