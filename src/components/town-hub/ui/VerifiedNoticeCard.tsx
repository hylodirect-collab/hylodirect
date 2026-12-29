'use client';

import { useState } from 'react';
import {
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Droplets,
  Flag,
  Share2,
  Store,
  ThumbsDown,
  ThumbsUp,
  TrafficCone,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { StatusPill } from '@/components/common/BrandUI';
import { NOTICE_CATEGORY_STYLES, type NoticeCategory } from '@/lib/design-config';

export interface NoticePartnerCredit {
  name: string;
  label: string;
  disclosureTitle: string;
  disclosureBody: string;
}

export interface VerifiedNoticeCardProps {
  category: NoticeCategory;
  categoryLabel: string;
  verifiedLabel: string;
  title: string;
  body: string;
  windowText?: string;
  sourceLabel: string;
  verifiedAtLabel: string;
  partnerCredit?: NoticePartnerCredit;
  shareLabel: string;
  reportLabel: string;
  helpfulLabel?: string;
  notHelpfulLabel?: string;
  helpfulCount?: number;
  notHelpfulCount?: number;
  myVote?: 'helpful' | 'not_helpful' | null;
  voteBusy?: boolean;
  onVote?: (vote: 'helpful' | 'not_helpful') => void;
  inactiveLabel?: string;
  isInactive?: boolean;
  onShare: () => void;
  onReport: () => void;
  className?: string;
}

const NOTICE_CATEGORY_ICONS: Record<NoticeCategory, LucideIcon> = {
  Power: Zap,
  Water: Droplets,
  Market: Store,
  Holiday: CalendarDays,
  Traffic: TrafficCone,
};

/**
 * Calm editorial anti-rumor notice card with verification badge,
 * optional community partner disclosure sheet, and 44px Share/Report controls.
 */
export function VerifiedNoticeCard({
  category,
  categoryLabel,
  verifiedLabel,
  title,
  body,
  windowText,
  sourceLabel,
  verifiedAtLabel,
  partnerCredit,
  shareLabel,
  reportLabel,
  helpfulLabel,
  notHelpfulLabel,
  helpfulCount = 0,
  notHelpfulCount = 0,
  myVote = null,
  voteBusy = false,
  onVote,
  inactiveLabel,
  isInactive = false,
  onShare,
  onReport,
  className = '',
}: VerifiedNoticeCardProps) {
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const CategoryIcon = NOTICE_CATEGORY_ICONS[category];

  return (
    <article
      className={`flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-4 transition duration-150 ease-out ${
        isInactive ? 'opacity-75' : ''
      } ${className}`}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium leading-[1.5] ${NOTICE_CATEGORY_STYLES[category]}`}
          >
            <CategoryIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{categoryLabel}</span>
          </span>

          <StatusPill tone={isInactive ? 'neutral' : 'success'} className="leading-[1.5]">
            <BadgeCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{isInactive && inactiveLabel ? inactiveLabel : verifiedLabel}</span>
          </StatusPill>
        </div>
      </div>

      <div className="min-w-0 space-y-1.5">
        <h3 className="line-clamp-2 text-base font-semibold leading-[1.5] text-ink">
          {title}
        </h3>
        <p className="text-sm font-normal leading-[1.6] text-ink-secondary">
          {body}
        </p>
        {windowText && (
          <p className="rounded-xl border border-line bg-surface-subtle px-3 py-2 text-xs font-semibold leading-[1.5] text-ink tabular-nums">
            {windowText}
          </p>
        )}
      </div>

      <div className="min-w-0 space-y-1 border-t border-line pt-2.5 text-xs leading-[1.5] text-muted">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="shrink-0 font-medium tabular-nums">{verifiedAtLabel}</span>
          <span aria-hidden="true" className="h-1 w-1 shrink-0 rounded-full bg-line-strong" />
          <span className="min-w-0 truncate">{sourceLabel}</span>
        </div>

        {partnerCredit && (
          <button
            type="button"
            onClick={() => setDisclosureOpen(true)}
            className="inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-lg text-left text-xs font-medium leading-[1.5] text-ink-secondary transition duration-150 ease-out hover:text-ink active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-success"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="min-w-0 truncate underline decoration-line-strong underline-offset-2">
              {partnerCredit.label}: {partnerCredit.name}
            </span>
          </button>
        )}
      </div>

      <div className="space-y-2 border-t border-line pt-2">
        {onVote && helpfulLabel && notHelpfulLabel && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={voteBusy}
              aria-pressed={myVote === 'helpful'}
              onClick={() => onVote('helpful')}
              className={`inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold leading-[1.5] transition duration-150 ease-out active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                myVote === 'helpful'
                  ? 'border-brand/40 bg-info-surface text-brand dark:border-info/50 dark:text-info'
                  : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
              }`}
            >
              <ThumbsUp
                className="h-4 w-4 shrink-0"
                strokeWidth={myVote === 'helpful' ? 2 : 1.75}
                aria-hidden="true"
              />
              <span className="truncate">{helpfulLabel}</span>
              <span className="shrink-0 tabular-nums">{helpfulCount}</span>
            </button>
            <button
              type="button"
              disabled={voteBusy}
              aria-pressed={myVote === 'not_helpful'}
              onClick={() => onVote('not_helpful')}
              className={`inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold leading-[1.5] transition duration-150 ease-out active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                myVote === 'not_helpful'
                  ? 'border-danger/40 bg-danger-surface text-danger'
                  : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
              }`}
            >
              <ThumbsDown
                className="h-4 w-4 shrink-0"
                strokeWidth={myVote === 'not_helpful' ? 2 : 1.75}
                aria-hidden="true"
              />
              <span className="truncate">{notHelpfulLabel}</span>
              <span className="shrink-0 tabular-nums">{notHelpfulCount}</span>
            </button>
          </div>
        )}

        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onShare}
            className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:border-line-strong hover:bg-surface-subtle active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Share2 className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{shareLabel}</span>
          </button>
          <button
            type="button"
            onClick={onReport}
            className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink-secondary transition duration-150 ease-out hover:border-danger/35 hover:bg-danger-surface hover:text-danger active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Flag className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{reportLabel}</span>
          </button>
        </div>
      </div>

      {partnerCredit && (
        <ActionBottomSheet
          open={disclosureOpen}
          onClose={() => setDisclosureOpen(false)}
          title={partnerCredit.disclosureTitle}
          subtitle={partnerCredit.name}
        >
          <p className="text-sm font-normal leading-[1.6] text-ink-secondary">
            {partnerCredit.disclosureBody}
          </p>
        </ActionBottomSheet>
      )}
    </article>
  );
}
