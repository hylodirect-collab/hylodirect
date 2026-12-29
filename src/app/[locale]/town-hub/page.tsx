import { TownHubFeedClient } from '@/components/town-hub/TownHubFeedClient';

export default async function TownHubPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <TownHubFeedClient locale={locale === 'kn' ? 'kn' : 'en'} />;
}
