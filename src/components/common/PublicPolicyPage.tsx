import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { PolicySupportView } from '@/components/customer/PolicySupportView';
import type { PublicPolicyRoute } from '@/lib/seo/policy-metadata';
import { getPublicPolicySection } from '@/lib/seo/policy-metadata';

export function PublicPolicyPage({
  locale,
  route,
}: {
  locale: 'en' | 'kn';
  route: PublicPolicyRoute;
}) {
  const isKn = locale === 'kn';

  return (
    <div className="min-h-screen min-h-[100svh] bg-slate-50 dark:bg-slate-950 pb-[env(safe-area-inset-bottom)]">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4">
          <Link href={`/${locale}`} className="flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A]">
            <HyloDirectLogo className="h-9 w-9 shrink-0" />
            <span className="truncate text-base font-extrabold tracking-tight text-[#1E3A8A] dark:text-blue-300">
              Hylo<span className="text-[#F59E0B]">Direct</span>
            </span>
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 pb-10">
        <Link
          href={`/${locale}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-bold text-[#1E3A8A] dark:text-blue-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {isKn ? 'ಶಾಪಿಂಗ್‌ಗೆ ಹಿಂತಿರುಗಿ' : 'Back to shopping'}
        </Link>

        <PolicySupportView section={getPublicPolicySection(route)} locale={locale} />

        <div className="mt-8">
          <HyloTrustFooter locale={locale} />
        </div>
      </main>
    </div>
  );
}
