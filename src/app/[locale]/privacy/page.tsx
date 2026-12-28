import { permanentRedirect } from 'next/navigation';

export default async function LegacyPrivacyRedirectPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === 'kn' ? 'kn' : 'en';
  permanentRedirect(`/${safeLocale}/privacy-policy`);
}
