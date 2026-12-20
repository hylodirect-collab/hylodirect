import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';

const localeMiddleware = createMiddleware(routing);

export function proxy(request: NextRequest) {
  const preferredLocale = request.cookies.get('NEXT_LOCALE')?.value;
  if (
    request.nextUrl.pathname === '/' &&
    (preferredLocale === 'en' || preferredLocale === 'kn')
  ) {
    const destination = request.nextUrl.clone();
    destination.pathname = `/${preferredLocale}`;
    return NextResponse.redirect(destination);
  }
  const aliasRedirect = request.nextUrl.pathname.match(
    /^\/(en|kn)\/(signup|seller|vendor\/(?:login|register|signup))\/?$/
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
      if (target === 'seller') {
        destination.searchParams.set('entry', 'seller');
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