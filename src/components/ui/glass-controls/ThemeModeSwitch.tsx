'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export interface ThemeModeSwitchProps {
  locale: 'en' | 'kn';
  className?: string;
}

/** Toggles the existing root dark-mode class without owning or persisting theme storage. */
export function ThemeModeSwitch({ locale, className = '' }: ThemeModeSwitchProps) {
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const isKn = locale === 'kn';

  useEffect(() => {
    queueMicrotask(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
      setMounted(true);
    });
  }, []);

  const toggle = () => {
    if (!mounted) return;
    const next = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', next);
    setIsDark(next);
  };

  return (
    <button
      type="button"
      disabled={!mounted}
      aria-label={
        isDark
          ? isKn ? 'ಬೆಳಕಿನ ಪ್ರದರ್ಶನಕ್ಕೆ ಬದಲಿಸಿ' : 'Switch to light display'
          : isKn ? 'ಗಾಢ ಪ್ರದರ್ಶನಕ್ಕೆ ಬದಲಿಸಿ' : 'Switch to dark display'
      }
      aria-pressed={mounted && isDark}
      onClick={toggle}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/70 bg-white/75 text-[#1E3A8A] shadow-sm transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900/80 dark:text-amber-200 dark:hover:bg-slate-800 motion-reduce:transition-none ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
