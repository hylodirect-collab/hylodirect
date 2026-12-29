'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  type ActiveWorkspace,
  getLocaleFromPath,
  getWorkspaceHomePath,
  isAtPortalRoot,
  popPreviousWorkspaceRoute,
  pushWorkspaceRoute,
  readStoredWorkspace,
  resolveWorkspaceFromPath,
  writeStoredWorkspace,
} from '@/lib/navigation/workspace';

type OverlayEntry = { id: string; close: () => void };
type BackHandlerEntry = { id: string; handler: () => boolean };
type BackNavigationContextValue = {
  activeWorkspace: ActiveWorkspace;
  setActiveWorkspace: (ws: ActiveWorkspace) => void;
  registerOverlay: (close: () => void) => { dismiss: () => void; unregister: () => void };
  registerBackHandler: (handler: () => boolean) => () => void;
};

const BackNavigationContext = createContext<BackNavigationContextValue | null>(null);
let nextOverlayId = 0;
let nextHandlerId = 0;

export function BackNavigationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/en';
  const router = useRouter();
  const overlaysRef = useRef<OverlayEntry[]>([]);
  const handlersRef = useRef<BackHandlerEntry[]>([]);
  const exitArmedUntilRef = useRef<number>(0);
  const homeGuardPushedRef = useRef<boolean>(false);
  const exitToastTimerRef = useRef<number | null>(null);
  const suppressNextPopCountRef = useRef<number>(0);
  const suppressResetTimerRef = useRef<number | null>(null);
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const [activeWorkspace, setActiveWorkspaceState] = useState<ActiveWorkspace>(() =>
    resolveWorkspaceFromPath(pathname, readStoredWorkspace())
  );

  const setActiveWorkspace = useCallback((ws: ActiveWorkspace) => {
    setActiveWorkspaceState(ws);
    writeStoredWorkspace(ws);
  }, []);

  // Track active workspace & per-workspace route history on every route transition
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = readStoredWorkspace();
    const resolved = resolveWorkspaceFromPath(pathname, stored);
    writeStoredWorkspace(resolved);
    queueMicrotask(() => setActiveWorkspaceState(resolved));

    const fullPath = `${pathname}${window.location.search}`;
    pushWorkspaceRoute(resolved, fullPath);

    // Guard strictly on exact portal root routes (no nested ?tab/?view query params) — push
    // AT MOST ONE sentinel entry keyed with { hyloExitGuard: true } so StrictMode / re-renders
    // never stack duplicates or arm the exit toast inside nested views.
    const syncRootGuard = () => {
      const currentPath = window.location.pathname;
      const currentWs = resolveWorkspaceFromPath(currentPath, readStoredWorkspace());
      if (!isAtPortalRoot(currentPath, window.location.search, currentWs)) {
        homeGuardPushedRef.current = false;
        exitArmedUntilRef.current = 0;
        setExitToastVisible(false);
        return;
      }

      if (
        overlaysRef.current.length === 0 &&
        !homeGuardPushedRef.current &&
        !window.history.state?.hyloExitGuard
      ) {
        const currentState =
          window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : {};
        window.history.pushState(
          { ...currentState, __hyloHomeGuard: currentWs, hyloExitGuard: true },
          '',
          window.location.href
        );
        homeGuardPushedRef.current = true;
      }
    };

    syncRootGuard();
    window.addEventListener('hylo:workspace-root-sync', syncRootGuard);
    return () => {
      window.removeEventListener('hylo:workspace-root-sync', syncRootGuard);
    };
  }, [pathname]);

  useEffect(() => {
    const showExitToast = () => {
      setExitToastVisible(true);
      if (exitToastTimerRef.current !== null) {
        window.clearTimeout(exitToastTimerRef.current);
      }
      exitToastTimerRef.current = window.setTimeout(() => {
        setExitToastVisible(false);
        exitToastTimerRef.current = null;
      }, 2000);
    };

    const handlePopState = () => {
      // Ignore synthetic popstate fired by programmatic overlay close (window.history.back())
      if (suppressNextPopCountRef.current > 0) {
        suppressNextPopCountRef.current -= 1;
        if (suppressNextPopCountRef.current === 0 && suppressResetTimerRef.current !== null) {
          window.clearTimeout(suppressResetTimerRef.current);
          suppressResetTimerRef.current = null;
        }
        return;
      }

      // 1. Dismiss open overlay first
      const topOverlay = overlaysRef.current[overlaysRef.current.length - 1];
      const currentOverlayId = window.history.state?.__hyloOverlayId;
      if (!topOverlay && typeof currentOverlayId === 'string') {
        window.history.back();
        return;
      }
      if (topOverlay && currentOverlayId !== topOverlay.id) {
        overlaysRef.current = overlaysRef.current.filter((entry) => entry.id !== topOverlay.id);
        topOverlay.close();
        return;
      }

      const currentPath = window.location.pathname;
      const currentSearch = window.location.search;
      const ws = resolveWorkspaceFromPath(currentPath, readStoredWorkspace());
      const locale = getLocaleFromPath(currentPath);

      // 2. Let in-page dashboard/tab back handlers consume Back (e.g. Store SubView -> Hub -> Overview)
      const topHandler = handlersRef.current[handlersRef.current.length - 1];
      if (topHandler && topHandler.handler()) {
        exitArmedUntilRef.current = 0;
        setExitToastVisible(false);
        // Never arm the exit sentinel here — let the route/search sync effect arm it
        // only after the user genuinely settles at the portal root.
        return;
      }

      // 3. Strictly on exact portal root (no nested tab/view query params): double-back within 2000ms to exit cleanly
      if (isAtPortalRoot(currentPath, currentSearch, ws)) {
        const now = Date.now();
        if (now <= exitArmedUntilRef.current) {
          exitArmedUntilRef.current = 0;
          homeGuardPushedRef.current = false;
          setExitToastVisible(false);
          if (exitToastTimerRef.current !== null) {
            window.clearTimeout(exitToastTimerRef.current);
            exitToastTimerRef.current = null;
          }
          // Do NOT push another sentinel or reload; exit cleanly if still on sentinel.
          if (window.history.state?.hyloExitGuard) {
            window.history.back();
          }
          return;
        }
        exitArmedUntilRef.current = now + 2000;
        showExitToast();
        // Push exactly one sentinel back only while unarmed and not already on sentinel.
        if (!window.history.state?.hyloExitGuard) {
          const state =
            window.history.state && typeof window.history.state === 'object'
              ? window.history.state
              : {};
          window.history.pushState(
            { ...state, __hyloHomeGuard: ws, hyloExitGuard: true },
            '',
            window.location.href
          );
          homeGuardPushedRef.current = true;
        }
        return;
      }

      // Not at portal root: clear any armed exit state so nested navigation never triggers toast
      exitArmedUntilRef.current = 0;
      homeGuardPushedRef.current = false;
      setExitToastVisible(false);

      // 4. On workspace subpage: guard against leaving active workspace into Account or another workspace unintentionally
      const resolvedNextWs = resolveWorkspaceFromPath(currentPath, null);
      if (ws !== 'customer' && resolvedNextWs === 'customer' && currentPath.includes('/account')) {
        const prevRoute = popPreviousWorkspaceRoute(ws, `${currentPath}${window.location.search}`);
        router.replace(prevRoute || getWorkspaceHomePath(ws, locale));
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (exitToastTimerRef.current !== null) {
        window.clearTimeout(exitToastTimerRef.current);
        exitToastTimerRef.current = null;
      }
      if (suppressResetTimerRef.current !== null) {
        window.clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = null;
      }
    };
  }, [router]);

  const registerOverlay = useCallback((close: () => void) => {
    const id = `hylo-overlay-${++nextOverlayId}`;
    overlaysRef.current.push({ id, close });
    const currentState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    window.history.pushState(
      { ...currentState, __hyloOverlayId: id },
      '',
      window.location.href
    );

    let active = true;
    return {
      dismiss: () => {
        if (active) close();
      },
      unregister: () => {
        if (!active) return;
        active = false;
        overlaysRef.current = overlaysRef.current.filter((entry) => entry.id !== id);
        window.setTimeout(() => {
          if (overlaysRef.current.length === 0 && window.history.state?.__hyloOverlayId === id) {
            suppressNextPopCountRef.current += 1;
            if (suppressResetTimerRef.current !== null) {
              window.clearTimeout(suppressResetTimerRef.current);
            }
            suppressResetTimerRef.current = window.setTimeout(() => {
              suppressNextPopCountRef.current = 0;
              suppressResetTimerRef.current = null;
            }, 350);
            window.history.back();
          }
        }, 0);
      },
    };
  }, []);

  const registerBackHandler = useCallback((handler: () => boolean) => {
    const id = `hylo-back-${++nextHandlerId}`;
    handlersRef.current.push({ id, handler });
    return () => {
      handlersRef.current = handlersRef.current.filter((entry) => entry.id !== id);
    };
  }, []);

  const value = useMemo(
    () => ({ activeWorkspace, setActiveWorkspace, registerOverlay, registerBackHandler }),
    [activeWorkspace, setActiveWorkspace, registerOverlay, registerBackHandler]
  );

  const isKn = getLocaleFromPath(pathname) === 'kn';

  return (
    <BackNavigationContext.Provider value={value}>
      {children}
      {exitToastVisible && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[110] flex justify-center px-4"
        >
          <div className="rounded-full border border-slate-700/60 bg-slate-900/95 px-4 py-2 text-xs font-bold text-white shadow-lg">
            {isKn ? 'ನಿರ್ಗಮಿಸಲು ಮತ್ತೊಮ್ಮೆ ಬ್ಯಾಕ್ ಒತ್ತಿ' : 'Press back again to exit'}
          </div>
        </div>
      )}
    </BackNavigationContext.Provider>
  );
}

export function useWorkspaceNavigation() {
  return useContext(BackNavigationContext);
}

export function useWorkspaceBackHandler(handler: () => boolean, enabled = true): void {
  const context = useContext(BackNavigationContext);
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!enabled || !context) return;
    return context.registerBackHandler(() => handlerRef.current());
  }, [context, enabled]);
}

export function useBackDismiss(isOpen: boolean, onClose: () => void): () => void {
  const context = useContext(BackNavigationContext);
  const overlayRef = useRef<{ dismiss: () => void; unregister: () => void } | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    if (!context) throw new Error('useBackDismiss must be used within BackNavigationProvider.');
    overlayRef.current = context.registerOverlay(() => onCloseRef.current());
    return () => {
      overlayRef.current?.unregister();
      overlayRef.current = null;
    };
  }, [context, isOpen]);

  return useCallback(() => {
    overlayRef.current?.dismiss();
  }, []);
}
