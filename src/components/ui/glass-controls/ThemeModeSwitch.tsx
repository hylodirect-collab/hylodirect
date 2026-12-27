'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export const THEME_STORAGE_KEY = 'theme';
const LEGACY_THEME_STORAGE_KEY = 'hylodirect_theme';
export const THEME_CHANGE_EVENT = 'hylodirect-theme-change';

export interface ThemeModeSwitchProps {
  locale: 'en' | 'kn';
  compact?: boolean;
  variant?: 'icon' | 'segmented';
  className?: string;
}

function readEffectiveDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved =
      window.localStorage.getItem(THEME_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    return saved === 'dark';
  } catch {
    return false;
  }
}

function applyDarkClass(isDark: boolean) {
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

/** Toggles and persists root Light/Dark mode in localStorage (`theme`, defaults to Light). */
export function ThemeModeSwitch({
  locale,
  compact = false,
  variant = 'icon',
  className = '',
}: ThemeModeSwitchProps) {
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
      if (e.key === THEME_STORAGE_KEY || e.key === LEGACY_THEME_STORAGE_KEY || e.key === null) {
        syncFromEnv();
      }
    };

    window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setTheme = (next: boolean) => {
    if (!mounted) return;
    applyDarkClass(next);
    try {
      const value = next ? 'dark' : 'light';
      window.localStorage.setItem(THEME_STORAGE_KEY, value);
      window.localStorage.setItem(LEGACY_THEME_STORAGE_KEY, value);
    } catch {
      // ignore storage write errors
    }
    setIsDark(next);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { isDark: next } }));
  };

  if (variant === 'segmented') {
    const lightActive = mounted && !isDark;
    const darkActive = mounted && isDark;
    return (
      <div
        role="group"
        aria-label={isKn ? 'ಪ್ರದರ್ಶನ ಮೋಡ್' : 'Display mode'}
        className={`inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-100/90 p-1 dark:border-slate-700 dark:bg-slate-800 ${className}`}
      >
        <button
          type="button"
          disabled={!mounted}
          onClick={() => setTheme(false)}
          aria-pressed={lightActive}
          className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] disabled:opacity-60 dark:focus-visible:outline-[#F59E0B] ${
            !darkActive
              ? 'bg-white text-[#1E3A8A] shadow-2xs dark:bg-slate-900 dark:text-blue-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isKn ? 'ಬೆಳಕು' : 'Light'}</span>
        </button>
        <button
          type="button"
          disabled={!mounted}
          onClick={() => setTheme(true)}
          aria-pressed={darkActive}
          className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] disabled:opacity-60 dark:focus-visible:outline-[#F59E0B] ${
            darkActive
              ? 'bg-slate-900 text-amber-300 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isKn ? 'ಗಾಢ' : 'Dark'}</span>
        </button>
      </div>
    );
  }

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
      onClick={() => setTheme(!document.documentElement.classList.contains('dark'))}
      className={`hd-hit-expand inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100/90 text-[#1E3A8A] shadow-2xs transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700 dark:focus-visible:outline-[#F59E0B] motion-reduce:transition-none ${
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
