'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';

type OverlayEntry = { id: string; close: () => void };
type BackNavigationContextValue = {
  registerOverlay: (close: () => void) => { dismiss: () => void; unregister: () => void };
};

const BackNavigationContext = createContext<BackNavigationContextValue | null>(null);
let nextOverlayId = 0;

export function BackNavigationProvider({ children }: { children: ReactNode }) {
  const overlaysRef = useRef<OverlayEntry[]>([]);

  useEffect(() => {
    const handlePopState = () => {
      const top = overlaysRef.current[overlaysRef.current.length - 1];
      const currentOverlayId = window.history.state?.__hyloOverlayId;
      if (!top && typeof currentOverlayId === 'string') {
        window.history.back();
        return;
      }
      if (top && currentOverlayId !== top.id) {
        overlaysRef.current = overlaysRef.current.filter((entry) => entry.id !== top.id);
        top.close();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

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
        // Defer history.back() so a replacement overlay mounted in the same React commit
        // (e.g. Action Sheet -> ConfirmModal) isn't popped immediately by the stale back event.
        window.setTimeout(() => {
          if (overlaysRef.current.length === 0 && window.history.state?.__hyloOverlayId === id) {
            window.history.back();
          }
        }, 0);
      },
    };
  }, []);

  const value = useMemo(() => ({ registerOverlay }), [registerOverlay]);
  return (
    <BackNavigationContext.Provider value={value}>
      {children}
    </BackNavigationContext.Provider>
  );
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
