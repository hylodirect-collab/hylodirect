'use client';

import { useEffect, useState } from 'react';

export interface VisualViewportMetrics {
  viewportHeight: number | null;
  maxHeightPx: number | null;
  keyboardOpen: boolean;
}

/**
 * Tracks `window.visualViewport` height ONLY while an overlay (sheet/modal) is open.
 * iOS Safari does not shrink `100dvh`/`100svh` when the virtual keyboard opens, so
 * constraining overlay height against `visualViewport.height` prevents options and inputs
 * from hiding behind the software keyboard.
 */
export function useVisualViewportHeight(active: boolean, marginPx = 16): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>({
    viewportHeight: null,
    maxHeightPx: null,
    keyboardOpen: false,
  });

  useEffect(() => {
    if (!active || typeof window === 'undefined') {
      queueMicrotask(() => {
        setMetrics({ viewportHeight: null, maxHeightPx: null, keyboardOpen: false });
      });
      return;
    }

    let rafId = 0;
    const baselineHeight = window.innerHeight || document.documentElement.clientHeight || 0;

    const measure = () => {
      const vv = window.visualViewport;
      const visibleHeight = vv ? vv.height : window.innerHeight;
      if (!Number.isFinite(visibleHeight) || visibleHeight <= 0) return;

      const roundedVisible = Math.floor(visibleHeight);
      const maxHeightPx = Math.max(220, roundedVisible - marginPx);
      const keyboardOpen =
        baselineHeight > 0 && roundedVisible < Math.floor(baselineHeight * 0.82);

      setMetrics((prev) =>
        prev.viewportHeight === roundedVisible &&
        prev.maxHeightPx === maxHeightPx &&
        prev.keyboardOpen === keyboardOpen
          ? prev
          : { viewportHeight: roundedVisible, maxHeightPx, keyboardOpen }
      );
    };

    const scheduleMeasure = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(measure);
    };

    scheduleMeasure();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', scheduleMeasure);
    vv?.addEventListener('scroll', scheduleMeasure);
    window.addEventListener('resize', scheduleMeasure);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      vv?.removeEventListener('resize', scheduleMeasure);
      vv?.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [active, marginPx]);

  return metrics;
}
