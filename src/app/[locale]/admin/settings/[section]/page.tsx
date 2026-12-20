'use client';

import { use } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useLocale } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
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
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <Link
            href={`/${locale}/admin/settings`}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-extrabold text-[#1E3A8A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Settings Hub</span>
          </Link>
          <Link
            href={`/${locale}/admin`}
            className="text-xs font-bold text-slate-500 hover:text-[#1E3A8A]"
          >
            Admin Home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 py-4 pb-28 sm:px-6">
        <PlatformSettingsManager section={section as SettingsSectionKey} />
      </main>
    </div>
  );
}
