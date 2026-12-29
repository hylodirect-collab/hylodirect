import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HomeStorefrontClient } from '@/components/storefront/HomeStorefrontClient';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';
import { getCachedCities } from '@/lib/cache/firestore-cache.server';
import { getCachedPublicOfferCards } from '@/lib/offers/public-offers.server';
import { createRouteMetadata } from '@/lib/seo/metadata';

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return createRouteMetadata({
    locale,
    path: '',
    title: {
      en: 'Local Market, Direct to Home',
      kn: 'ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ, ಮನೆಗೆ ನೇರವಾಗಿ',
    },
    description: {
      en: 'Shop groceries and daily essentials from trusted neighborhood stores in your town.',
      kn: 'ನಿಮ್ಮ ಊರಿನ ವಿಶ್ವಾಸಾರ್ಹ ನೆರೆಹೊರೆಯ ಅಂಗಡಿಗಳಿಂದ ದಿನಸಿ ಮತ್ತು ಅಗತ್ಯ ವಸ್ತುಗಳನ್ನು ಖರೀದಿಸಿ.',
    },
  });
}

export default async function CustomerMarketHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale = rawLocale === 'kn' ? 'kn' : 'en';

  const cities = await getCachedCities().catch(() => []);
  const firstActiveCity = cities.find((c) => c.isActive !== false) || null;
  const defaultCityId = firstActiveCity?.id || '';
  const defaultPincode =
    Array.isArray(firstActiveCity?.pincodes) && typeof firstActiveCity.pincodes[0] === 'string'
      ? firstActiveCity.pincodes[0]
      : '';

  const [bundleRes, offersRes] = defaultCityId
    ? await Promise.allSettled([
        getCachedCityCatalog(defaultCityId),
        getCachedPublicOfferCards({
          audience: 'customer',
          placement: 'customer_landing_carousel',
          pincode: defaultPincode,
          locale,
        }),
      ])
    : [
        { status: 'fulfilled' as const, value: null },
        { status: 'fulfilled' as const, value: [] },
      ];

  const initialBundle = bundleRes.status === 'fulfilled' ? bundleRes.value : null;
  const initialOffers = offersRes.status === 'fulfilled' ? offersRes.value : [];

  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <HomeStorefrontClient initialBundle={initialBundle} initialOffers={initialOffers} />
    </Suspense>
  );
}
