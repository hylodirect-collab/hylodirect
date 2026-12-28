export type ActiveWorkspace = 'customer' | 'seller' | 'admin';

const ACTIVE_WS_KEY = 'hylo:active-workspace:v1';
const LAST_WS_LOCAL_KEY = 'hd_last_workspace_v1';
const WS_HISTORY_PREFIX = 'hylo:ws-history:v1:';
const MAX_HISTORY = 24;

export function getLocaleFromPath(pathname: string): 'en' | 'kn' {
  return pathname.startsWith('/kn') ? 'kn' : 'en';
}

export function getWorkspaceHomePath(
  workspace: ActiveWorkspace,
  locale: 'en' | 'kn' = 'en'
): string {
  if (workspace === 'seller') return `/${locale}/vendor/dashboard`;
  if (workspace === 'admin') return `/${locale}/admin`;
  return `/${locale}`;
}

export function resolveWorkspaceFromPath(
  pathname: string,
  currentWorkspace?: ActiveWorkspace | null
): ActiveWorkspace {
  const clean = pathname.replace(/^\/(en|kn)(?=\/|$)/, '') || '/';
  if (clean.startsWith('/vendor') || clean.startsWith('/seller')) return 'seller';
  if (clean.startsWith('/admin')) return 'admin';
  // Shared utility / account routes preserve the caller's active workspace when coming from seller/admin
  if (
    currentWorkspace &&
    (clean === '/account' ||
      clean.startsWith('/account/') ||
      clean === '/help' ||
      clean === '/about' ||
      clean === '/faq' ||
      clean === '/contact' ||
      clean === '/privacy' ||
      clean === '/terms' ||
      clean === '/refund')
  ) {
    return currentWorkspace;
  }
  return 'customer';
}

export function isWorkspaceHomePath(
  pathname: string,
  workspace: ActiveWorkspace
): boolean {
  const clean = (pathname.replace(/^\/(en|kn)(?=\/|$)/, '') || '/').replace(/\/+$/, '') || '/';
  if (workspace === 'seller') return clean === '/vendor/dashboard';
  if (workspace === 'admin') return clean === '/admin';
  return clean === '/';
}

/**
 * Strict portal-root check that also inspects query params so nested Admin tabs/sub-views
 * (e.g. /en/admin?tab=more&view=settings) or filtered Customer home links never arm the
 * "Press back again to exit" toast prematurely.
 */
export function isAtPortalRoot(
  pathname: string,
  search: string,
  workspace: ActiveWorkspace
): boolean {
  if (!isWorkspaceHomePath(pathname, workspace)) return false;
  const sp = new URLSearchParams(search || '');
  if (workspace === 'admin') {
    const tab = sp.get('tab');
    const view = sp.get('view');
    return (!tab || tab === 'home') && !view;
  }
  if (workspace === 'seller') {
    const tab = sp.get('tab');
    const view = sp.get('view');
    const section = sp.get('section');
    return (
      (!tab || tab === 'home' || tab === 'overview') &&
      (!view || view === 'overview') &&
      !section
    );
  }
  // Customer home: avoid exit guard on deep-link search/category/store queries
  for (const key of ['q', 'category', 'store', 'vertical', 'offer']) {
    if (sp.get(key)) return false;
  }
  return true;
}

export function readStoredWorkspace(): ActiveWorkspace | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(ACTIVE_WS_KEY);
    if (val === 'customer' || val === 'seller' || val === 'admin') return val;
  } catch {
    // ignore storage failures
  }
  try {
    const persisted = window.localStorage.getItem(LAST_WS_LOCAL_KEY);
    if (persisted === 'customer' || persisted === 'seller' || persisted === 'admin') return persisted;
  } catch {
    // ignore storage failures
  }
  return null;
}

export function writeStoredWorkspace(workspace: ActiveWorkspace): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ACTIVE_WS_KEY, workspace);
  } catch {
    // ignore
  }
  try {
    window.localStorage.setItem(LAST_WS_LOCAL_KEY, workspace);
  } catch {
    // ignore
  }
}

export function readWorkspaceHistory(workspace: ActiveWorkspace): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(`${WS_HISTORY_PREFIX}${workspace}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.startsWith('/'))
      : [];
  } catch {
    return [];
  }
}

function writeWorkspaceHistory(workspace: ActiveWorkspace, list: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      `${WS_HISTORY_PREFIX}${workspace}`,
      JSON.stringify(list.slice(-MAX_HISTORY))
    );
  } catch {
    // ignore
  }
}

export function pushWorkspaceRoute(workspace: ActiveWorkspace, fullPath: string): void {
  if (typeof window === 'undefined' || !fullPath.startsWith('/')) return;
  // Never store auth/login routes in back stack
  if (/^\/(en|kn)\/(login|signin|signup|vendor\/login|vendor\/register|vendor\/signup)(\/|\?|$)/.test(fullPath)) {
    return;
  }
  const current = readWorkspaceHistory(workspace);
  const last = current[current.length - 1];
  if (last === fullPath) return;
  // If user went back to an earlier entry in the stack, truncate forward entries cleanly
  const existingIdx = current.lastIndexOf(fullPath);
  if (existingIdx >= 0 && existingIdx >= current.length - 4) {
    writeWorkspaceHistory(workspace, current.slice(0, existingIdx + 1));
    return;
  }
  writeWorkspaceHistory(workspace, [...current, fullPath]);
}

export function popPreviousWorkspaceRoute(
  workspace: ActiveWorkspace,
  currentFullPath: string
): string | null {
  const stack = readWorkspaceHistory(workspace);
  const filtered = stack.filter((entry) => entry !== currentFullPath);
  if (filtered.length === 0) return null;
  const prev = filtered[filtered.length - 1];
  writeWorkspaceHistory(workspace, filtered);
  return prev;
}
