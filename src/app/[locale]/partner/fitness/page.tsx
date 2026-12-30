import { GymOwnerPortalClient } from '@/components/fitness/GymOwnerPortalClient';

export default async function PartnerFitnessPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <GymOwnerPortalClient locale={locale === 'kn' ? 'kn' : 'en'} />;
}
