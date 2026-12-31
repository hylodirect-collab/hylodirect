import { HallOwnerConsoleClient } from '@/components/halls/HallOwnerConsoleClient';

export default async function VendorHallsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <HallOwnerConsoleClient locale={locale === 'kn' ? 'kn' : 'en'} />;
}
