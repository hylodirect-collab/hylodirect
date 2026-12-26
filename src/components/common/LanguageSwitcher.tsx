'use client';

import { useLocale } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { ThemeModeSwitch } from '@/components/ui/glass-controls/ThemeModeSwitch';

interface LanguageSwitcherProps {
  compact?: boolean;
  denseMobile?: boolean;
  showThemeToggle?: boolean;
}

export function LanguageSwitcher({
  compact = false,
  denseMobile = false,
  showThemeToggle = true,
}: LanguageSwitcherProps) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const uiLocale: 'en' | 'kn' = locale === 'kn' ? 'kn' : 'en';

  const switchLocale = (nextLocale: 'en' | 'kn') => {
    if (nextLocale === locale) return;
    document.cookie = `NEXT_LOCALE=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    window.localStorage.setItem('hylodirect_locale', nextLocale);
    const segments = pathname.split('/');
    if (segments[1] === 'en' || segments[1] === 'kn') {
      segments[1] = nextLocale;
    } else {
      segments.splice(1, 0, nextLocale);
    }
    router.replace(`${segments.join('/')}${window.location.search}${window.location.hash}`, { scroll: false });
  };

  return (
    <div className="inline-flex shrink-0 items-center gap-1.5">
      {showThemeToggle && <ThemeModeSwitch locale={uiLocale} compact={denseMobile} />}
      <div
        role="group"
        aria-label={locale === 'kn' ? 'ಭಾಷೆ ಆಯ್ಕೆ' : 'Language'}
        className={`inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-800/90 ${
          denseMobile ? 'h-8 sm:h-9' : 'h-9'
        }`}
      >
        <button
          type="button"
          onClick={() => switchLocale('en')}
          aria-pressed={locale === 'en'}
          className={`hd-hit-expand flex items-center justify-center whitespace-nowrap rounded-lg font-extrabold transition ${
            denseMobile
              ? 'h-7 min-w-[28px] px-1.5 text-[11px] sm:h-8 sm:min-w-[36px] sm:px-2 sm:text-xs'
              : 'h-8 min-w-[36px] px-2 text-xs'
          } ${
            locale === 'en'
              ? 'bg-white text-[#1E3A8A] shadow-2xs dark:bg-slate-950 dark:text-blue-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          {compact ? 'EN' : 'English'}
        </button>
        <button
          type="button"
          onClick={() => switchLocale('kn')}
          aria-pressed={locale === 'kn'}
          className={`hd-hit-expand flex items-center justify-center whitespace-nowrap rounded-lg font-extrabold transition ${
            denseMobile
              ? 'h-7 min-w-[34px] px-1.5 text-[11px] sm:h-8 sm:min-w-[40px] sm:px-2 sm:text-xs'
              : 'h-8 min-w-[40px] px-2 text-xs'
          } ${
            locale === 'kn'
              ? 'bg-white text-[#047857] shadow-2xs dark:bg-slate-950 dark:text-emerald-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          ಕನ್ನಡ
        </button>
      </div>
    </div>
  );
}