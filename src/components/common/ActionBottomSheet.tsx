'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';

export interface ActionBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  busy?: boolean;
  className?: string;
  contentClassName?: string;
}

/**
 * Thumb-friendly bottom sheet on mobile (`items-end`, `rounded-t-3xl`, drag handle, safe-area inset)
 * that adapts cleanly to a centered compact dialog on `sm:`+ viewports.
 */
export function ActionBottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  busy = false,
  className = '',
  contentClassName = '',
}: ActionBottomSheetProps) {
  const titleId = useId();
  const subtitleId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  const dismiss = useBackDismiss(open, () => {
    if (!busyRef.current) onClose();
  });
  const { maxHeightPx, viewportHeight, keyboardOpen } = useVisualViewportHeight(open, 12);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      const target = sheetRef.current?.querySelector<HTMLElement>(
        'button:not([data-close-icon="true"]):not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]'
      );
      (target || sheetRef.current)?.focus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
      previousFocusRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        dismiss();
        return;
      }
      if (e.key === 'Tab' && sheetRef.current) {
        const focusable = Array.from(
          sheetRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, dismiss]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) dismiss();
      }}
      className="fixed inset-0 z-[75] flex flex-col items-stretch justify-end bg-slate-950/55 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        style={
          maxHeightPx
            ? {
                maxHeight: `${Math.min(
                  maxHeightPx,
                  Math.round((viewportHeight || maxHeightPx) * (keyboardOpen ? 0.96 : 0.85))
                )}px`,
              }
            : undefined
        }
        className={`hd-sticky-enter-bottom flex min-h-0 max-h-[85svh] w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-surface pb-[env(safe-area-inset-bottom)] text-ink shadow-lg outline-none motion-reduce:animate-none sm:max-w-md sm:rounded-2xl sm:pb-0 ${className}`}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden"
        />

        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 pt-3 pb-3 sm:pt-4">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-base font-semibold leading-snug text-ink [&:lang(kn)]:leading-[1.5]"
            >
              {title}
            </h2>
            {subtitle && (
              <p
                id={subtitleId}
                className="mt-0.5 text-xs font-medium leading-relaxed text-ink-secondary [&:lang(kn)]:leading-[1.55]"
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            data-close-icon="true"
            disabled={busy}
            onClick={dismiss}
            aria-label={`Close ${title}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-surface-subtle hover:text-ink disabled:opacity-50"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] p-4 ${contentClassName}`}
        >
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-line bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
