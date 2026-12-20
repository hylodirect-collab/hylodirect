'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { PlatformSettingsManager } from '@/components/admin/PlatformSettingsManager';

export default function AdminSettingsHubPage() {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';

  return (
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <Link
            href={`/${locale}/admin`}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-extrabold text-[#1E3A8A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Admin Console</span>
          </Link>
          <span className="text-xs font-extrabold text-slate-700">Platform Settings</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 py-4 pb-20 sm:px-6">
        <PlatformSettingsManager section="hub" />
      </main>
    </div>
  );
}
