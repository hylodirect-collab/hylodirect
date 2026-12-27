'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { Globe, X } from 'lucide-react';

export const LANG_PROMPT_COOKIE = 'hd_lang_prompt';
export const LANG_PROMPT_RESOLVED_EVENT = 'hylo:lang-prompt-resolved';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  const match = document.cookie.split('; ').find((row) => row.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
}

export function isLanguagePromptPending(locale: string, pathname: string): boolean {
  if (typeof document === 'undefined') return false;
  const isHomeLanding = pathname === `/${locale}` || pathname === `/${locale}/`;
  if (!isHomeLanding) return false;
  const hasPreferredLocale = Boolean(readCookie('NEXT_LOCALE'));
  const hasPromptFlag = readCookie(LANG_PROMPT_COOKIE) === '1';
  return !hasPreferredLocale && hasPromptFlag;
}

function persistLocaleChoice(nextLocale: 'en' | 'kn') {
  document.cookie = `NEXT_LOCALE=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  document.cookie = `${LANG_PROMPT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  try {
    window.localStorage.setItem('hylodirect_locale', nextLocale);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(LANG_PROMPT_RESOLVED_EVENT, { detail: { locale: nextLocale } }));
}

export function SmartLanguagePrompt() {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const pathname = usePathname();
  const router = useRouter();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const shouldShow = isLanguagePromptPending(locale, pathname);
    queueMicrotask(() => setVisible(shouldShow));
  }, [locale, pathname]);

  const chooseLocale = useCallback(
    (nextLocale: 'en' | 'kn') => {
      persistLocaleChoice(nextLocale);
      setVisible(false);
      if (nextLocale !== locale) {
        const segments = pathname.split('/');
        if (segments[1] === 'en' || segments[1] === 'kn') {
          segments[1] = nextLocale;
        } else {
          segments.splice(1, 0, nextLocale);
        }
        router.replace(`${segments.join('/')}${window.location.search}${window.location.hash}`, {
          scroll: false,
        });
      }
    },
    [locale, pathname, router]
  );

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        chooseLocale(locale);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [chooseLocale, locale, visible]);

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Choose language"
      className="fixed inset-x-0 bottom-0 z-[95] flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="hd-sticky-enter-bottom relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-800">
        <button
          type="button"
          onClick={() => chooseLocale(locale)}
          aria-label="Close language prompt"
          className="absolute top-2.5 right-2.5 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200 dark:focus-visible:ring-[#F59E0B]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 pr-10">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
            <Globe className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-200">
            Choose your language · ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ
          </p>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => chooseLocale('en')}
            className={`inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] ${
              locale === 'en'
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Continue in English
          </button>
          <button
            type="button"
            onClick={() => chooseLocale('kn')}
            className={`inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857] dark:focus-visible:ring-[#F59E0B] ${
              locale === 'kn'
                ? 'border-[#047857] bg-[#047857] text-white'
                : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            ಕನ್ನಡದಲ್ಲಿ ಮುಂದುವರಿಸಿ
          </button>
        </div>
      </div>
    </div>
  );
}
