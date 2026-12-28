import type { MetadataRoute } from 'next';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';
import { getPathname } from '@/i18n/navigation';
import { getSiteOrigin, type AppLocale } from '@/lib/seo/metadata';

export const revalidate = 3600;

const PUBLIC_ROUTES = [
  '/',
  '/stores',
  '/categories',
  '/about',
  '/privacy-policy',
  '/terms-of-service',
  '/delete-account',
  '/partner-terms',
  '/refunds',
  '/help',
  '/how-it-works',
];

function localizedAlternates(route: string): NonNullable<MetadataRoute.Sitemap[number]['alternates']> {
  const origin = getSiteOrigin();
  const urlFor = (locale: AppLocale) =>
    new URL(getPathname({ locale, href: route }), origin).toString();
  const englishUrl = urlFor('en');

  return {
    languages: {
      en: englishUrl,
      kn: urlFor('kn'),
      'x-default': englishUrl,
    },
  };
}

function entry(route: string): MetadataRoute.Sitemap[number] {
  const origin = getSiteOrigin();
  return {
    url: new URL(getPathname({ locale: 'en', href: route }), origin).toString(),
    alternates: localizedAlternates(route),
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const publicEntries = PUBLIC_ROUTES.map(entry);
  const catalog = await getCachedCityCatalog('shiggaon');
  const storeEntries = catalog.stores
    .slice(0, 50)
    .map((store) => entry(`/store/${encodeURIComponent(store.id)}`));
  const productEntries = catalog.items
    .filter((item) => item.id && item.storeId)
    .slice(0, 50)
    .map((item) =>
      entry(
        `/store/${encodeURIComponent(item.storeId)}/product/${encodeURIComponent(item.id)}`
      )
    );

  return [...publicEntries, ...storeEntries, ...productEntries];
}
