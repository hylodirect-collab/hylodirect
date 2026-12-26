'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export const THEME_STORAGE_KEY = 'hylodirect_theme';
export const THEME_CHANGE_EVENT = 'hylodirect-theme-change';

export interface ThemeModeSwitchProps {
  locale: 'en' | 'kn';
  compact?: boolean;
  className?: string;
}

function readEffectiveDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
  } catch {
    // ignore storage read errors
  }
  return (
    document.documentElement.classList.contains('dark') ||
    window.matchMedia?.('(prefers-color-scheme: dark)')?.matches === true
  );
}

function applyDarkClass(isDark: boolean) {
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

/** Toggles and persists root dark mode while respecting system prefers-color-scheme when unset. */
export function ThemeModeSwitch({ locale, compact = false, className = '' }: ThemeModeSwitchProps) {
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const isKn = locale === 'kn';

  useEffect(() => {
    const syncFromEnv = () => {
      const next = readEffectiveDark();
      applyDarkClass(next);
      setIsDark(next);
    };

    queueMicrotask(() => {
      syncFromEnv();
      setMounted(true);
    });

    const onThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ isDark?: boolean }>).detail;
      const next = typeof detail?.isDark === 'boolean' ? detail.isDark : readEffectiveDark();
      applyDarkClass(next);
      setIsDark(next);
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY || e.key === null) {
        syncFromEnv();
      }
    };

    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMediaChange = (e: MediaQueryListEvent) => {
      try {
        const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (stored === 'dark' || stored === 'light') return;
      } catch {
        // ignore storage read errors
      }
      applyDarkClass(e.matches);
      setIsDark(e.matches);
    };

    window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.addEventListener('storage', onStorage);
    mediaQuery?.addEventListener?.('change', onMediaChange);

    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
      window.removeEventListener('storage', onStorage);
      mediaQuery?.removeEventListener?.('change', onMediaChange);
    };
  }, []);

  const toggle = () => {
    if (!mounted) return;
    const next = !document.documentElement.classList.contains('dark');
    applyDarkClass(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
    } catch {
      // ignore storage write errors
    }
    setIsDark(next);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { isDark: next } }));
  };

  const label = isDark
    ? isKn
      ? 'ಬೆಳಕಿನ ಪ್ರದರ್ಶನಕ್ಕೆ ಬದಲಿಸಿ'
      : 'Switch to light display'
    : isKn
      ? 'ಗಾಢ ಪ್ರದರ್ಶನಕ್ಕೆ ಬದಲಿಸಿ'
      : 'Switch to dark display';

  return (
    <button
      type="button"
      disabled={!mounted}
      aria-label={label}
      title={label}
      aria-pressed={mounted && isDark}
      onClick={toggle}
      className={`hd-hit-expand inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100/90 text-[#1E3A8A] shadow-2xs transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/90 dark:text-amber-300 dark:hover:bg-slate-700 dark:focus-visible:outline-[#F59E0B] motion-reduce:transition-none ${
        compact ? 'h-8 w-8 sm:h-9 sm:w-9' : 'h-9 w-9'
      } ${className}`}
    >
      {mounted && isDark ? (
        <Sun className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
