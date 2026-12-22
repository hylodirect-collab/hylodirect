'use client';

import { useEffect } from 'react';

function isPinchAllowedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('.leaflet-container, .hd-allow-pinch'));
}

export function ViewportZoomGuard() {
  useEffect(() => {
    const preventPinchTouch = (event: TouchEvent) => {
      if (event.touches.length > 1 && !isPinchAllowedTarget(event.target)) {
        event.preventDefault();
      }
    };

    const preventSafariGesture = (event: Event) => {
      if (!isPinchAllowedTarget(event.target)) {
        event.preventDefault();
      }
    };

    document.addEventListener('touchmove', preventPinchTouch, { passive: false });
    document.addEventListener('gesturestart', preventSafariGesture, { passive: false } as AddEventListenerOptions);
    document.addEventListener('gesturechange', preventSafariGesture, { passive: false } as AddEventListenerOptions);

    return () => {
      document.removeEventListener('touchmove', preventPinchTouch);
      document.removeEventListener('gesturestart', preventSafariGesture);
      document.removeEventListener('gesturechange', preventSafariGesture);
    };
  }, []);

  return null;
}
