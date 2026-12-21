import type { AppLocale } from '@/lib/seo/metadata';

const SAFE_ORIGIN = 'https://hylodirect.invalid';

export function getSafeReturnPath(rawPath: string | null, locale: AppLocale): string | null {
  if (
    !rawPath ||
    rawPath.trim() !== rawPath ||
    !rawPath.startsWith('/') ||
    rawPath.startsWith('//') ||
    rawPath.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(rawPath)
  ) {
    return null;
  }

  const rawPathname = rawPath.split(/[?#]/, 1)[0];
  let decodedPathname = rawPathname;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (/%(?:2f|5c|0[0-9a-f]|7f)/i.test(decodedPathname)) return null;
    try {
      const nextPathname = decodeURIComponent(decodedPathname);
      if (nextPathname === decodedPathname) break;
      decodedPathname = nextPathname;
    } catch {
      return null;
    }
    if (
      decodedPathname.startsWith('//') ||
      decodedPathname.includes('\\') ||
      /[\u0000-\u001f\u007f]/.test(decodedPathname)
    ) {
      return null;
    }
  }

  try {
    const destination = new URL(rawPath, SAFE_ORIGIN);
    const localeRoot = `/${locale}`;
    const isSameLocale =
      destination.pathname === localeRoot || destination.pathname.startsWith(`${localeRoot}/`);
    const isAuthRoute = [`${localeRoot}/login`, `${localeRoot}/signin`].some(
      (path) => destination.pathname === path || destination.pathname === `${path}/`
    );

    if (destination.origin !== SAFE_ORIGIN || !isSameLocale || isAuthRoute) return null;
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return null;
  }
}

export function createSignInHref(locale: AppLocale, returnTo: string): string {
  return `/${locale}/signin?returnTo=${encodeURIComponent(returnTo)}`;
}
