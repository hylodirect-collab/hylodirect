'use client';

import Link from 'next/link';
import { BadgeCheck, Lock, ShieldCheck } from 'lucide-react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { HYLO_TRUST_COPY, type TrustVariant } from '@/lib/constants/trust';

export interface HyloTrustFooterProps {
  locale: 'en' | 'kn';
  variant?: TrustVariant;
  /** Compact visual mode for tightly focused flows like checkout or account */
  compact?: boolean;
  /** Optional custom reassurance copy override */
  customMessage?: string;
  className?: string;
}

export function HyloTrustFooter({
  locale,
  variant = 'customer',
  compact = false,
  customMessage,
  className = '',
}: HyloTrustFooterProps) {
  const { config } = usePublicConfig();
  const copy = HYLO_TRUST_COPY[variant][locale] || HYLO_TRUST_COPY[variant].en;
  const message = customMessage || copy.tagline;
  const creditCopy = (config.footerCreditCopy || 'Crafted with ❤️').trim();
  const compactMessage =
    customMessage ||
    (locale === 'kn'
      ? 'ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು · ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ ಪಾವತಿ'
      : 'Verified local stores · Pay after acceptance');

  return (
    <footer
      aria-label={locale === 'kn' ? 'HyloDirect ವಿಶ್ವಾಸಾರ್ಹತೆ ಮಾಹಿತಿ' : 'HyloDirect trust & platform assurance'}
      className={`rounded-3xl border border-slate-200/90 bg-white shadow-[0_8px_24px_-18px_rgba(15,23,42,0.18)] ${
        compact ? 'border-0 bg-transparent p-1 shadow-none' : 'p-5 sm:p-6'
      } ${className}`}
    >
      {compact ? (
        <div className="flex items-center gap-2 text-slate-600">
          <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-700">
              {locale === 'kn' ? 'HyloDirect ಪರಿಶೀಲಿತ' : 'HyloDirect Verified'}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500">{compactMessage}</p>
          </div>
        </div>
      ) : (
      <>
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2.5">
            <HyloDirectLogo className={compact ? 'h-8 w-8 shrink-0' : 'h-9 w-9 shrink-0'} />
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-extrabold tracking-tight text-[#1E3A8A]">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
              <span className="rounded-full bg-emerald-100/90 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                {locale === 'kn' ? 'ಪರಿಶೀಲಿತ' : 'Verified'}
              </span>
            </div>
          </div>

          <p className="max-w-2xl text-xs leading-relaxed text-slate-700">
            {message}
          </p>
        </div>

        {!compact && (
          <nav
            aria-label={locale === 'kn' ? 'ಸಹಾಯ ಮತ್ತು ನೀತಿ ಲಿಂಕ್‌ಗಳು' : 'Support and policy links'}
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-slate-700"
          >
            <Link
              href={`/${locale}/how-it-works`}
              className="inline-flex min-h-9 items-center text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {locale === 'kn' ? 'ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?' : 'How It Works'}
            </Link>
            <Link
              href={`/${locale}/stores`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {locale === 'kn' ? 'ಎಲ್ಲಾ ಅಂಗಡಿಗಳು' : 'All Stores'}
            </Link>
            <Link
              href={`/${locale}/categories`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {locale === 'kn' ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು' : 'Categories'}
            </Link>
            <Link
              href={`/${locale}/account/about`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {copy.links.about}
            </Link>
            <Link
              href={`/${locale}/account/help`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {copy.links.help}
            </Link>
            <Link
              href={`/${locale}/account/privacy`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {copy.links.privacy}
            </Link>
            <Link
              href={`/${locale}/account/terms`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {copy.links.terms}
            </Link>
            <Link
              href={`/${locale}/account/refund`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {copy.links.refund}
            </Link>
            <Link
              href={`/${locale}/account/contact`}
              className="inline-flex min-h-9 items-center hover:text-[#1E3A8A] hover:underline focus-visible:outline-2"
            >
              {copy.links.contact}
            </Link>
          </nav>
        )}
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-700">
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-slate-200/80">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
            <span>{copy.badges[0]}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-slate-200/80">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
            <span>{copy.badges[1]}</span>
          </span>
          {!compact && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-slate-200/80">
              <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
              <span>{copy.badges[2]}</span>
            </span>
          )}
        </div>

        <p className="text-[10.5px] font-semibold text-slate-500">
          {creditCopy} · {copy.rights}
        </p>
      </div>
      </>
      )}
    </footer>
  );
}
