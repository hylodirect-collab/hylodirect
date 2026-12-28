'use client';

import { use } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useLocale } from 'next-intl';
import { ChevronRight } from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import {
  PlatformSettingsManager,
  SETTINGS_SECTIONS_META,
  type SettingsSectionKey,
} from '@/components/admin/PlatformSettingsManager';

const VALID_SECTIONS = new Set(SETTINGS_SECTIONS_META.map((s) => s.id));

const SHORT_SECTION_LABELS: Record<Exclude<SettingsSectionKey, 'hub'>, string> = {
  'business-rules': 'Business Rules',
  towns: 'Towns & Seeding',
  verification: 'Verification & OTP',
  fulfillment: 'Delivery & Fulfillment',
  appearance: 'Appearance & Motion',
  notifications: 'Notifications',
  policies: 'Policies & Support',
  'audit-log': 'Audit Log',
};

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

  const sectionKey = section as Exclude<SettingsSectionKey, 'hub'>;
  const shortLabel = SHORT_SECTION_LABELS[sectionKey] || sectionKey;

  return (
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 flex-1 items-center gap-0.5 text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            <Link
              href={`/${locale}/admin?tab=more&view=hub`}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1 font-semibold text-[#1E3A8A] transition hover:bg-slate-100 hover:underline dark:text-blue-300 dark:hover:bg-slate-800"
            >
              More
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <Link
              href={`/${locale}/admin/settings`}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1 font-semibold text-[#1E3A8A] transition hover:bg-slate-100 hover:underline dark:text-blue-300 dark:hover:bg-slate-800"
            >
              Platform Settings
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="min-w-0 truncate font-semibold text-slate-800 dark:text-slate-100">
              {shortLabel}
            </span>
          </nav>
          <div className="shrink-0">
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
