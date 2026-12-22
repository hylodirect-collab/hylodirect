'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';

export interface HoldToConfirmButtonProps {
  onConfirm: () => void | Promise<void>;
  label: string;
  holdingLabel?: string;
  busyLabel?: string;
  assistiveConfirmPrompt?: string;
  ariaLabel: string;
  icon?: ReactNode;
  locale?: 'en' | 'kn';
  durationMs?: number;
  disabled?: boolean;
  busy?: boolean;
  variant?: 'danger' | 'neutral';
  className?: string;
}

/** Destructive confirmation requiring a sustained pointer/key press; assistive click activation remains available. */
export function HoldToConfirmButton({
  onConfirm,
  label,
  holdingLabel,
  busyLabel,
  assistiveConfirmPrompt,
  ariaLabel,
  icon,
  locale = 'en',
  durationMs = 900,
  disabled = false,
  busy = false,
  variant = 'danger',
  className = '',
}: HoldToConfirmButtonProps) {
  const [progress, setProgress] = useState(0);
  const frameRef = useRef<number | null>(null);
  const resetRef = useRef<number | null>(null);
  const startRef = useRef(0);
  const activeRef = useRef(false);
  const helpId = useId();
  const [assistiveConfirmOpen, setAssistiveConfirmOpen] = useState(false);

  const cancelHold = () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    setProgress(0);
  };

  const complete = () => {
    activeRef.current = false;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    setProgress(1);
    void onConfirm();
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(() => setProgress(0), 350);
  };

  const startHold = () => {
    if (disabled || busy || activeRef.current) return;
    activeRef.current = true;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      complete();
      return;
    }

    startRef.current = performance.now();
    const tick = (now: number) => {
      if (!activeRef.current) return;
      const next = Math.min(1, (now - startRef.current) / Math.max(250, durationMs));
      setProgress(next);
      if (next >= 1) {
        complete();
      } else {
        frameRef.current = requestAnimationFrame(tick);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
  };

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    },
    []
  );

  const currentLabel = progress > 0
    ? holdingLabel || (locale === 'kn' ? 'ದೃಢೀಕರಿಸಲು ಹಿಡಿದುಕೊಳ್ಳಿ' : 'Keep holding to confirm')
    : label;
  const styles =
    variant === 'danger'
      ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100'
      : 'border-slate-300 bg-white/85 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

  return (
    <>
    <button
      type="button"
      disabled={disabled || busy}
      aria-label={ariaLabel}
      aria-describedby={helpId}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        startHold();
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onLostPointerCapture={cancelHold}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === 'Enter' || event.key === ' ') cancelHold();
      }}
      onBlur={cancelHold}
      onClick={(event) => {
        if (event.detail === 0 && !disabled && !busy) {
          setAssistiveConfirmOpen(true);
        }
      }}
      className={`relative isolate inline-flex min-h-11 items-center justify-center gap-1.5 overflow-hidden rounded-xl border px-4 py-2 text-xs font-extrabold shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${styles} ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-xl"
        style={{
          background: `conic-gradient(from -90deg, rgb(190 24 93 / 24%) ${progress * 360}deg, transparent ${progress * 360}deg)`,
        }}
      />
      {busy ? (
        <Loader2 className="relative h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        icon
      )}
      <span className="relative">
        {busy
          ? busyLabel || (locale === 'kn' ? 'ದಯವಿಟ್ಟು ಕಾಯಿರಿ…' : 'Please wait…')
          : currentLabel}
      </span>
      <span id={helpId} className="sr-only" aria-live="polite">
        {locale === 'kn'
          ? 'ದೃಢೀಕರಿಸಲು ಒತ್ತಿ ಹಿಡಿಯಿರಿ. ಸಹಾಯಕ ತಂತ್ರಜ್ಞಾನದಿಂದ ಸಕ್ರಿಯಗೊಳಿಸಲು ಎರಡು ಬಾರಿ ಒತ್ತಿರಿ.'
          : 'Press and hold to confirm. Activate with assistive technology for direct confirmation.'}
      </span>
      <span className="sr-only" role="status">
        {progress > 0 && progress < 1
          ? locale === 'kn'
            ? `ದೃಢೀಕರಣ ${Math.floor(progress * 4) * 25} ಪ್ರತಿಶತ`
            : `Confirmation ${Math.floor(progress * 4) * 25} percent`
          : ''}
      </span>
    </button>
    <ConfirmModal
      open={assistiveConfirmOpen}
      onClose={() => setAssistiveConfirmOpen(false)}
      onConfirm={async () => {
        await onConfirm();
        setAssistiveConfirmOpen(false);
      }}
      title={locale === 'kn' ? 'ಈ ಕ್ರಮವನ್ನು ದೃಢೀಕರಿಸಿ' : 'Confirm this action'}
      description={
        assistiveConfirmPrompt ||
        (locale === 'kn' ? 'ಈ ವಿನಾಶಕಾರಿ ಕ್ರಮವನ್ನು ಮುಂದುವರಿಸುವಿರಾ?' : 'Proceed with this destructive action?')
      }
      severity="danger"
      confirmLabel={locale === 'kn' ? 'ದೃಢೀಕರಿಸಿ' : 'Confirm'}
      cancelLabel={locale === 'kn' ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
    />
    </>
  );
}
