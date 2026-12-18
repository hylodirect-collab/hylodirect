'use client';

import {
  Component,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocale } from 'next-intl';
import { usePathname } from 'next/navigation';
import { AppLaunchAnimation } from '@/components/common/AppLaunchAnimation';
import {
  LAUNCH_CONFIG_SNAPSHOT_KEY,
  usePublicConfig,
} from '@/components/common/PublicConfigProvider';
import {
  detectHardReloadOnRoot,
  detectPwaStandalone,
  isExplicitReplayQuery,
  LAUNCH_FORCE_KEY,
  LAUNCH_SEEN_KEY,
  shouldPlayLaunchAnimation,
} from '@/lib/launch/policy';
import type { LaunchAnimationConfig } from '@/types/platform';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface LaunchErrorBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

class LaunchAnimationErrorBoundary extends Component<
  LaunchErrorBoundaryProps,
  { hasError: boolean }
> {
  constructor(props: LaunchErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(err: unknown) {
    console.warn('[AppLaunch] Recovered gracefully from launch animation error:', err);
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export interface AppLaunchContextValue {
  launchActive: boolean;
  authReady: boolean;
  setAuthReady: (ready: boolean) => void;
  replayLaunch: () => void;
  markForceNextLaunch: () => void;
}

const AppLaunchContext = createContext<AppLaunchContextValue>({
  launchActive: false,
  authReady: true,
  setAuthReady: () => {},
  replayLaunch: () => {},
  markForceNextLaunch: () => {},
});

function readCachedLaunchConfig(fallback: LaunchAnimationConfig): LaunchAnimationConfig {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(LAUNCH_CONFIG_SNAPSHOT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LaunchAnimationConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : fallback.enabled,
      mode: parsed.mode || fallback.mode,
      minDurationMs:
        typeof parsed.minDurationMs === 'number' ? parsed.minDurationMs : fallback.minDurationMs,
      maxDurationMs:
        typeof parsed.maxDurationMs === 'number' ? parsed.maxDurationMs : fallback.maxDurationMs,
    };
  } catch {
    return fallback;
  }
}

export function AppLaunchProvider({ children }: { children: ReactNode }) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const pathname = usePathname() || '/';
  const { config, ready: configReady } = usePublicConfig();

  const [authReady, setAuthReadyState] = useState(false);
  // Start active on initial SSR & first client render so cold-start branding appears on frame 0
  // without layout shift; useIsomorphicLayoutEffect dismisses pre-paint for in-session reloads.
  const [launchActive, setLaunchActive] = useState(true);
  const [launchRunId, setLaunchRunId] = useState(1);
  const [forcedConfigOverride, setForcedConfigOverride] = useState<LaunchAnimationConfig | null>(null);
  const evaluatedInitialBootRef = useRef(false);

  const launchConfig = forcedConfigOverride || config.launchAnimation;

  const setAuthReady = useCallback((ready: boolean) => {
    setAuthReadyState(ready);
  }, []);

  const markForceNextLaunch = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.removeItem(LAUNCH_SEEN_KEY);
      window.sessionStorage.setItem(LAUNCH_FORCE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const replayLaunch = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(LAUNCH_SEEN_KEY);
      } catch {
        // ignore storage errors
      }
    }
    setForcedConfigOverride({
      ...launchConfig,
      enabled: true,
      mode: launchConfig.mode === 'instant' ? 'auto' : launchConfig.mode,
    });
    setLaunchRunId((n) => n + 1);
    setLaunchActive(true);
  }, [launchConfig]);

  useIsomorphicLayoutEffect(() => {
    if (evaluatedInitialBootRef.current) return;
    evaluatedInitialBootRef.current = true;

    let hasSeenInSession = false;
    let forceReplayFlag = false;
    try {
      hasSeenInSession = window.sessionStorage.getItem(LAUNCH_SEEN_KEY) === '1';
      forceReplayFlag = window.sessionStorage.getItem(LAUNCH_FORCE_KEY) === '1';
      if (forceReplayFlag) {
        window.sessionStorage.removeItem(LAUNCH_FORCE_KEY);
      }
    } catch {
      hasSeenInSession = false;
      forceReplayFlag = false;
    }

    const search = typeof window !== 'undefined' ? window.location.search : '';
    const effectiveConfig = readCachedLaunchConfig(config.launchAnimation);
    const shouldPlay = shouldPlayLaunchAnimation({
      config: effectiveConfig,
      pathname,
      search,
      hasSeenInSession,
      forceReplayFlag,
      isPwaStandalone: detectPwaStandalone(),
      isHardReloadRoot: detectHardReloadOnRoot(pathname),
    });

    if (!shouldPlay) {
      setLaunchActive(false);
      return;
    }

    try {
      window.sessionStorage.setItem(LAUNCH_SEEN_KEY, '1');
    } catch {
      // ignore storage errors
    }

    if (isExplicitReplayQuery(search)) {
      setForcedConfigOverride({
        ...effectiveConfig,
        enabled: true,
        mode: effectiveConfig.mode === 'instant' ? 'auto' : effectiveConfig.mode,
      });
    }
  }, [config.launchAnimation, pathname]);

  // Allow Admin Settings or console trigger to replay live
  useEffect(() => {
    const onReplayEvent = () => {
      replayLaunch();
    };
    window.addEventListener('hylo:replay-launch', onReplayEvent);
    return () => window.removeEventListener('hylo:replay-launch', onReplayEvent);
  }, [replayLaunch]);

  const shouldDisableFromLiveConfig =
    configReady &&
    !forcedConfigOverride &&
    (!config.launchAnimation.enabled || config.launchAnimation.mode === 'instant');
  const effectiveLaunchActive = launchActive && !shouldDisableFromLiveConfig;

  const handleComplete = useCallback(() => {
    setLaunchActive(false);
    setForcedConfigOverride(null);
  }, []);

  const contextValue = useMemo<AppLaunchContextValue>(
    () => ({
      launchActive: effectiveLaunchActive,
      authReady,
      setAuthReady,
      replayLaunch,
      markForceNextLaunch,
    }),
    [effectiveLaunchActive, authReady, setAuthReady, replayLaunch, markForceNextLaunch]
  );

  return (
    <AppLaunchContext.Provider value={contextValue}>
      {children}
      {effectiveLaunchActive && (
        <LaunchAnimationErrorBoundary onError={handleComplete}>
          <AppLaunchAnimation
            key={launchRunId}
            locale={locale}
            mode={launchConfig.mode}
            minDuration={launchConfig.minDurationMs}
            maxDuration={launchConfig.maxDurationMs}
            bootstrapReady={authReady && configReady}
            onComplete={handleComplete}
          />
        </LaunchAnimationErrorBoundary>
      )}
    </AppLaunchContext.Provider>
  );
}

export function useAppLaunch(): AppLaunchContextValue {
  return useContext(AppLaunchContext);
}
