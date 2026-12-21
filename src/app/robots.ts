import type { MetadataRoute } from 'next';
import { getSiteOrigin } from '@/lib/seo/metadata';

const PRIVATE_PATHS = [
  '/admin',
  '/vendor',
  '/seller',
  '/account',
  '/orders',
  '/checkout',
  '/login',
  '/signin',
];

export default function robots(): MetadataRoute.Robots {
  const localizedPrivatePaths = PRIVATE_PATHS.flatMap((path) => [
    `/en${path}`,
    `/kn${path}`,
  ]);

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', ...localizedPrivatePaths],
    },
    sitemap: new URL('/sitemap.xml', getSiteOrigin()).toString(),
  };
}
