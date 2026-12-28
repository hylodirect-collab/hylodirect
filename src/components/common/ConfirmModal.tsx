'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';

export type ConfirmSeverity = 'info' | 'warning' | 'danger' | 'irreversible';

export interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (extra?: { reason?: string; typedText?: string }) => Promise<void> | void;
  title: string;
  description: string | ReactNode;
  entityName?: string;
  impactSummary?: string;
  recoveryHint?: string;
  affectedItems?: string[];
  severity?: ConfirmSeverity;
  icon?: ReactNode;
  iconClassName?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  requireTwoStep?: boolean;
  stepTwoLabel?: string;
  requiredTypedText?: string;
  typedInputLabel?: string;
  showReasonInput?: boolean;
  reasonPlaceholder?: string;
  reasonRequired?: boolean;
  children?: ReactNode;
  renderConfirmControl?: (state: {
    disabled: boolean;
    busy: boolean;
    onConfirm: () => void;
  }) => ReactNode;
}

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  entityName,
  impactSummary,
  recoveryHint,
  affectedItems,
  severity = 'warning',
  icon,
  iconClassName,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  busy = false,
  requireTwoStep = false,
  stepTwoLabel,
  requiredTypedText,
  typedInputLabel,
  showReasonInput = false,
  reasonPlaceholder = 'Optional reason or feedback note...',
  reasonRequired = false,
  children,
  renderConfirmControl,
}: ConfirmModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [typedText, setTypedText] = useState('');
  const [reason, setReason] = useState('');
  const [showAffected, setShowAffected] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const combinedBusy = busy || confirming;
  const dismiss = useBackDismiss(open && !combinedBusy, onClose);
  const { maxHeightPx } = useVisualViewportHeight(open, 20);

  // Reset internal modal state whenever opened
  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      const timer = window.setTimeout(() => {
        setStep(1);
        setTypedText('');
        setReason('');
        setShowAffected(false);
        const focusTarget = dialogRef.current?.querySelector<HTMLElement>(
          'input, textarea, select, button:not([data-close-icon="true"])'
        );
        focusTarget?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus?.();
      previousFocusRef.current = null;
    }
  }, [open]);

  // Keyboard navigation: Escape to close & Tab focus trap inside dialog
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !combinedBusy) {
        e.preventDefault();
        dismiss();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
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
  }, [open, combinedBusy, dismiss]);

  if (!open) return null;

  const isStepTwoActive = !requireTwoStep || step === 2;
  const typedMatches =
    !requiredTypedText ||
    typedText.trim().toLowerCase() === requiredTypedText.trim().toLowerCase();
  const reasonValid = !reasonRequired || reason.trim().length > 0;
  const canExecuteFinal = isStepTwoActive && typedMatches && reasonValid && !combinedBusy;

  const executeConfirm = async () => {
    if (!canExecuteFinal) return;
    setConfirming(true);
    try {
      await onConfirm({ reason: reason.trim(), typedText: typedText.trim() });
    } finally {
      setConfirming(false);
    }
  };

  const badgeStyles: Record<ConfirmSeverity, string> = {
    info: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
    warning: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
    danger: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300',
    irreversible: 'bg-red-100 dark:bg-rose-900/45 text-red-700 dark:text-rose-300',
  };

  const confirmBtnStyles: Record<ConfirmSeverity, string> = {
    info: 'bg-[#1E3A8A] text-[#F59E0B] hover:bg-[#1E3A8A]/95',
    warning: 'bg-amber-600 text-white hover:bg-amber-700',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
    irreversible: 'bg-red-700 text-white hover:bg-red-800',
  };

  const Icon =
    severity === 'irreversible'
      ? ShieldAlert
      : severity === 'danger'
        ? Trash2
        : severity === 'warning'
          ? AlertTriangle
          : Info;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/50 backdrop-blur-xs motion-reduce:transition-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !combinedBusy) dismiss();
      }}
    >
      <div
        ref={dialogRef}
        style={maxHeightPx ? { maxHeight: `${maxHeightPx}px` } : undefined}
        className="hd-sticky-enter-bottom fixed inset-x-0 bottom-0 flex max-h-[88svh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl motion-reduce:animate-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:pb-0"
      >
        {/* Subtle centered mobile drag-handle bar */}
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600 sm:hidden"
        />
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 pt-3.5 pb-3.5 dark:border-slate-800 sm:pt-4">
          <div className="flex items-start gap-3">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${iconClassName || badgeStyles[severity]}`}>
              {icon || <Icon className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-extrabold leading-snug text-slate-950 dark:text-slate-50">
                {title}
              </h2>
              {entityName && (
                <p className="mt-1 inline-flex max-w-full items-center truncate rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  {entityName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            data-close-icon="true"
            disabled={combinedBusy}
            onClick={dismiss}
            aria-label="Close confirmation dialog"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div id={descId} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="leading-relaxed text-slate-700 dark:text-slate-300">{description}</div>

          {impactSummary && (
            <div
              className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                severity === 'irreversible' || severity === 'danger'
                  ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                  : 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              {impactSummary}
            </div>
          )}

          {recoveryHint && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
              <span>{recoveryHint}</span>
            </div>
          )}

          {affectedItems && affectedItems.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setShowAffected((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold text-[#1E3A8A] dark:text-blue-300"
              >
                <span>View affected items ({affectedItems.length})</span>
                {showAffected ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {showAffected && (
                <ul className="max-h-28 space-y-1 overflow-y-auto border-t border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
                  {affectedItems.map((item, idx) => (
                    <li key={idx} className="truncate">
                      • {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {children}

          {showReasonInput && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {reasonRequired ? 'Reason (required)' : 'Reason / Audit Note (optional)'}
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                onFocus={(e) => {
                  window.setTimeout(() => {
                    e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                  }, 80);
                }}
                placeholder={reasonPlaceholder}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-base text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 sm:text-xs"
              />
            </div>
          )}

          {requireTwoStep && step === 2 && (
            <div className="rounded-xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-bold text-red-900 dark:text-rose-200">
              Final step: This action cannot be undone once confirmed.
            </div>
          )}

          {requiredTypedText && isStepTwoActive && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-800 dark:text-slate-200">
                {typedInputLabel || `Type "${requiredTypedText}" to confirm:`}
              </label>
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                onFocus={(e) => {
                  window.setTimeout(() => {
                    e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                  }, 80);
                }}
                placeholder={requiredTypedText}
                autoComplete="off"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base font-semibold text-slate-950 dark:text-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] focus:border-red-600 sm:text-xs"
              />
            </div>
          )}
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2.5 border-t border-slate-100 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-800/80 sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:gap-2">
          <button
            type="button"
            disabled={combinedBusy}
            onClick={dismiss}
            className="inline-flex min-h-[48px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B] sm:min-h-11 sm:w-auto sm:text-xs"
          >
            {cancelLabel}
          </button>

          {requireTwoStep && step === 1 ? (
            <button
              type="button"
              disabled={combinedBusy || !reasonValid}
              onClick={() => setStep(2)}
              className={`inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-sm font-medium shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] disabled:opacity-50 sm:min-h-11 sm:w-auto sm:text-xs ${confirmBtnStyles[severity]}`}
            >
              {stepTwoLabel || 'Continue to Final Confirmation'}
            </button>
          ) : renderConfirmControl ? (
            renderConfirmControl({
              disabled: !canExecuteFinal,
              busy,
              onConfirm: () => void executeConfirm(),
            })
          ) : (
            <button
              type="button"
              disabled={!canExecuteFinal}
              onClick={() => void executeConfirm()}
              className={`inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-sm font-medium shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] disabled:opacity-40 sm:min-h-11 sm:w-auto sm:text-xs ${confirmBtnStyles[severity]}`}
            >
              {combinedBusy && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />}
              <span>{confirmLabel}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
