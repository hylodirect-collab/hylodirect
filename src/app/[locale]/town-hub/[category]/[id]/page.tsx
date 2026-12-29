import { TownHubDetailClient } from '@/components/town-hub/TownHubDetailClient';

export default async function TownHubDetailPage({
  params,
}: {
  params: Promise<{ locale: string; category: string; id: string }>;
}) {
  const { locale, category, id } = await params;
  return (
    <TownHubDetailClient
      locale={locale === 'kn' ? 'kn' : 'en'}
      category={category}
      id={id}
    />
  );
}
