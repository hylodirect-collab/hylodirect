export type ListingSkeletonVariant = 'listing' | 'notice' | 'strip';

export interface ListingSkeletonProps {
  variant?: ListingSkeletonVariant;
  count?: number;
  className?: string;
}

/**
 * Exact-geometry skeleton placeholders matching ListingCard, VerifiedNoticeCard,
 * and TodayInTownStrip dimensions to prevent layout shift.
 */
export function ListingSkeleton({
  variant = 'listing',
  count = 1,
  className = '',
}: ListingSkeletonProps) {
  const items = Array.from({ length: Math.max(1, count) });

  if (variant === 'strip') {
    return (
      <div aria-hidden="true" className={`space-y-2.5 ${className}`}>
        {items.map((_, idx) => (
          <div
            key={idx}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3"
          >
            <div className="h-2.5 w-2.5 shrink-0 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <div className="h-3 w-24 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
                <div className="h-3 w-16 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              </div>
              <div className="h-3.5 w-4/5 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="h-8 w-8 shrink-0 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'notice') {
    return (
      <div aria-hidden="true" className={`space-y-3 ${className}`}>
        {items.map((_, idx) => (
          <div
            key={idx}
            className="space-y-3 rounded-2xl border border-line bg-surface p-4"
          >
            <div className="flex items-center gap-2">
              <div className="h-6 w-20 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              <div className="h-6 w-28 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="space-y-2">
              <div className="h-4 w-5/6 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              <div className="h-3.5 w-full rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              <div className="h-3.5 w-2/3 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="h-8 w-full rounded-xl bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            <div className="flex items-center gap-2 border-t border-line pt-2.5">
              <div className="h-3 w-24 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              <div className="h-3 w-36 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
              <div className="h-10 w-32 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              <div className="flex items-center gap-1.5">
                <div className="h-10 w-20 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
                <div className="h-10 w-10 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={`contents ${className}`}>
      {items.map((_, idx) => (
        <div
          key={idx}
          className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface"
        >
          <div className="aspect-[4/3] w-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
          <div className="flex flex-1 flex-col gap-2.5 p-3">
            <div className="h-4 w-1/2 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            <div className="h-3.5 w-5/6 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            <div className="flex gap-1.5">
              <div className="h-5 w-16 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              <div className="h-5 w-20 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2">
              <div className="h-3 w-20 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
              <div className="h-5 w-16 rounded-full bg-surface-subtle animate-pulse motion-reduce:animate-none" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
