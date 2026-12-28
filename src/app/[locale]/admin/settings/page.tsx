'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ChevronRight } from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { PlatformSettingsManager } from '@/components/admin/PlatformSettingsManager';

export default function AdminSettingsHubPage() {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';

  return (
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 flex-1 items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            <Link
              href={`/${locale}/admin?tab=more&view=hub`}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 font-semibold text-[#1E3A8A] transition hover:bg-slate-100 hover:underline dark:text-blue-300 dark:hover:bg-slate-800"
            >
              More
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
              Platform Settings
            </span>
          </nav>
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 py-4 pb-20 sm:px-6">
        <PlatformSettingsManager section="hub" />
      </main>
    </div>
  );
}
