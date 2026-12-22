import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';

export function navigateSmartBack(router: AppRouterInstance, fallbackHref: string): void {
  if (typeof window !== 'undefined' && window.history.length > 1 && document.referrer) {
    try {
      const refUrl = new URL(document.referrer);
      const isSameOrigin = refUrl.origin === window.location.origin;
      const isAuthRef = /\/(?:en|kn)\/(?:login|signin|signup)\/?$/.test(refUrl.pathname);
      const isSamePage =
        refUrl.pathname === window.location.pathname &&
        refUrl.search === window.location.search;
      if (isSameOrigin && !isAuthRef && !isSamePage) {
        router.back();
        return;
      }
    } catch {
      // Invalid referrer URL: fall through to explicit parent route
    }
  }
  router.push(fallbackHref);
}
