/**
 * Build-time pure-static design configuration for HyloDirect.
 *
 * Rules:
 * - Zero Firestore/API calls, zero React hooks/context/providers.
 * - Full static literal Tailwind v4 class strings only (never template strings).
 * - Semantic tokens map directly to `@theme inline` declarations in `src/app/globals.css`.
 */

export type StatusPillTone =
  | 'brand'
  | 'accent'
  | 'success'
  | 'danger'
  | 'info'
  | 'neutral';

export const STATUS_PILL_TONES: Record<StatusPillTone, string> = {
  brand:
    'border-brand/25 bg-info-surface text-brand dark:border-info/35 dark:text-info',
  accent:
    'border-accent/40 bg-accent-surface text-accent-ink dark:border-accent/35',
  success:
    'border-success/30 bg-success-surface text-success dark:border-success/35',
  danger:
    'border-danger/30 bg-danger-surface text-danger dark:border-danger/35',
  info:
    'border-info/30 bg-info-surface text-info dark:border-info/35',
  neutral:
    'border-line-strong bg-surface-subtle text-ink-secondary dark:border-line dark:text-ink',
};

export type NoticeCategory =
  | 'Power'
  | 'Water'
  | 'Market'
  | 'Holiday'
  | 'Traffic';

export const NOTICE_CATEGORY_STYLES: Record<NoticeCategory, string> = {
  Power:
    'border-accent/40 bg-accent-surface text-accent-ink dark:border-accent/35',
  Water:
    'border-info/30 bg-info-surface text-info dark:border-info/35',
  Market:
    'border-success/30 bg-success-surface text-success dark:border-success/35',
  Holiday:
    'border-line-strong bg-surface-subtle text-ink-secondary dark:border-line dark:text-ink',
  Traffic:
    'border-danger/30 bg-danger-surface text-danger dark:border-danger/35',
};

export type PlanBadgeKey = 'starter' | 'growth' | 'power';

/**
 * Canonical subscription plan badge styles.
 * Callers resolve unknown keys with:
 * `PLAN_BADGE_STYLES[key] ?? PLAN_BADGE_STYLES.starter`
 */
export const PLAN_BADGE_STYLES: Record<PlanBadgeKey, string> = {
  starter:
    'border-line-strong bg-surface-subtle text-ink-secondary dark:border-line dark:text-ink',
  growth:
    'border-info/30 bg-info-surface text-info dark:border-info/35',
  power:
    'border-accent/40 bg-accent-surface text-accent-ink dark:border-accent/35',
};
