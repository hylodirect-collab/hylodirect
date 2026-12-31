import { HallsDirectoryClient } from '@/components/halls/HallsDirectoryClient';

export default async function FunctionHallsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <HallsDirectoryClient locale={locale === 'kn' ? 'kn' : 'en'} />;
}
