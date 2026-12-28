'use client';

import Link from 'next/link';
import { BadgeCheck, CircleDollarSign, Lock, ShieldCheck, Store } from 'lucide-react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { HYLO_TRUST_COPY, type TrustVariant } from '@/lib/constants/trust';
import { COMPANY_CONFIG } from '@/lib/legal/legal-docs';

export interface HyloTrustFooterProps {
  locale: 'en' | 'kn';
  variant?: TrustVariant;
  /** Compact inline trust card for Checkout, Orders, and Account */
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
  const isKn = locale === 'kn';
  const { config } = usePublicConfig();
  const copy = HYLO_TRUST_COPY[variant][locale] || HYLO_TRUST_COPY[variant].en;
  const creditCopy = (config.footerCreditCopy || 'Crafted with ❤️').trim();
  const compactMessage =
    customMessage ||
    (variant === 'admin'
      ? isKn
        ? 'HyloDirect ನಿರ್ವಾಹಕ ಕನ್ಸೋಲ್ · ಸೂಪರ್ ಅಡ್ಮಿನ್'
        : 'HyloDirect Admin Console · Super Admin'
      : isKn
        ? 'ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು · ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ ಪಾವತಿ'
        : 'Verified local stores · Pay after acceptance');

  if (compact) {
    return (
      <footer
        aria-label={isKn ? 'HyloDirect ವಿಶ್ವಾಸಾರ್ಹತೆ ಮಾಹಿತಿ' : 'HyloDirect trust assurance'}
        className={`flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white/90 px-3.5 py-2.5 text-center dark:border-slate-700 dark:bg-slate-800/90 ${className}`}
      >
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
        <p className="min-w-0 text-xs font-normal text-slate-600 dark:text-slate-400">
          {variant === 'admin' ? (
            <span className="font-semibold text-[#1E3A8A] dark:text-blue-300">
              {compactMessage}
            </span>
          ) : (
            <>
              <span className="font-semibold text-[#1E3A8A] dark:text-blue-300">
                {isKn ? 'HyloDirect ಪರಿಶೀಲಿತ' : 'HyloDirect Verified'}
              </span>{' '}
              <span aria-hidden="true">·</span> {compactMessage}
            </>
          )}
        </p>
      </footer>
    );
  }

  return (
    <footer
      aria-label={isKn ? 'HyloDirect ವಿಶ್ವಾಸಾರ್ಹತೆ ಮಾಹಿತಿ' : 'HyloDirect trust & platform assurance'}
      className={`rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-5 text-center shadow-[0_6px_20px_-16px_rgba(15,23,42,0.16)] sm:px-6 ${className}`}
    >
      <div className="flex items-center justify-center gap-2">
        <HyloDirectLogo className="h-8 w-8 shrink-0" />
        <span className="text-base font-semibold tracking-tight text-[#1E3A8A] dark:text-blue-300">
          Hylo<span className="text-[#F59E0B]">Direct</span>
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/60">
          <BadgeCheck className="h-3 w-3 shrink-0 text-[#10B981]" aria-hidden="true" />
          {isKn ? 'ಪರಿಶೀಲಿತ' : 'Verified'}
        </span>
      </div>

      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        {customMessage ||
          (isKn
            ? 'ನಿಮ್ಮ ಪಟ್ಟಣದ ವಿಶ್ವಾಸಾರ್ಹ ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ'
            : 'Trusted local commerce in your town')}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-900">
          <Store className="h-3 w-3 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
          {copy.badges[0]}
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1">
          <Lock className="h-3 w-3 shrink-0 text-[#10B981]" aria-hidden="true" />
          {copy.badges[1]}
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1">
          <CircleDollarSign className="h-3 w-3 shrink-0 text-[#F59E0B]" aria-hidden="true" />
          {copy.badges[2]}
        </span>
      </div>

      <nav
        aria-label={isKn ? 'ಸಹಾಯ ಮತ್ತು ನೀತಿ ಲಿಂಕ್‌ಗಳು' : 'Support and policy links'}
        className="mt-3.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs font-semibold text-slate-600 dark:text-slate-300"
      >
        <Link href={`/${locale}/help`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
          {copy.links.help}
        </Link>
        <span aria-hidden="true" className="text-slate-300">•</span>
        <Link href={`/${locale}/refunds`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
          {copy.links.refund}
        </Link>
        <span aria-hidden="true" className="text-slate-300">•</span>
        <Link href={`/${locale}/terms-of-service`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
          {copy.links.terms}
        </Link>
        <span aria-hidden="true" className="text-slate-300">•</span>
        <Link href={`/${locale}/privacy-policy`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
          {copy.links.privacy}
        </Link>
        <span aria-hidden="true" className="text-slate-300">•</span>
        <Link href={`/${locale}/partner-terms`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
          {isKn ? 'ಪಾಲುದಾರ ನಿಯಮಗಳು' : 'Partner Terms'}
        </Link>
        <span aria-hidden="true" className="text-slate-300">•</span>
        <Link href={`/${locale}/delete-account`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
          {isKn ? 'ಖಾತೆ ಅಳಿಸಿ' : 'Delete Account'}
        </Link>
        <span aria-hidden="true" className="text-slate-300">•</span>
        <Link href={`/${locale}/account/contact`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
          {copy.links.contact}
        </Link>
      </nav>

      <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        {creditCopy} · © {COMPANY_CONFIG.companyName} · {isKn ? 'ಭಾರತದ ಸ್ಥಳೀಯ ಪಟ್ಟಣಗಳಿಗಾಗಿ' : 'Built for local towns across India'}
      </p>
    </footer>
  );
}
