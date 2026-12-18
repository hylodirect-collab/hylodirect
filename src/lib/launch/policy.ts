import type { LaunchAnimationConfig, LaunchAnimationMode } from '@/types/platform';

export const LAUNCH_SEEN_KEY = 'hylodirect:launch_seen';
export const LAUNCH_FORCE_KEY = 'hylodirect:launch_force';

export interface LaunchEnvironmentSignals {
  prefersReducedMotion: boolean;
  lowEndDevice: boolean;
  slowNetwork: boolean;
}

export interface LaunchDecisionInput {
  config: LaunchAnimationConfig;
  pathname: string;
  search: string;
  hasSeenInSession: boolean;
  forceReplayFlag: boolean;
  isPwaStandalone: boolean;
  isHardReloadRoot: boolean;
  isErrorRoute?: boolean;
}

export function isRootEntryPath(pathname: string): boolean {
  return /^\/(en|kn)?\/?$/.test(pathname || '/');
}

export function isExplicitReplayQuery(search: string): boolean {
  if (!search) return false;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const replay = params.get('replayLaunch') || params.get('launch');
    return replay === '1' || replay === 'true';
  } catch {
    return false;
  }
}

export function readLaunchEnvironmentSignals(): LaunchEnvironmentSignals {
  if (typeof window === 'undefined') {
    return { prefersReducedMotion: false, lowEndDevice: false, slowNetwork: false };
  }

  let prefersReducedMotion = false;
  try {
    prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    prefersReducedMotion = false;
  }

  const nav = window.navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };

  const lowMemory = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2;
  const lowCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2;
  const saveData = Boolean(nav.connection?.saveData);
  const effType = String(nav.connection?.effectiveType || '').toLowerCase();
  const slowNet = saveData || effType === 'slow-2g' || effType === '2g';

  return {
    prefersReducedMotion,
    lowEndDevice: lowMemory || lowCores,
    slowNetwork: slowNet,
  };
}

export function resolveEffectiveLaunchMode(
  configuredMode: LaunchAnimationMode,
  signals: LaunchEnvironmentSignals
): 'full' | 'reduced' | 'instant' {
  if (configuredMode === 'instant') return 'instant';
  if (signals.prefersReducedMotion || configuredMode === 'reduced') return 'reduced';
  if (configuredMode === 'full') return 'full';
  if (signals.lowEndDevice || signals.slowNetwork) return 'reduced';
  return 'full';
}

export function detectPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    return standaloneMedia || iosStandalone;
  } catch {
    return false;
  }
}

export function detectHardReloadOnRoot(pathname: string): boolean {
  if (typeof window === 'undefined' || !isRootEntryPath(pathname)) return false;
  try {
    const navEntries = window.performance?.getEntriesByType?.('navigation') as
      | PerformanceNavigationTiming[]
      | undefined;
    const navEntry = navEntries?.[0];
    if (!navEntry || navEntry.type !== 'reload') return false;

    const resources = window.performance?.getEntriesByType?.('resource') as
      | PerformanceResourceTiming[]
      | undefined;
    const staticAssets = (resources || []).filter((r) => r.name.includes('/_next/static/'));
    // On a cache-bypassing hard reload, cached static bundles also hit network (transferSize > 0)
    return staticAssets.length >= 2 && staticAssets.every((r) => r.transferSize > 0);
  } catch {
    return false;
  }
}

export function shouldPlayLaunchAnimation(input: LaunchDecisionInput): boolean {
  const explicitReplay = isExplicitReplayQuery(input.search);
  if (explicitReplay) return true;
  if (!input.config.enabled || input.config.mode === 'instant') return false;
  if (input.isErrorRoute) return false;
  if (input.forceReplayFlag) return true;
  if (!input.hasSeenInSession) return true;
  if (input.isHardReloadRoot) return true;
  if (input.isPwaStandalone && !input.hasSeenInSession) return true;
  return false;
}
