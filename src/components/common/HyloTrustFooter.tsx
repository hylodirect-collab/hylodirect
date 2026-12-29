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
  const rawCredit = (config.footerCreditCopy || 'Crafted with care').trim();
  const creditCopy =
    rawCredit.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').trim() ||
    'Crafted with care';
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
        className={`flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface/90 px-3.5 py-2.5 text-center ${className}`}
      >
        <ShieldCheck className="h-4 w-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
        <p className="min-w-0 text-xs font-normal text-ink-secondary">
          {variant === 'admin' ? (
            <span className="font-semibold text-brand dark:text-info">
              {compactMessage}
            </span>
          ) : (
            <>
              <span className="font-semibold text-brand dark:text-info">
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
      className={`rounded-2xl border border-line bg-surface px-4 py-5 text-center sm:px-6 ${className}`}
    >
      <div className="flex items-center justify-center gap-2">
        <HyloDirectLogo className="h-8 w-8 shrink-0" />
        <span className="text-base font-semibold tracking-tight text-brand dark:text-info">
          Hylo<span className="text-accent">Direct</span>
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-success/30 bg-success-surface px-2 py-0.5 text-xs font-medium text-success">
          <BadgeCheck className="h-3 w-3 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
          {isKn ? 'ಪರಿಶೀಲಿತ' : 'Verified'}
        </span>
      </div>

      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-ink-secondary [&:lang(kn)]:leading-[1.55]">
        {customMessage ||
          (isKn
            ? 'ನಿಮ್ಮ ಪಟ್ಟಣದ ವಿಶ್ವಾಸಾರ್ಹ ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ'
            : 'Trusted local commerce in your town')}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-ink-secondary">
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface-subtle px-2.5 py-1">
          <Store className="h-3 w-3 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
          {copy.badges[0]}
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface-subtle px-2.5 py-1">
          <Lock className="h-3 w-3 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
          {copy.badges[1]}
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface-subtle px-2.5 py-1">
          <CircleDollarSign className="h-3 w-3 shrink-0 text-accent" strokeWidth={1.75} aria-hidden="true" />
          {copy.badges[2]}
        </span>
      </div>

      <nav
        aria-label={isKn ? 'ಸಹಾಯ ಮತ್ತು ನೀತಿ ಲಿಂಕ್‌ಗಳು' : 'Support and policy links'}
        className="mt-3.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-line pt-3 text-xs font-semibold text-ink-secondary"
      >
        <Link href={`/${locale}/help`} className="hover:text-brand hover:underline dark:hover:text-info">
          {copy.links.help}
        </Link>
        <span aria-hidden="true" className="text-line-strong">•</span>
        <Link href={`/${locale}/refunds`} className="hover:text-brand hover:underline dark:hover:text-info">
          {copy.links.refund}
        </Link>
        <span aria-hidden="true" className="text-line-strong">•</span>
        <Link href={`/${locale}/terms-of-service`} className="hover:text-brand hover:underline dark:hover:text-info">
          {copy.links.terms}
        </Link>
        <span aria-hidden="true" className="text-line-strong">•</span>
        <Link href={`/${locale}/privacy-policy`} className="hover:text-brand hover:underline dark:hover:text-info">
          {copy.links.privacy}
        </Link>
        <span aria-hidden="true" className="text-line-strong">•</span>
        <Link href={`/${locale}/partner-terms`} className="hover:text-brand hover:underline dark:hover:text-info">
          {isKn ? 'ಪಾಲುದಾರ ನಿಯಮಗಳು' : 'Partner Terms'}
        </Link>
        <span aria-hidden="true" className="text-line-strong">•</span>
        <Link href={`/${locale}/delete-account`} className="hover:text-brand hover:underline dark:hover:text-info">
          {isKn ? 'ಖಾತೆ ಅಳಿಸಿ' : 'Delete Account'}
        </Link>
        <span aria-hidden="true" className="text-line-strong">•</span>
        <Link href={`/${locale}/account/contact`} className="hover:text-brand hover:underline dark:hover:text-info">
          {copy.links.contact}
        </Link>
      </nav>

      <p className="mt-1.5 text-xs font-medium text-muted">
        {creditCopy} · © {COMPANY_CONFIG.companyName} · {isKn ? 'ಭಾರತದ ಸ್ಥಳೀಯ ಪಟ್ಟಣಗಳಿಗಾಗಿ' : 'Built for local towns across India'}
      </p>
    </footer>
  );
}
