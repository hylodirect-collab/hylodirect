'use client';

import { useCallback, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';

export interface MediaCarouselItem {
  src: string;
  alt: string;
}

export interface MediaCarouselProps {
  images: MediaCarouselItem[];
  fallbackLabel: string;
  priority?: boolean;
  className?: string;
  imageClassName?: string;
}

/**
 * Locked aspect-[4/3] photo carousel using native CSS scroll-snap.
 * Shows compact 1/N pill counter and hides dots when there is at most one image.
 */
export function MediaCarousel({
  images,
  fallbackLabel,
  priority = false,
  className = '',
  imageClassName = '',
}: MediaCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedSrcs, setFailedSrcs] = useState<Record<string, true>>({});

  const validCount = images.length;

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || el.clientWidth <= 0 || validCount <= 1) return;
    const next = Math.round(el.scrollLeft / el.clientWidth);
    const clamped = Math.max(0, Math.min(validCount - 1, next));
    setActiveIndex((prev) => (prev === clamped ? prev : clamped));
  }, [validCount]);

  const markFailed = useCallback((src: string) => {
    setFailedSrcs((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
  }, []);

  if (validCount === 0) {
    return (
      <div
        className={`relative flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 overflow-hidden bg-surface-subtle p-4 text-center text-muted ${className}`}
      >
        <ImageOff className="h-6 w-6 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="max-w-full truncate text-xs font-medium leading-[1.5]">
          {fallbackLabel}
        </span>
      </div>
    );
  }

  return (
    <div className={`relative aspect-[4/3] w-full overflow-hidden bg-surface-subtle ${className}`}>
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((item, idx) => {
          const isFailed = Boolean(failedSrcs[item.src]) || !item.src;
          return (
            <div
              key={`${item.src}-${idx}`}
              className="relative h-full w-full shrink-0 snap-center snap-always"
            >
              {isFailed ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-surface-subtle p-4 text-center text-muted">
                  <ImageOff className="h-6 w-6 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="max-w-full truncate text-xs font-medium leading-[1.5]">
                    {fallbackLabel}
                  </span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.src}
                  alt={item.alt}
                  loading={priority && idx === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  onError={() => markFailed(item.src)}
                  className={`h-full w-full object-cover ${imageClassName}`}
                />
              )}
            </div>
          );
        })}
      </div>

      {validCount > 1 && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2 left-2 rounded-full border border-line/60 bg-surface/90 px-2.5 py-0.5 text-xs font-semibold leading-[1.5] text-ink backdrop-blur-xs tabular-nums"
          >
            {activeIndex + 1}/{validCount}
          </span>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-2 bottom-2.5 flex items-center gap-1 rounded-full bg-surface/80 px-2 py-1 backdrop-blur-xs"
          >
            {images.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-150 ease-out ${
                  idx === activeIndex ? 'w-3.5 bg-brand dark:bg-accent' : 'w-1.5 bg-line-strong'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
