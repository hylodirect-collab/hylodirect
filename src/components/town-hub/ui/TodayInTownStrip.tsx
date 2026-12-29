'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export type TownStripSeverity = 'calm' | 'advisory' | 'urgent';

export interface TodayInTownStripProps {
  townId: string;
  townName: string;
  summary: string;
  severity?: TownStripSeverity;
  updatedAtLabel: string;
  ctaHref: string;
  ariaLabel: string;
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  className?: string;
}

const SEVERITY_DOT_CLASSES: Record<TownStripSeverity, string> = {
  calm: 'bg-success',
  advisory: 'bg-accent',
  urgent: 'bg-danger',
};

const SEVERITY_BAR_CLASSES: Record<TownStripSeverity, string> = {
  calm: 'border-l-success',
  advisory: 'border-l-accent',
  urgent: 'border-l-danger',
};

/**
 * Compact pinned civic pulse strip scannable in 3 seconds.
 * All town labels and copy derive strictly from caller props.
 */
export function TodayInTownStrip({
  townId,
  townName,
  summary,
  severity = 'calm',
  updatedAtLabel,
  ctaHref,
  ariaLabel,
  onClick,
  className = '',
}: TodayInTownStripProps) {
  return (
    <Link
      href={ctaHref}
      onClick={onClick}
      data-town-id={townId}
      aria-label={ariaLabel}
      className={`group flex min-h-[44px] w-full min-w-0 items-center gap-3 rounded-2xl border border-line border-l-[3px] bg-surface p-3 text-left shadow-xs transition duration-150 ease-out hover:border-line-strong active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${SEVERITY_BAR_CLASSES[severity]} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-2.5 w-2.5 shrink-0 rounded-full ${SEVERITY_DOT_CLASSES[severity]}`}
      />

      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="min-w-0 truncate text-xs font-bold leading-[1.5] text-ink">
            {townName}
          </span>
          <span
            aria-hidden="true"
            className="h-1 w-1 shrink-0 rounded-full bg-line-strong"
          />
          <span className="shrink-0 text-xs font-medium leading-[1.5] text-muted tabular-nums">
            {updatedAtLabel}
          </span>
        </span>
        <span className="mt-0.5 line-clamp-2 block text-sm font-normal leading-[1.55] text-ink-secondary">
          {summary}
        </span>
      </span>

      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-ink-secondary transition duration-150 ease-out group-hover:bg-info-surface group-hover:text-brand dark:group-hover:text-info"
      >
        <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
      </span>
    </Link>
  );
}
