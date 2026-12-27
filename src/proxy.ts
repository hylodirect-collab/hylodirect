import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';

const localeMiddleware = createMiddleware(routing);

function resolveRootLocaleFromHeader(acceptLanguage: string | null): {
  locale: 'en' | 'kn';
  ambiguous: boolean;
} {
  if (!acceptLanguage || !acceptLanguage.trim()) {
    return { locale: 'en', ambiguous: true };
  }

  const parts = acceptLanguage
    .split(',')
    .map((entry) => {
      const [rawTag, ...params] = entry.trim().split(';');
      const tag = (rawTag || '').toLowerCase();
      let q = 1;
      for (const p of params) {
        const match = p.trim().match(/^q=([0-9.]+)$/i);
        if (match) {
          const parsed = Number(match[1]);
          if (Number.isFinite(parsed)) q = parsed;
        }
      }
      return { tag, q };
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => b.q - a.q);

  const knEntry = parts.find((p) => p.tag === 'kn' || p.tag.startsWith('kn-'));
  const enEntry = parts.find((p) => p.tag === 'en' || p.tag.startsWith('en-'));

  if (knEntry && enEntry) {
    return {
      locale: knEntry.q >= enEntry.q ? 'kn' : 'en',
      ambiguous: true,
    };
  }
  if (knEntry) return { locale: 'kn', ambiguous: false };
  if (enEntry) return { locale: 'en', ambiguous: false };
  return { locale: 'en', ambiguous: true };
}

export function proxy(request: NextRequest) {
  const preferredLocale = request.cookies.get('NEXT_LOCALE')?.value;

  // Smart root `/` locale resolution (never blocks deep links)
  if (request.nextUrl.pathname === '/') {
    if (preferredLocale === 'en' || preferredLocale === 'kn') {
      const destination = request.nextUrl.clone();
      destination.pathname = `/${preferredLocale}`;
      return NextResponse.redirect(destination);
    }

    const { locale, ambiguous } = resolveRootLocaleFromHeader(
      request.headers.get('accept-language')
    );
    const destination = request.nextUrl.clone();
    destination.pathname = `/${locale}`;
    const response = NextResponse.redirect(destination);
    if (ambiguous) {
      response.cookies.set('hd_lang_prompt', '1', {
        path: '/',
        maxAge: 300,
        sameSite: 'lax',
      });
    }
    return response;
  }

  // Canonicalize legacy seller/partner/signup alias routes -> /vendor or /login
  const aliasRedirect = request.nextUrl.pathname.match(
    /^\/(en|kn)\/(signup|seller|partner|vendor\/(?:login|register|signup))\/?$/
  );
  if (aliasRedirect) {
    const loc = aliasRedirect[1];
    const target = aliasRedirect[2];
    const destination = request.nextUrl.clone();
    const role = request.nextUrl.searchParams.get('role');
    const portal = request.nextUrl.searchParams.get('portal');

    if (
      target === 'signup' &&
      role !== 'vendor' &&
      role !== 'seller' &&
      portal !== 'vendor' &&
      portal !== 'seller'
    ) {
      destination.pathname = `/${loc}/login`;
      destination.searchParams.set('mode', 'signup');
    } else {
      destination.pathname = `/${loc}/vendor`;
      if (target === 'seller' || target === 'partner') {
        if (!destination.searchParams.get('entry')) {
          destination.searchParams.set('entry', 'seller');
        }
      } else if (target === 'vendor/login') {
        destination.searchParams.set('mode', 'signin');
      } else {
        destination.searchParams.set('mode', 'signup');
      }
    }
    return NextResponse.redirect(destination);
  }

  const publicPolicyRoute = /^\/(en|kn)\/account\/(about|terms|privacy|refund|help|contact|faq)\/?$/.test(
    request.nextUrl.pathname
  );

  const protectedRoute = request.nextUrl.pathname.match(
    /^\/(en|kn)\/(account|orders|admin|vendor\/dashboard)(?:\/|$)/
  );
  const hasSessionOrCsrf = Boolean(
    request.cookies.get('hylo_session')?.value || request.cookies.get('hylo_csrf')?.value
  );
  if (protectedRoute && !publicPolicyRoute && !hasSessionOrCsrf) {
    const destination = request.nextUrl.clone();
    destination.pathname =
      protectedRoute[2] === 'vendor/dashboard'
        ? `/${protectedRoute[1]}/vendor`
        : `/${protectedRoute[1]}/login`;
    destination.search = '';
    destination.searchParams.set(
      'next',
      `${request.nextUrl.pathname}${request.nextUrl.search}`
    );
    return NextResponse.redirect(destination);
  }

  return localeMiddleware(request);
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
