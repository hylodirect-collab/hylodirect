'use client';

import { ReactNode, useEffect, useMemo, useState } from 'react';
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
          <div className="mt-6 text-xs font-bold text-slate-500">
            {progress}%
          </div>
        )}
      </section>
    </main>
  );
}

type StatusTone = 'success' | 'error' | 'warning' | 'info';

const statusStyles: Record<StatusTone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  error: 'border-rose-200 bg-rose-50 text-rose-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  info: 'border-blue-200 bg-blue-50 text-[#1E3A8A]',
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
    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-[#1E3A8A]">
        <Info className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-extrabold text-slate-900">{title || message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function HyloToast({
  tone,
  message,
  onDismiss,
}: {
  tone: StatusTone;
  message: string;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 4_000);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);
  return (
    <div className="fixed inset-x-4 bottom-20 z-[100] mx-auto max-w-md sm:bottom-5">
      <HyloStatusMessage tone={tone} onDismiss={onDismiss}>{message}</HyloStatusMessage>
    </div>
  );
}
