'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

export type ScrollDirection = 'up' | 'down' | 'idle';

export interface UseStickyBehaviorOptions {
  /** Scroll offset in pixels after which threshold triggers */
  threshold?: number;
  /** Optional target element whose exit from viewport triggers stickiness */
  triggerRef?: RefObject<HTMLElement | null>;
  /** Hide sticky element when scrolling down */
  hideOnScrollDown?: boolean;
  /** Show only when scrolling up past threshold */
  showOnScrollUp?: boolean;
  /** Debounce interval (ms) for scroll state updates */
  debounceMs?: number;
  /** Initial visibility before scroll events fire */
  initialVisible?: boolean;
}

export interface StickyBehaviorState {
  isPastThreshold: boolean;
  isTriggerOutOfView: boolean;
  scrollDirection: ScrollDirection;
  isVisible: boolean;
  scrollY: number;
  prefersReducedMotion: boolean;
}

export function useStickyBehavior(
  options: UseStickyBehaviorOptions = {}
): StickyBehaviorState {
  const {
    threshold = 180,
    triggerRef,
    hideOnScrollDown = false,
    showOnScrollUp = false,
    debounceMs = 60,
    initialVisible = false,
  } = options;

  const [scrollY, setScrollY] = useState(0);
  const [scrollDirection, setScrollDirection] = useState<ScrollDirection>('idle');
  const [isTriggerOutOfView, setIsTriggerOutOfView] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const lastYRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setPrefersReducedMotion(mq.matches);
    const id = window.setTimeout(syncMotion, 0);
    mq.addEventListener('change', syncMotion);
    return () => {
      window.clearTimeout(id);
      mq.removeEventListener('change', syncMotion);
    };
  }, []);

  useEffect(() => {
    if (!triggerRef?.current || typeof IntersectionObserver === 'undefined') return;
    const node = triggerRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsTriggerOutOfView(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0.05 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [triggerRef]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastYRef.current = window.scrollY;

    const handleScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastYRef.current;

      if (Math.abs(delta) >= 6) {
        const nextDir: ScrollDirection = delta > 0 ? 'down' : 'up';
        lastYRef.current = currentY;
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          setScrollY(currentY);
          setScrollDirection(nextDir);
        }, debounceMs);
      } else {
        setScrollY(currentY);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [debounceMs]);

  const isPastThreshold = triggerRef ? isTriggerOutOfView || scrollY >= threshold : scrollY >= threshold;

  let isVisible = isPastThreshold || initialVisible;
  if (showOnScrollUp) {
    isVisible = isPastThreshold && scrollDirection === 'up';
  } else if (hideOnScrollDown && scrollDirection === 'down' && scrollY > threshold + 80) {
    isVisible = false;
  }

  return {
    isPastThreshold,
    isTriggerOutOfView,
    scrollDirection,
    isVisible,
    scrollY,
    prefersReducedMotion,
  };
}
