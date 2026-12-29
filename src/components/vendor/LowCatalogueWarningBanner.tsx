'use client';

import { AlertTriangle, ArrowRight } from 'lucide-react';

interface LowCatalogueWarningBannerProps {
  currentCount: number;
  minRequired: number;
  totalShelfCount?: number;
  isKn?: boolean;
  isStoreApproved?: boolean;
  ctaLabel: string;
  onAction: () => void;
}

/**
 * Shared persistent low-catalogue warning rendered on both Inventory -> My Shelf and Seller Home
 * whenever the store's eligible shelf count is below `minProductsBeforeSubmission`.
 */
export function LowCatalogueWarningBanner({
  currentCount,
  minRequired,
  totalShelfCount,
  isKn = false,
  isStoreApproved = false,
  ctaLabel,
  onAction,
}: LowCatalogueWarningBannerProps) {
  if (!Number.isFinite(minRequired) || minRequired <= 0 || currentCount >= minRequired) {
    return null;
  }

  const remaining = Math.max(0, minRequired - currentCount);
  const showShelfNote =
    isStoreApproved &&
    typeof totalShelfCount === 'number' &&
    totalShelfCount > currentCount;

  return (
    <div
      role="status"
      className="flex w-full min-w-0 max-w-full flex-col gap-2 rounded-2xl border border-accent/40 bg-accent-surface p-3 text-xs text-accent-ink sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-[1.5] text-accent-ink tabular-nums">
            {isKn
              ? isStoreApproved
                ? `ಕನಿಷ್ಠ ${minRequired} ಸಕ್ರಿಯ ಉತ್ಪನ್ನಗಳು ಅಗತ್ಯವಿದೆ`
                : `ಅಂಗಡಿ ಪರಿಶೀಲನೆಗೆ ಕನಿಷ್ಠ ${minRequired} ಉತ್ಪನ್ನಗಳು ಅಗತ್ಯವಿದೆ`
              : isStoreApproved
                ? `Minimum ${minRequired} active items required`
                : `Minimum ${minRequired} items required to submit your store for review`}
          </p>
          <p className="mt-0.5 leading-[1.55] text-accent-ink tabular-nums">
            {isKn
              ? showShelfNote
                ? `ನಿಮ್ಮಲ್ಲಿ ${currentCount} ಸಕ್ರಿಯ (${totalShelfCount} ಶೆಲ್ಫ್‌ನಲ್ಲಿ) ಇವೆ — ಇನ್ನೂ ${remaining} ಸೇರಿಸಿ ಅಥವಾ ಸಕ್ರಿಯಗೊಳಿಸಿ.`
                : isStoreApproved
                  ? `ನಿಮ್ಮಲ್ಲಿ ${currentCount} ಸಕ್ರಿಯ ಇವೆ — ಇನ್ನೂ ${remaining} ಸೇರಿಸಿ ಅಥವಾ ಸಕ್ರಿಯಗೊಳಿಸಿ.`
                  : `ನಿಮ್ಮಲ್ಲಿ ${currentCount} ಇವೆ — ಇನ್ನೂ ${remaining} ಸೇರಿಸಿ.`
              : showShelfNote
                ? `You have ${currentCount} active (${totalShelfCount} on shelf)—add or unpause ${remaining} more.`
                : isStoreApproved
                  ? `You have ${currentCount} active—add or unpause ${remaining} more.`
                  : `You have ${currentCount}—add ${remaining} more.`}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-brand px-3.5 text-xs font-bold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] sm:w-auto"
      >
        <span>{ctaLabel}</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
