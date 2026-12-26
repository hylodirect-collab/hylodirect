'use client';

import { useRef, useState } from 'react';

export interface SlideConfirmBarProps {
  onConfirm: () => void | Promise<void>;
  locale: 'en' | 'kn';
  label?: string;
  confirmLabel?: string;
  disabled?: boolean;
  className?: string;
}

/** Swipe affordance with a separate keyboard/tap confirmation action; intentionally not tied to payment APIs. */
export function SlideConfirmBar({
  onConfirm,
  locale,
  label,
  confirmLabel,
  disabled = false,
  className = '',
}: SlideConfirmBarProps) {
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startProgressRef = useRef(0);
  const isKn = locale === 'kn';
  const slideLabel = label || (isKn ? 'ದೃಢೀಕರಿಸಲು ಸರಿಸಿ' : 'Slide to confirm');
  const actionLabel = confirmLabel || (isKn ? 'ದೃಢೀಕರಿಸಿ' : 'Confirm');

  const confirm = () => {
    if (disabled) return;
    progressRef.current = 1;
    setProgress(1);
    void onConfirm();
  };

  const updateFromPointer = (clientX: number) => {
    const bounds = trackRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const next = Math.max(
      0,
      Math.min(
        1,
        startProgressRef.current +
          (clientX - startXRef.current) / Math.max(1, bounds.width - 44)
      )
    );
    progressRef.current = next;
    setProgress(next);
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <div
        ref={trackRef}
        className="relative min-h-12 overflow-hidden rounded-full border border-slate-300 bg-slate-100/90 dark:border-slate-700 dark:bg-slate-900"
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-emerald-500/20"
          style={{ transform: `scaleX(${Math.min(1, progress)})` }}
        />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center px-14 text-xs font-bold text-slate-700 dark:text-slate-200">
          {slideLabel}
        </span>
        <div
          role="slider"
          aria-label={slideLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={`${Math.round(progress * 100)}%`}
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          onPointerDown={(event) => {
            if (disabled) return;
            pointerIdRef.current = event.pointerId;
            startXRef.current = event.clientX;
            startProgressRef.current = progressRef.current;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (pointerIdRef.current === event.pointerId) updateFromPointer(event.clientX);
          }}
          onPointerUp={(event) => {
            if (pointerIdRef.current !== event.pointerId) return;
            pointerIdRef.current = null;
            if (progressRef.current >= 0.9) confirm();
            else {
              progressRef.current = 0;
              setProgress(0);
            }
          }}
          onPointerCancel={() => {
            pointerIdRef.current = null;
            progressRef.current = 0;
            setProgress(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
              event.preventDefault();
              const next = Math.min(1, progressRef.current + 0.2);
              progressRef.current = next;
              setProgress(next);
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
              event.preventDefault();
              const next = Math.max(0, progressRef.current - 0.2);
              progressRef.current = next;
              setProgress(next);
            } else if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              confirm();
            }
          }}
          className="absolute left-0 top-0 z-10 flex h-12 w-12 touch-pan-y items-center justify-center rounded-full border border-white/80 bg-white/90 text-[#1E3A8A] shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
          style={{ left: `${progress * 100}%`, transform: `translateX(-${progress * 100}%)` }}
        >
          <span aria-hidden="true" className="text-xl leading-none">›</span>
        </div>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={confirm}
        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white/80 px-3 text-xs font-bold text-slate-800 hover:bg-white dark:hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 motion-reduce:transition-none"
      >
        {actionLabel}
      </button>
    </div>
  );
}
