'use client';

import { AlertTriangle, ArrowRight } from 'lucide-react';

interface LowCatalogueWarningBannerProps {
  currentCount: number;
  minRequired: number;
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
  isKn = false,
  isStoreApproved = false,
  ctaLabel,
  onAction,
}: LowCatalogueWarningBannerProps) {
  if (!Number.isFinite(minRequired) || minRequired <= 0 || currentCount >= minRequired) {
    return null;
  }

  const remaining = Math.max(0, minRequired - currentCount);

  return (
    <div
      role="status"
      className="flex w-full min-w-0 max-w-full flex-col gap-2 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/55 p-3 text-xs text-amber-950 dark:text-amber-200 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="font-extrabold text-amber-950 dark:text-amber-200">
            {isKn
              ? `ಕನಿಷ್ಠ ${minRequired} ಉತ್ಪನ್ನಗಳು ಅಗತ್ಯವಿದೆ`
              : `Minimum ${minRequired} items required${isStoreApproved ? ' on shelf' : ' to submit your store for review'}`}
          </p>
          <p className="mt-0.5 text-amber-900 dark:text-amber-200">
            {isKn
              ? `ನಿಮ್ಮಲ್ಲಿ ${currentCount} ಇವೆ — ಇನ್ನೂ ${remaining} ಸೇರಿಸಿ.`
              : `Minimum ${minRequired} items required${isStoreApproved ? '' : ' to submit your store for review'}. You have ${currentCount}—add ${remaining} more.`}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold whitespace-nowrap text-[#F59E0B] hover:bg-[#14295F] sm:w-auto"
      >
        <span>{ctaLabel}</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
    </div>
  );
}
