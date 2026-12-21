'use client';

import { Minus, Plus } from 'lucide-react';

export interface CartStepperProps {
  qty: number;
  maxStock?: number;
  disabled?: boolean;
  closedLabel?: string;
  accentColor?: string;
  accentForeground?: string;
  addLabel?: string;
  inBagLabel?: string;
  decreaseLabel?: string;
  increaseLabel?: string;
  className?: string;
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
}

/** Controlled cart actions; storage, store conflicts, and stock validation stay with the caller. */
export function CartStepper({
  qty,
  maxStock,
  disabled = false,
  closedLabel,
  accentColor = '#1E3A8A',
  accentForeground = '#FFFFFF',
  addLabel = 'Add to Bag',
  inBagLabel = 'in bag',
  decreaseLabel = 'Decrease quantity',
  increaseLabel = 'Increase quantity',
  className = '',
  onAdd,
  onIncrement,
  onDecrement,
}: CartStepperProps) {
  const quantity = Math.max(0, Math.floor(qty));
  const unavailable = typeof maxStock === 'number' && maxStock <= 0;
  const incrementUnavailable =
    disabled || (typeof maxStock === 'number' && quantity >= maxStock);

  if (closedLabel || unavailable) {
    return (
      <span
        aria-disabled="true"
        className={`inline-flex min-h-11 w-full min-w-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100/90 px-2 text-center text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 ${className}`}
      >
        <span className="truncate whitespace-nowrap">{closedLabel || 'Out of stock'}</span>
      </span>
    );
  }

  if (quantity === 0) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onAdd}
        style={{ backgroundColor: accentColor, color: accentForeground }}
        className={`inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/60 bg-[#1E3A8A]/95 px-2.5 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#14295f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-55 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-50 dark:hover:bg-slate-700 motion-reduce:transition-none ${className}`}
      >
        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{addLabel}</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      className={`flex min-h-11 w-full items-center gap-1 rounded-xl border border-white/70 bg-white/80 p-0.5 shadow-sm dark:border-slate-600 dark:bg-slate-900/80 ${className}`}
      aria-label={`${quantity} ${inBagLabel}`}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={onDecrement}
        aria-label={decreaseLabel}
        style={{ color: accentColor }}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#1E3A8A] transition-colors hover:bg-[#1E3A8A]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-100 dark:hover:bg-white/10 motion-reduce:transition-none"
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>
      <span
        aria-live="polite"
        aria-atomic="true"
        className="flex min-w-0 flex-1 items-center justify-center gap-0.5 overflow-hidden rounded-full bg-slate-100/90 px-1 py-1 text-xs font-extrabold tabular-nums text-slate-900 dark:bg-slate-800 dark:text-slate-50"
      >
        <span>{quantity}</span>
        <span className="truncate">{inBagLabel}</span>
      </span>
      <button
        type="button"
        disabled={incrementUnavailable}
        onClick={onIncrement}
        aria-label={increaseLabel}
        style={{ color: accentColor }}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#1E3A8A] transition-colors hover:bg-[#1E3A8A]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-100 dark:hover:bg-white/10 motion-reduce:transition-none"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
