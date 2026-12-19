'use client';

import { useLocale } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';

interface LanguageSwitcherProps {
  compact?: boolean;
}

export function LanguageSwitcher({ compact = false }: LanguageSwitcherProps) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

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
    <div
      role="group"
      aria-label={locale === 'kn' ? 'ಭಾಷೆ ಆಯ್ಕೆ' : 'Language'}
      className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5"
    >
      <button
        type="button"
        onClick={() => switchLocale('en')}
        aria-pressed={locale === 'en'}
        className={`flex min-h-[40px] min-w-[44px] items-center justify-center rounded-lg px-2.5 text-xs font-extrabold transition ${
          locale === 'en'
            ? 'bg-white text-[#1E3A8A] shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        {compact ? 'EN' : 'English'}
      </button>
      <button
        type="button"
        onClick={() => switchLocale('kn')}
        aria-pressed={locale === 'kn'}
        className={`flex min-h-[40px] min-w-[44px] items-center justify-center rounded-lg px-2.5 text-xs font-extrabold transition ${
          locale === 'kn'
            ? 'bg-white text-[#10B981] shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        ಕನ್ನಡ
      </button>
    </div>
  );
}