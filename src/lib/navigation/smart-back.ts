import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  getLocaleFromPath,
  getWorkspaceHomePath,
  popPreviousWorkspaceRoute,
  readStoredWorkspace,
  resolveWorkspaceFromPath,
} from '@/lib/navigation/workspace';

export function navigateSmartBack(
  router: AppRouterInstance,
  fallbackHref?: string
): void {
  if (typeof window !== 'undefined') {
    const currentPath = window.location.pathname;
    const currentFull = `${currentPath}${window.location.search}`;
    const locale = getLocaleFromPath(currentPath);
    const activeWs = resolveWorkspaceFromPath(currentPath, readStoredWorkspace());
    const workspaceHome = getWorkspaceHomePath(activeWs, locale);

    const prevInWorkspace = popPreviousWorkspaceRoute(activeWs, currentFull);
    if (prevInWorkspace && prevInWorkspace !== currentFull) {
      router.push(prevInWorkspace);
      return;
    }

    // Never fall back to /account; fall back to same workspace's home or explicit non-account fallback
    const safeFallback =
      fallbackHref && !/\/(?:en|kn)\/account\/?$/.test(fallbackHref)
        ? fallbackHref
        : workspaceHome;
    router.push(safeFallback);
    return;
  }

  router.push(fallbackHref || '/en');
}
