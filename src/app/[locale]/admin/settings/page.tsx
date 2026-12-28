'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { PlatformSettingsManager } from '@/components/admin/PlatformSettingsManager';

export default function AdminSettingsHubPage() {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';

  return (
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
          <Link
            href={`/${locale}/admin?tab=more&view=hub`}
            className="inline-flex min-h-[44px] min-w-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-1.5 text-xs font-medium text-[#1E3A8A] transition hover:bg-slate-100 hover:underline dark:text-blue-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">More Tools</span>
          </Link>
          <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">Platform Settings</span>
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 py-4 pb-20 sm:px-6">
        <PlatformSettingsManager section="hub" />
      </main>
    </div>
  );
}
