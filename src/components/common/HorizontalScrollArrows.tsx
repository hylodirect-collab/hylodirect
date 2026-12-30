'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface HorizontalScrollArrowsProps {
  children: ReactNode;
  /** Tailwind/layout classes applied to the inner scrollable container. */
  scrollClassName?: string;
  /** Outer wrapper className. */
  className?: string;
  locale?: 'en' | 'kn';
  leftAriaLabel?: string;
  rightAriaLabel?: string;
  /** Button vertical positioning class (default centers on the container). */
  buttonPositionClass?: string;
  /** Button size variant for compact chip strips vs tall product carousels. */
  size?: 'sm' | 'md';
}

/**
 * Reusable horizontal scroll wrapper with desktop-only (`hidden md:flex`)
 * Left/Right arrow buttons that auto-hide via scroll + ResizeObserver.
 * Keeps mobile touch scrolling clean with zero polling or bottom scrollbars.
 */
export function HorizontalScrollArrows({
  children,
  scrollClassName = '',
  className = '',
  locale = 'en',
  leftAriaLabel,
  rightAriaLabel,
  buttonPositionClass = 'top-1/2 -translate-y-1/2',
  size = 'md',
}: HorizontalScrollArrowsProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const isKn = locale === 'kn';
  const prevLabel = leftAriaLabel || (isKn ? 'ಎಡಕ್ಕೆ ಸ್ಕ್ರೋಲ್ ಮಾಡಿ' : 'Scroll left');
  const nextLabel = rightAriaLabel || (isKn ? 'ಬಲಕ್ಕೆ ಸ್ಕ್ರೋಲ್ ಮಾಡಿ' : 'Scroll right');

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    updateScrollState();
    const rafId = window.requestAnimationFrame(updateScrollState);

    el.addEventListener('scroll', updateScrollState, { passive: true });
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(el);
      if (el.firstElementChild) {
        observer.observe(el.firstElementChild);
      }
    }
    window.addEventListener('resize', updateScrollState, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', updateScrollState);
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(180, Math.round(el.clientWidth * 0.75));
    el.scrollBy({ left: direction * distance, behavior: 'smooth' });
  };

  const btnDim = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const iconDim = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <div className={`relative min-w-0 ${className}`}>
      <div
        ref={scrollerRef}
        className={`[scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${scrollClassName}`}
      >
        {children}
      </div>

      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollByDirection(-1)}
          aria-label={prevLabel}
          title={prevLabel}
          className={`hidden md:flex ${buttonPositionClass} ${btnDim} absolute left-1 z-20 items-center justify-center rounded-full border border-line-strong bg-surface/95 text-ink shadow-md transition hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.94]`}
        >
          <ChevronLeft className={iconDim} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}

      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollByDirection(1)}
          aria-label={nextLabel}
          title={nextLabel}
          className={`hidden md:flex ${buttonPositionClass} ${btnDim} absolute right-1 z-20 items-center justify-center rounded-full border border-line-strong bg-surface/95 text-ink shadow-md transition hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.94]`}
        >
          <ChevronRight className={iconDim} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
