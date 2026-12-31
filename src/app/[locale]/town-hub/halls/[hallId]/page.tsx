import { HallDetailClient } from '@/components/halls/HallDetailClient';

export default async function FunctionHallDetailPage({
  params,
}: {
  params: Promise<{ locale: string; hallId: string }>;
}) {
  const { locale, hallId } = await params;
  return (
    <HallDetailClient
      locale={locale === 'kn' ? 'kn' : 'en'}
      hallId={hallId}
    />
  );
}
