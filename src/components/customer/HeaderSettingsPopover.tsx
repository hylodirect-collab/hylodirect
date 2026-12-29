'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { Globe, Moon, Settings, Sun } from 'lucide-react';
import {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
} from '@/components/ui/glass-controls/ThemeModeSwitch';

function readIsDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

function applyDark(next: boolean) {
  document.documentElement.classList.toggle('dark', next);
  document.documentElement.style.colorScheme = next ? 'dark' : 'light';
}

export interface HeaderSettingsPopoverProps {
  className?: string;
}

/**
 * Compact header Gear popover housing instant Language (EN | ಕನ್ನಡ)
 * and Display Mode (Light | Dark, canonical `theme` localStorage key) toggles.
 * Closes on outside click/tap, Escape key, or route navigation.
 */
export function HeaderSettingsPopover({ className = '' }: HeaderSettingsPopoverProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('headerSettings');
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevPathRef = useRef(pathname);

  useEffect(() => {
    const sync = () => {
      const next = readIsDark();
      applyDark(next);
      setIsDark(next);
    };
    queueMicrotask(() => {
      sync();
      setMounted(true);
    });
    const onThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ isDark?: boolean }>).detail;
      const next = typeof detail?.isDark === 'boolean' ? detail.isDark : readIsDark();
      applyDark(next);
      setIsDark(next);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY || e.key === null) sync();
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      queueMicrotask(() => setOpen(false));
    }
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const switchLocale = (nextLocale: 'en' | 'kn') => {
    if (nextLocale === locale) return;
    document.cookie = `NEXT_LOCALE=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.cookie = 'hd_lang_prompt=; Path=/; Max-Age=0; SameSite=Lax';
    try {
      window.localStorage.setItem('hylodirect_locale', nextLocale);
    } catch {
      // ignore storage errors
    }
    setOpen(false);
    const segments = pathname.split('/');
    if (segments[1] === 'en' || segments[1] === 'kn') {
      segments[1] = nextLocale;
    } else {
      segments.splice(1, 0, nextLocale);
    }
    router.replace(`${segments.join('/')}${window.location.search}${window.location.hash}`, {
      scroll: false,
    });
  };

  const setThemeMode = (nextDark: boolean) => {
    if (!mounted) return;
    const root = document.documentElement;
    root.classList.add('hd-theme-switching');
    applyDark(nextDark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextDark ? 'dark' : 'light');
    } catch {
      // ignore storage write errors
    }
    setIsDark(nextDark);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { isDark: nextDark } }));
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        root.classList.remove('hd-theme-switching');
      });
    });
  };

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('openLabel')}
        title={t('openLabel')}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent ${
          open
            ? 'bg-info-surface text-brand dark:text-info'
            : 'bg-surface-subtle text-ink-secondary hover:text-ink'
        }`}
      >
        <Settings
          className={`h-4.5 w-4.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            open ? 'rotate-45' : 'rotate-0'
          }`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </button>

      <div
        role="menu"
        aria-label={t('menuLabel')}
        aria-hidden={!open}
        className={`absolute right-0 top-[calc(100%+0.5rem)] z-50 w-60 origin-top-right rounded-2xl bg-surface p-3 shadow-lg ring-1 ring-line/60 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          open
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            : 'pointer-events-none -translate-y-1.5 scale-95 opacity-0'
        }`}
      >
        <div className="space-y-3">
          {/* Language Switch */}
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold leading-[1.45] text-muted">
              <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('languageLabel')}</span>
            </p>
            <div
              role="group"
              aria-label={t('languageLabel')}
              className="grid grid-cols-2 gap-1 rounded-xl bg-surface-subtle p-1"
            >
              <button
                type="button"
                tabIndex={open ? 0 : -1}
                aria-pressed={locale === 'en'}
                onClick={() => switchLocale('en')}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold leading-[1.45] transition-all duration-150 ${
                  locale === 'en'
                    ? 'bg-surface text-brand shadow-2xs dark:text-info'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                tabIndex={open ? 0 : -1}
                aria-pressed={locale === 'kn'}
                onClick={() => switchLocale('kn')}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold leading-[1.45] transition-all duration-150 ${
                  locale === 'kn'
                    ? 'bg-surface text-success shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                ಕನ್ನಡ
              </button>
            </div>
          </div>

          <div className="h-px bg-line/70" aria-hidden="true" />

          {/* Display Mode Switch */}
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold leading-[1.45] text-muted">
              {mounted && isDark ? (
                <Moon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Sun className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{t('displayModeLabel')}</span>
            </p>
            <div
              role="group"
              aria-label={t('displayModeLabel')}
              className="grid grid-cols-2 gap-1 rounded-xl bg-surface-subtle p-1"
            >
              <button
                type="button"
                tabIndex={open ? 0 : -1}
                disabled={!mounted}
                aria-pressed={mounted && !isDark}
                onClick={() => setThemeMode(false)}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold leading-[1.45] transition-all duration-150 disabled:opacity-60 ${
                  !isDark
                    ? 'bg-surface text-brand shadow-2xs dark:text-info'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Sun className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('lightLabel')}</span>
              </button>
              <button
                type="button"
                tabIndex={open ? 0 : -1}
                disabled={!mounted}
                aria-pressed={mounted && isDark}
                onClick={() => setThemeMode(true)}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold leading-[1.45] transition-all duration-150 disabled:opacity-60 ${
                  mounted && isDark
                    ? 'bg-surface text-accent shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Moon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('darkLabel')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
