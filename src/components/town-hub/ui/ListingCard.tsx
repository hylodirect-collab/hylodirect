'use client';

import { Bookmark, CheckCircle2, MapPin, type LucideIcon } from 'lucide-react';
import { StatusPill, type StatusTone } from '@/components/common/BrandUI';
import { ExpiryBadge, type ExpiryBadgeLabels } from '@/components/town-hub/ui/ExpiryBadge';
import {
  MediaCarousel,
  type MediaCarouselItem,
  type MediaEmptyTone,
} from '@/components/town-hub/ui/MediaCarousel';

export interface ListingCardProps {
  media: MediaCarouselItem[];
  mediaFallbackLabel: string;
  emptyIcon?: LucideIcon;
  emptyTone?: MediaEmptyTone;
  title: string;
  priceLabel: string;
  secondaryPriceLabel?: string;
  mrpLabel?: string;
  discountLabel?: string;
  metaPills?: string[];
  trustChecks?: string[];
  area: string;
  statusLabel?: string;
  statusTone?: StatusTone;
  expiresAt?: string | number | Date;
  expiryNow?: string | number | Date;
  expiryLabels?: ExpiryBadgeLabels;
  isSaved?: boolean;
  saveLabel: string;
  isInactive?: boolean;
  partnerCreditLabel?: string;
  priorityMedia?: boolean;
  onSave?: () => void;
  onOpen: () => void;
  className?: string;
}

/**
 * Photo-first swipeable listing card aligned to HyloDirect tokens.
 * Supports Populated, Inactive, Saved, and wide currency ranges at 360px width.
 */
export function ListingCard({
  media,
  mediaFallbackLabel,
  emptyIcon,
  emptyTone = 'neutral',
  title,
  priceLabel,
  secondaryPriceLabel,
  mrpLabel,
  discountLabel,
  metaPills = [],
  trustChecks = [],
  area,
  statusLabel,
  statusTone = 'neutral',
  expiresAt,
  expiryNow,
  expiryLabels,
  isSaved = false,
  saveLabel,
  isInactive = false,
  partnerCreditLabel,
  priorityMedia = false,
  onSave,
  onOpen,
  className = '',
}: ListingCardProps) {
  const visibleMeta = metaPills.slice(0, 3);
  const visibleTrust = trustChecks.slice(0, 2);

  return (
    <article
      className={`group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xs transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-line-strong hover:shadow-sm ${
        isInactive ? 'opacity-75' : ''
      } ${className}`}
    >
      <div className="relative w-full">
        <MediaCarousel
          images={media}
          fallbackLabel={mediaFallbackLabel}
          emptyIcon={emptyIcon}
          emptyTone={emptyTone}
          compactEmpty
          priority={priorityMedia}
          imageClassName={isInactive ? 'grayscale-[0.6]' : ''}
        />

        {statusLabel && (
          <div className="pointer-events-none absolute top-2 left-2 z-10 max-w-[65%]">
            <StatusPill tone={statusTone} className="leading-[1.5]">
              <span className="truncate">{statusLabel}</span>
            </StatusPill>
          </div>
        )}

        {onSave && (
          <button
            type="button"
            onClick={onSave}
            aria-label={saveLabel}
            aria-pressed={isSaved}
            className="absolute top-1.5 right-1.5 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition duration-150 ease-out active:scale-[0.98] ${
                isSaved
                  ? 'border-brand/30 bg-brand text-white dark:border-info/40 dark:bg-info dark:text-canvas'
                  : 'border-line/70 bg-surface/90 text-ink backdrop-blur-xs hover:bg-surface'
              }`}
            >
              <Bookmark
                className="h-4 w-4"
                strokeWidth={isSaved ? 2 : 1.75}
                fill={isSaved ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            </span>
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 flex-col gap-2 p-3 text-left transition duration-150 ease-out active:scale-[0.98] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-base font-bold leading-[1.5] text-ink tabular-nums">
            {priceLabel}
          </span>
          {secondaryPriceLabel && (
            <span className="text-xs font-medium leading-[1.5] text-ink-secondary tabular-nums">
              {secondaryPriceLabel}
            </span>
          )}
          {mrpLabel && (
            <span className="text-xs font-normal leading-[1.5] text-muted line-through tabular-nums">
              {mrpLabel}
            </span>
          )}
          {discountLabel && (
            <span className="rounded-full border border-accent/35 bg-accent-surface px-2 py-0.5 text-xs font-semibold leading-[1.5] text-accent-ink tabular-nums">
              {discountLabel}
            </span>
          )}
        </div>

        <h3 className="line-clamp-2 min-w-0 text-sm font-semibold leading-[1.55] text-ink">
          {title}
        </h3>

        {visibleMeta.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {visibleMeta.map((pill, idx) => (
              <span
                key={`${pill}-${idx}`}
                className="max-w-full truncate rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-medium leading-[1.5] text-ink-secondary"
              >
                {pill}
              </span>
            ))}
          </div>
        )}

        {visibleTrust.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {visibleTrust.map((check, idx) => (
              <span
                key={`${check}-${idx}`}
                className="inline-flex min-w-0 max-w-full items-center gap-1 text-xs font-medium leading-[1.5] text-success"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{check}</span>
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
          <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-xs font-medium leading-[1.5] text-muted">
            <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{area}</span>
          </span>

          {expiresAt !== undefined && expiryNow !== undefined && expiryLabels && (
            <ExpiryBadge
              expiresAt={expiresAt}
              now={expiryNow}
              labels={expiryLabels}
            />
          )}
        </div>

        {partnerCreditLabel && (
          <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-xs font-medium leading-[1.5] text-muted">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{partnerCreditLabel}</span>
          </span>
        )}
      </button>
    </article>
  );
}
