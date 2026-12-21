import type { Metadata } from 'next';

export type AppLocale = 'en' | 'kn';

export function normalizeAppLocale(locale: string): AppLocale {
  return locale === 'kn' ? 'kn' : 'en';
}

export function getSiteOrigin(): URL {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const deploymentHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  const siteUrl =
    configuredUrl ||
    (deploymentHost ? `https://${deploymentHost}` : 'http://localhost:3000');

  return new URL(new URL(siteUrl).origin);
}

export function createRouteMetadata({
  locale: rawLocale,
  path,
  title: titleCopy,
  description: descriptionCopy,
  noIndex = false,
}: {
  locale: string;
  path: string;
  title: Partial<Record<AppLocale, string>>;
  description: Partial<Record<AppLocale, string>>;
  noIndex?: boolean;
}): Metadata {
  const locale = normalizeAppLocale(rawLocale);
  const siteOrigin = getSiteOrigin();
  const title = titleCopy[locale] || titleCopy.en || 'HyloDirect';
  const description =
    descriptionCopy[locale] ||
    descriptionCopy.en ||
    'Shop from trusted neighborhood stores in Shiggaon.';
  const routePath = path ? `/${locale}/${path}` : `/${locale}`;
  const url = new URL(routePath, siteOrigin);
  const englishUrl = new URL(path ? `/en/${path}` : '/en', siteOrigin);
  const kannadaUrl = new URL(path ? `/kn/${path}` : '/kn', siteOrigin);
  const image = new URL(`/${locale}/opengraph-image`, siteOrigin);
  const descriptionText = description.trim();
  const localizedTitle = `${title} | HyloDirect`;

  return {
    title,
    description: descriptionText,
    alternates: {
      canonical: url,
      languages: {
        en: englishUrl,
        kn: kannadaUrl,
        'x-default': englishUrl,
      },
    },
    openGraph: {
      type: 'website',
      siteName: 'HyloDirect',
      title: localizedTitle,
      description: descriptionText,
      url,
      locale: locale === 'kn' ? 'kn_IN' : 'en_IN',
      images: [{ url: image, width: 1200, height: 630, alt: 'HyloDirect local market' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: localizedTitle,
      description: descriptionText,
      images: [image],
    },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

export function createLocaleMetadata(locale: string): Metadata {
  const normalizedLocale = normalizeAppLocale(locale);
  const title =
    normalizedLocale === 'kn'
      ? 'ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ — ಮನೆಗೆ ನೇರವಾಗಿ'
      : 'Local Market — Direct to Home';
  const description =
    normalizedLocale === 'kn'
      ? 'ಶಿಗ್ಗಾವಿಯ ವಿಶ್ವಾಸಾರ್ಹ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ನೇರವಾಗಿ ಖರೀದಿಸಿ.'
      : 'Shop directly from trusted neighborhood stores in Shiggaon.';
  const siteOrigin = getSiteOrigin();
  const url = new URL(`/${normalizedLocale}`, siteOrigin);
  const image = new URL(`/${normalizedLocale}/opengraph-image`, siteOrigin);

  return {
    metadataBase: siteOrigin,
    title: {
      default: `${title} | HyloDirect`,
      template: '%s | HyloDirect',
    },
    description,
    alternates: {
      canonical: url,
      languages: {
        en: new URL('/en', siteOrigin),
        kn: new URL('/kn', siteOrigin),
        'x-default': new URL('/en', siteOrigin),
      },
    },
    openGraph: {
      type: 'website',
      siteName: 'HyloDirect',
      title: `${title} | HyloDirect`,
      description,
      url,
      locale: normalizedLocale === 'kn' ? 'kn_IN' : 'en_IN',
      images: [{ url: image, width: 1200, height: 630, alt: 'HyloDirect local market' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | HyloDirect`,
      description,
      images: [image],
    },
  };
}
