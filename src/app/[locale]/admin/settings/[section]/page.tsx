'use client';

import { use } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useLocale } from 'next-intl';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import {
  PlatformSettingsManager,
  SETTINGS_SECTIONS_META,
  type SettingsSectionKey,
} from '@/components/admin/PlatformSettingsManager';

const VALID_SECTIONS = new Set(SETTINGS_SECTIONS_META.map((s) => s.id));

export default function AdminSettingsSectionPage({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}) {
  const { section } = use(params);
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';

  if (!VALID_SECTIONS.has(section as Exclude<SettingsSectionKey, 'hub'>)) {
    notFound();
  }

  return (
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
          <SmartBackButton
            fallbackHref={`/${locale}/admin/settings`}
            label="Settings Hub"
          />
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={`/${locale}/admin`}
              className="inline-flex min-h-[44px] items-center px-1.5 text-xs font-bold text-slate-600 hover:text-[#1E3A8A] dark:text-slate-300 dark:hover:text-blue-300"
            >
              Admin Home
            </Link>
            <LanguageSwitcher compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 py-4 pb-28 sm:px-6">
        <PlatformSettingsManager section={section as SettingsSectionKey} />
      </main>
    </div>
  );
}
