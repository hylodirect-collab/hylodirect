'use client';

import { useLocale } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const toggleLocale = () => {
    const nextLocale = locale === 'en' ? 'kn' : 'en';
    const newPath = pathname.replace(`/${locale}`, `/${nextLocale}`);
    router.push(newPath);
  };

  return (
    <button
      type="button"
      onClick={toggleLocale}
      aria-label="Switch language"
      className="inline-flex items-center gap-1.5 rounded-full border border-[#1E3A8A]/20 bg-white px-3.5 py-1.5 text-sm font-semibold text-[#1E3A8A] shadow-xs transition hover:border-[#F59E0B] hover:bg-[#F59E0B]/10"
    >
      <span className={locale === 'en' ? 'text-[#1E3A8A]' : 'text-slate-400'}>EN</span>
      <span className="text-slate-300">|</span>
      <span className={locale === 'kn' ? 'text-[#10B981]' : 'text-slate-400'}>
        {"\u0C95\u0CA8\u0CCD\u0CA8\u0CA1"}
      </span>
    </button>
  );
}