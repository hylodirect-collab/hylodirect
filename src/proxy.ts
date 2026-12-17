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
  const protectedRoute = request.nextUrl.pathname.match(
    /^\/(en|kn)\/(account|orders|admin|vendor)(?:\/|$)/
  );
  if (protectedRoute && !request.cookies.get('hylo_session')?.value) {
    const destination = request.nextUrl.clone();
    destination.pathname = `/${protectedRoute[1]}/login`;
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