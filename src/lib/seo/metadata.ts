import type { Metadata } from 'next';
import { getPathname } from '@/i18n/navigation';

export type AppLocale = 'en' | 'kn';

export function normalizeAppLocale(locale: string): AppLocale {
  return locale === 'kn' ? 'kn' : 'en';
}

export function getSiteOrigin(): URL {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const siteUrl = configuredUrl || 'https://hylodirect.vercel.app';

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
  const routePath = path ? `/${path}` : '/';
  const localizedUrl = (targetLocale: AppLocale) =>
    new URL(getPathname({ locale: targetLocale, href: routePath }), siteOrigin);
  const url = localizedUrl(locale);
  const englishUrl = localizedUrl('en');
  const kannadaUrl = localizedUrl('kn');
  const image = new URL(`/${locale}/opengraph-image`, siteOrigin);
  const descriptionText = description.trim();
  const localizedTitle = `${title} | HyloDirect Shiggaon`;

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
      ? 'HyloDirect ಶಿಗ್ಗಾಂವ್ — ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು, ಹೋಟೆಲ್‌ಗಳು ಮತ್ತು ದಿನಸಿ'
      : 'HyloDirect Shiggaon — Local Stores, Hotels & Daily Essentials';
  const description =
    normalizedLocale === 'kn'
      ? 'ಶಿಗ್ಗಾವಿಯ ವಿಶ್ವಾಸಾರ್ಹ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ನೇರವಾಗಿ ಖರೀದಿಸಿ.'
      : 'Shop directly from trusted neighborhood stores in Shiggaon.';
  const siteOrigin = getSiteOrigin();
  const routePath = '/';
  const localizedUrl = (targetLocale: AppLocale) =>
    new URL(getPathname({ locale: targetLocale, href: routePath }), siteOrigin);
  const url = localizedUrl(normalizedLocale);
  const image = new URL(`/${normalizedLocale}/opengraph-image`, siteOrigin);

  return {
    metadataBase: siteOrigin,
    title: {
      default: title,
      template: '%s | HyloDirect Shiggaon',
    },
    description,
    alternates: {
      canonical: url,
      languages: {
        en: localizedUrl('en'),
        kn: localizedUrl('kn'),
        'x-default': localizedUrl('en'),
      },
    },
    openGraph: {
      type: 'website',
      siteName: 'HyloDirect',
      title,
      description,
      url,
      locale: normalizedLocale === 'kn' ? 'kn_IN' : 'en_IN',
      images: [{ url: image, width: 1200, height: 630, alt: 'HyloDirect local market' }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}
