'use client';

import type { ReactNode } from 'react';

export type CodeDigitStripTone = 'accent' | 'brand' | 'success';

export interface CodeDigitStripProps {
  /** Short alphanumeric code (e.g. 4–6 digit OTP / pickup PIN / RSVP pass). */
  code: string;
  /** Concise bold label on the left (e.g. "Pickup Code" or "Check-in Pass"). */
  label: string;
  /** Optional muted instruction beneath the label (e.g. "Share at the counter"). */
  sublabel?: string;
  /** Semantic soft-tint palette aligned to locked design tokens. */
  tone?: CodeDigitStripTone;
  /** Optional compact action slot rendered below the sublabel or beside the strip. */
  action?: ReactNode;
  className?: string;
}

const CONTAINER_TONES: Record<CodeDigitStripTone, string> = {
  accent:
    'border-accent/35 bg-accent-surface/85 dark:border-accent/30 dark:bg-accent/10',
  brand:
    'border-brand/25 bg-info-surface/85 dark:border-info/30 dark:bg-info/10',
  success:
    'border-success/30 bg-success-surface/85 dark:border-success/30 dark:bg-success/10',
};

const LABEL_TONES: Record<CodeDigitStripTone, string> = {
  accent: 'text-accent-ink dark:text-accent',
  brand: 'text-brand dark:text-info',
  success: 'text-success',
};

const BOX_TONES: Record<CodeDigitStripTone, string> = {
  accent: 'border-accent/30 bg-surface text-ink dark:border-accent/35',
  brand: 'border-brand/25 bg-surface text-ink dark:border-info/35',
  success: 'border-success/30 bg-surface text-ink dark:border-success/35',
};

/**
 * Shared boxed-digit strip for customer Pickup/Delivery OTP codes
 * and Town Hub 4-digit Event RSVP check-in passes.
 * Designed for crisp arm's-length legibility at 360px widths.
 */
export function CodeDigitStrip({
  code,
  label,
  sublabel,
  tone = 'accent',
  action,
  className = '',
}: CodeDigitStripProps) {
  const digits = String(code || '').trim().split('');

  return (
    <div
      className={`flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl border p-3 ${CONTAINER_TONES[tone]} ${className}`}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className={`text-xs font-bold leading-[1.45] ${LABEL_TONES[tone]}`}>
          {label}
        </p>
        {sublabel && (
          <p className="text-xs font-normal leading-[1.45] text-ink-secondary">
            {sublabel}
          </p>
        )}
        {action && <div className="pt-1">{action}</div>}
      </div>

      <div
        role="group"
        aria-label={`${label}: ${digits.join(' ')}`}
        className="flex shrink-0 items-center gap-1.5"
      >
        {digits.map((digit, index) => (
          <span
            key={`${digit}-${index}`}
            className={`inline-flex h-10 w-8.5 items-center justify-center rounded-xl border text-base font-bold leading-[1.2] tabular-nums shadow-2xs sm:h-11 sm:w-9.5 sm:text-lg ${BOX_TONES[tone]}`}
          >
            {digit}
          </span>
        ))}
      </div>
    </div>
  );
}
