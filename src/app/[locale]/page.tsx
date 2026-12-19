import { Suspense } from 'react';
import { HomeStorefrontClient } from '@/components/storefront/HomeStorefrontClient';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';
import { getCachedPublicOfferCards } from '@/lib/offers/public-offers.server';

export const revalidate = 300;

export default async function CustomerMarketHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale = rawLocale === 'kn' ? 'kn' : 'en';

  const [bundleRes, offersRes] = await Promise.allSettled([
    getCachedCityCatalog('shiggaon'),
    getCachedPublicOfferCards({
      audience: 'customer',
      placement: 'customer_landing_carousel',
      pincode: '581205',
      locale,
    }),
  ]);

  const initialBundle = bundleRes.status === 'fulfilled' ? bundleRes.value : null;
  const initialOffers = offersRes.status === 'fulfilled' ? offersRes.value : [];

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F7FB]" />}>
      <HomeStorefrontClient initialBundle={initialBundle} initialOffers={initialOffers} />
    </Suspense>
  );
}
