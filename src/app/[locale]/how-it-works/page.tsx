'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  LayoutGrid,
  ShieldCheck,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { StatusPill } from '@/components/common/BrandUI';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HOW_IT_WORKS_CUSTOMER_STEPS } from '@/components/storefront/HowItWorksStrip';

const SELLER_STEPS = [
  {
    step: '1',
    titleEn: 'Sign in with mobile OTP or Google',
    titleKn: 'ಮೊಬೈಲ್ OTP ಅಥವಾ Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಆಗಿ',
    descEn: 'Verify your number once and auto-fill store details from GSTIN or PAN.',
    descKn: 'ಒಮ್ಮೆ ಸಂಖ್ಯೆ ದೃಢೀಕರಿಸಿ, GSTIN ಅಥವಾ PAN ಮೂಲಕ ವಿವರಗಳನ್ನು ಸ್ವಯಂ-ಭರ್ತಿ ಮಾಡಿ.',
  },
  {
    step: '2',
    titleEn: 'Pick from Master Catalogue or add your SKUs',
    titleKn: 'ಮಾಸ್ಟರ್ ಪಟ್ಟಿಯಿಂದ ಆರಿಸಿ ಅಥವಾ ಹೊಸ ಉತ್ಪನ್ನ ಸೇರಿಸಿ',
    descEn: 'Select everyday staples in 1 click, set your store price & stock, and submit for quick approval.',
    descKn: 'ನಿಮ್ಮ ಬೆಲೆ ಮತ್ತು ಸ್ಟಾಕ್ ನಿಗದಿಪಡಿಸಿ ತ್ವರಿತ ಅನುಮೋದನೆಗೆ ಸಲ್ಲಿಸಿ.',
  },
  {
    step: '3',
    titleEn: 'Accept orders & get direct UPI payments',
    titleKn: 'ಆರ್ಡರ್ ಒಪ್ಪಿ ನೇರ UPI ಪಾವತಿ ಪಡೆಯಿರಿ',
    descEn: 'Keep complete control over stock, delivery vs pickup, and receive direct buyer UPI payouts.',
    descKn: 'ಸ್ಟಾಕ್ ಮತ್ತು ಡೆಲಿವರಿ ನಿಯಂತ್ರಣದೊಂದಿಗೆ ನೇರ UPI ಪಾವತಿ ಪಡೆಯಿರಿ.',
  },
];

export default function HowItWorksPage() {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const { user } = useAuthSession();

  return (
    <div className="hd-smart-bg min-h-screen pb-24 sm:pb-12">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href={`/${locale}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to Market'}</span>
            </Link>
            <div className="flex items-center gap-2">
              <HyloDirectLogo className="h-8 w-8 shrink-0" />
              <span className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 sm:text-base">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
            </div>
          </div>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6 sm:px-6">
        <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <StatusPill tone="accent">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {isKn ? 'ಪಾರದರ್ಶಕ ಸ್ಥಳೀಯ ವಾಣಿಜ್ಯ' : 'Local Commerce, Simplified'}
          </StatusPill>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-3xl">
            {isKn ? 'HyloDirect ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ' : 'How HyloDirect Works'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {isKn
              ? 'ನಿಮ್ಮ ಊರಿನ ವಿಶ್ವಾಸಾರ್ಹ ಕಿರಾಣಿ, ಬೇಕರಿ, ಮೆಡಿಕಲ್ ಮತ್ತು ದಿನಸಿ ಅಂಗಡಿಗಳಿಂದ ನೇರವಾಗಿ ಆರ್ಡರ್ ಮಾಡಿ — ಮುಂಗಡ ಪಾವತಿ ಅಪಾಯವಿಲ್ಲದೆ.'
              : 'Order directly from trusted neighbourhood stores in your town with zero hidden markups and zero advance-payment risk.'}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:inline-grid sm:gap-3">
            <Link
              href={`/${locale}/stores`}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-2.5 py-2.5 text-center text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] sm:px-4 sm:text-xs"
            >
              <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{isKn ? 'ಎಲ್ಲಾ ಅಂಗಡಿಗಳು' : 'Browse All Stores'}</span>
            </Link>
            <Link
              href={`/${locale}/categories`}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2.5 text-center text-xs font-extrabold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 sm:px-4 sm:text-xs"
            >
              <LayoutGrid className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
              <span className="truncate">{isKn ? 'ವರ್ಗಗಳನ್ನು ನೋಡಿ' : 'Explore Categories'}</span>
            </Link>
          </div>
        </section>

        <section aria-labelledby="for-shoppers-heading" className="space-y-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
            <h2 id="for-shoppers-heading" className="text-lg font-extrabold text-slate-950 dark:text-slate-50">
              {isKn ? 'ಗ್ರಾಹಕರಿಗಾಗಿ — 3 ಸರಳ ಹಂತಗಳು' : 'For Customers — 3 Simple Steps'}
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {HOW_IT_WORKS_CUSTOMER_STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div key={st.stepNumber} className="rounded-2xl border border-line bg-surface p-5 transition hover:border-line-strong">
                  <div className="flex items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1E3A8A] text-xs font-extrabold text-[#F59E0B]">
                      {st.stepNumber}
                    </span>
                    <Icon className="h-5 w-5 text-[#10B981]" aria-hidden="true" />
                  </div>
                  <h3 className="mt-3 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                    {isKn ? st.titleKn : st.titleEn}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {isKn ? st.hintKn : st.hintEn}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="for-sellers-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BadgeCheck className="h-5 w-5 text-[#10B981]" aria-hidden="true" />
              <h2 id="for-sellers-heading" className="text-lg font-extrabold text-slate-950 dark:text-slate-50">
                {isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕರಿಗಾಗಿ' : 'For Store Owners'}
              </h2>
            </div>
            <Link
              href={`/${locale}/vendor/onboarding`}
              className="inline-flex items-center gap-1 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:underline"
            >
              <span>{isKn ? 'ನಿಮ್ಮ ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ' : 'Start seller onboarding'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {SELLER_STEPS.map((st) => (
              <div key={st.step} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                  <span className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                    {isKn ? `ಹಂತ ${st.step}` : `Step ${st.step}`}
                  </span>
                </div>
                <h3 className="mt-2.5 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  {isKn ? st.titleKn : st.titleEn}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {isKn ? st.descKn : st.descEn}
                </p>
              </div>
            ))}
          </div>
        </section>

        <HyloTrustFooter locale={locale} variant="customer" className="mt-6" />
      </main>

      <CustomerBottomDock locale={locale} activeTab="home" user={user} userRole={user?.role || 'customer'} />
    </div>
  );
}
