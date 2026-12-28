import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  async redirects() {
    return [
      { source: '/privacy', destination: '/en/privacy-policy', permanent: true },
      { source: '/terms', destination: '/en/terms-of-service', permanent: true },
      { source: '/:locale(en|kn)/privacy', destination: '/:locale/privacy-policy', permanent: true },
      { source: '/:locale(en|kn)/terms', destination: '/:locale/terms-of-service', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          // Explicitly permit WebOTP and Geolocation on first-party origin so
          // proxies/hosting defaults never silently block them.
          { key: 'Permissions-Policy', value: 'otp-credentials=(self), geolocation=(self)' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
        ],
      },
      {
        source: '/manifest.json',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);