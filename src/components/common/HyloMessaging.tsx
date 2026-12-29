'use client';

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  TriangleAlert,
  X,
} from 'lucide-react';
import { HyloLogoLoader, HyloSpinner } from '@/components/common/HyloLoaders';
import { getHyloMessage, HyloLocale, HyloOperation } from '@/lib/messages/catalog';

export function HyloLoader({
  locale,
  operation,
  kind = 'loading',
  compact = false,
  progress,
  label,
}: {
  locale: HyloLocale;
  operation: HyloOperation;
  kind?: 'loading' | 'success' | 'error' | 'warning';
  compact?: boolean;
  progress?: number;
  label?: string;
}) {
  const [seed, setSeed] = useState(() => Date.now());
  const message = useMemo(
    () => label || getHyloMessage(operation, kind, locale, seed),
    [operation, kind, locale, seed, label]
  );

  useEffect(() => {
    if (compact || kind !== 'loading') return;
    const timer = window.setInterval(() => setSeed(Date.now()), 4_500);
    return () => window.clearInterval(timer);
  }, [compact, kind]);

  if (compact) {
    return (
      <span className="inline-flex min-h-6 items-center gap-2">
        <HyloSpinner size="sm" label={null} tone="inverse" />
        <span className="truncate">{message}</span>
      </span>
    );
  }

  return (
    <main className="hd-full-loader">
      <div aria-hidden="true" className="hd-full-loader__glow" />
      <section className="hd-full-loader__card">
        <HyloLogoLoader message={message} size="lg" />
        {typeof progress === 'number' && (
          <div className="mt-6 text-xs font-bold text-slate-500 dark:text-slate-400">
            {progress}%
          </div>
        )}
      </section>
    </main>
  );
}

type StatusTone = 'success' | 'error' | 'warning' | 'info';

const statusStyles: Record<StatusTone, string> = {
  success: 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-100',
  error: 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950 text-rose-900 dark:text-rose-100',
  warning: 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950 text-amber-950 dark:text-amber-100',
  info: 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950 text-[#1E3A8A] dark:text-blue-100',
};

export function HyloStatusMessage({
  tone,
  children,
  onDismiss,
  className = '',
}: {
  tone: StatusTone;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
      ? TriangleAlert
      : tone === 'error'
      ? AlertCircle
      : Info;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-semibold ${statusStyles[tone]} ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="rounded-md p-0.5 opacity-70 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function HyloSuccessMessage({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return <HyloStatusMessage tone="success" onDismiss={onDismiss}>{children}</HyloStatusMessage>;
}

export function HyloErrorMessage({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return <HyloStatusMessage tone="error" onDismiss={onDismiss}>{children}</HyloStatusMessage>;
}

export function HyloEmptyState({
  locale,
  operation,
  title,
  action,
}: {
  locale: HyloLocale;
  operation: HyloOperation;
  title?: string;
  action?: ReactNode;
}) {
  const message = getHyloMessage(operation, 'empty', locale);
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E3A8A] dark:text-blue-300">
        <Info className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-extrabold text-slate-900 dark:text-slate-100">{title || message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export interface HyloToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface HyloToastItem {
  id: string;
  tone: StatusTone;
  message: string;
  action?: HyloToastAction;
}

export function HyloToast({
  tone,
  message,
  onDismiss,
  action,
  position = 'top',
  durationMs = 4_500,
}: {
  tone: StatusTone;
  message: string;
  onDismiss: () => void;
  action?: HyloToastAction;
  position?: 'top' | 'bottom';
  durationMs?: number;
}) {
  const [paused, setPaused] = useState(false);
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismissRef.current(), durationMs);
    return () => window.clearTimeout(timer);
  }, [paused, durationMs, message]);

  const positionClass =
    position === 'top'
      ? 'fixed inset-x-4 top-[4.5rem] z-[60] pointer-events-none mx-auto max-w-md sm:top-20 sm:left-auto sm:right-6 sm:w-full sm:max-w-sm'
      : 'fixed inset-x-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[60] pointer-events-none mx-auto max-w-sm sm:bottom-24 sm:left-auto sm:right-6 sm:w-full sm:max-w-sm';

  return (
    <div
      className={positionClass}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="pointer-events-auto hd-sticky-enter-top shadow-lg rounded-xl">
        <HyloStatusMessage tone={tone} onDismiss={onDismiss}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{message}</span>
            {action &&
              (action.href ? (
                <Link
                  href={action.href}
                  onClick={onDismiss}
                  className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-xs font-extrabold text-[#F59E0B] transition hover:bg-[#14295F] focus-visible:outline-2"
                >
                  {action.label}
                </Link>
              ) : action.onClick ? (
                <button
                  type="button"
                  onClick={() => {
                    action.onClick?.();
                    onDismiss();
                  }}
                  className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-xs font-extrabold text-[#F59E0B] transition hover:bg-[#14295F]"
                >
                  {action.label}
                </button>
              ) : null)}
          </div>
        </HyloStatusMessage>
      </div>
    </div>
  );
}

export function HyloToastStack({
  toasts,
  onDismiss,
  durationMs = 1_800,
}: {
  toasts: HyloToastItem[];
  onDismiss: (id: string) => void;
  durationMs?: number;
}) {
  const [paused, setPaused] = useState(false);
  const pathname = usePathname() || '';
  const isStoreDetail = /^\/(en|kn)\/store\/[^/]+(\/|$)/.test(pathname);
  const activeToast = toasts.length > 0 ? toasts[toasts.length - 1] : null;
  const effectiveDuration = activeToast?.action ? Math.max(durationMs, 4_000) : durationMs;

  useEffect(() => {
    if (paused || !activeToast) return;
    const timer = window.setTimeout(() => onDismiss(activeToast.id), effectiveDuration);
    return () => window.clearTimeout(timer);
  }, [paused, activeToast, onDismiss, effectiveDuration]);

  if (!activeToast) return null;

  const positionCls = isStoreDetail
    ? 'top-[calc(3.75rem+env(safe-area-inset-top))] sm:top-auto sm:bottom-20 sm:left-auto sm:right-6'
    : 'top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-auto sm:bottom-20 sm:left-auto sm:right-6';

  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-3 ${positionCls} z-[60] mx-auto flex max-w-xs flex-col sm:w-full sm:max-w-sm`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div
        key={activeToast.id}
        className="pointer-events-auto hd-sticky-enter-top rounded-xl shadow-md sm:hd-sticky-enter-bottom"
      >
        <HyloStatusMessage tone={activeToast.tone} onDismiss={() => onDismiss(activeToast.id)}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold sm:text-sm">{activeToast.message}</span>
            {activeToast.action &&
              (activeToast.action.href ? (
                <Link
                  href={activeToast.action.href}
                  onClick={() => onDismiss(activeToast.id)}
                  className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-white transition hover:bg-brand-hover dark:bg-accent dark:text-canvas"
                >
                  {activeToast.action.label}
                </Link>
              ) : activeToast.action.onClick ? (
                <button
                  type="button"
                  onClick={() => {
                    activeToast.action?.onClick?.();
                    onDismiss(activeToast.id);
                  }}
                  className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-white dark:bg-accent dark:text-canvas"
                >
                  {activeToast.action.label}
                </button>
              ) : null)}
          </div>
        </HyloStatusMessage>
      </div>
    </div>
  );
}
