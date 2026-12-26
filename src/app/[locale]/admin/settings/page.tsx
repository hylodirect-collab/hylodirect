'use client';

import { useLocale } from 'next-intl';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import { PlatformSettingsManager } from '@/components/admin/PlatformSettingsManager';

export default function AdminSettingsHubPage() {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';

  return (
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
          <SmartBackButton
            fallbackHref={`/${locale}/admin`}
            label="Admin Console"
          />
          <span className="truncate text-xs font-extrabold text-slate-700 dark:text-slate-200">Platform Settings</span>
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 py-4 pb-20 sm:px-6">
        <PlatformSettingsManager section="hub" />
      </main>
    </div>
  );
}
