'use client';

import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, Loader2, X } from 'lucide-react';

/* -------------------------------------------------------------------------- */
/* StickyContainer                                                            */
/* -------------------------------------------------------------------------- */

export interface StickyContainerProps {
  children: ReactNode;
  /** Reserves extra bottom padding so fixed bars never overlap content */
  hasBottomBar?: boolean;
  className?: string;
}

export function StickyContainer({
  children,
  hasBottomBar = false,
  className = '',
}: StickyContainerProps) {
  return (
    <div className={`${hasBottomBar ? 'pb-[calc(8rem+env(safe-area-inset-bottom))] sm:pb-24' : ''} ${className}`}>
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* StickyBar                                                                  */
/* -------------------------------------------------------------------------- */

export interface StickyBarProps {
  children: ReactNode;
  position?: 'top' | 'bottom' | 'inline-top';
  visible?: boolean;
  aboveDock?: boolean;
  maxWidthClass?: string;
  ariaLabel?: string;
  className?: string;
  solid?: boolean;
}

export function StickyBar({
  children,
  position = 'inline-top',
  visible = true,
  aboveDock = false,
  maxWidthClass = 'max-w-5xl',
  ariaLabel,
  className = '',
  solid = false,
}: StickyBarProps) {
  if (!visible) return null;

  if (position === 'inline-top') {
    return (
      <div
        role="region"
        aria-label={ariaLabel}
        className={`hd-sticky-surface hd-sticky-enter-top sticky top-2 z-[var(--hd-z-sticky-top)] rounded-2xl border border-slate-200/90 dark:border-slate-800 px-3.5 py-2.5 shadow-[0_10px_28px_-18px_rgba(15,23,42,0.35)] ${className}`}
      >
        {children}
      </div>
    );
  }

  if (position === 'top') {
    return (
      <div
        role="region"
        aria-label={ariaLabel}
        className={`hd-sticky-surface hd-sticky-enter-top sticky top-0 z-[var(--hd-z-sticky-top)] border-b border-slate-200/90 dark:border-slate-800 shadow-xs ${className}`}
      >
        <div className={`mx-auto ${maxWidthClass} px-3.5 py-2.5 sm:px-6`}>{children}</div>
      </div>
    );
  }

  const bottomOffsetClass = aboveDock
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-4'
    : 'bottom-0 sm:bottom-4';

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      className={`pointer-events-none fixed inset-x-0 ${bottomOffsetClass} z-[var(--hd-z-sticky-bar)] px-0 sm:px-4 ${className}`}
    >
      <div
        className={`hd-sticky-enter-bottom hd-safe-bottom pointer-events-auto mx-auto ${maxWidthClass} border-t px-4 pt-3 shadow-[0_-10px_30px_-14px_rgba(15,23,42,0.28)] sm:rounded-2xl sm:border sm:py-3 sm:shadow-xl ${
          solid
            ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            : 'hd-sticky-surface border-slate-200/95'
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* StickyBottomBar                                                            */
/* -------------------------------------------------------------------------- */

export interface StickyBottomBarProps {
  children: ReactNode;
  visible?: boolean;
  aboveDock?: boolean;
  mobileOnly?: boolean;
  maxWidthClass?: string;
  ariaLabel?: string;
  className?: string;
  solid?: boolean;
}

export function StickyBottomBar({
  children,
  visible = true,
  aboveDock = false,
  mobileOnly = false,
  maxWidthClass = 'max-w-4xl',
  ariaLabel = 'Persistent action bar',
  className = '',
  solid = false,
}: StickyBottomBarProps) {
  if (!visible) return null;
  return (
    <StickyBar
      position="bottom"
      visible={visible}
      aboveDock={aboveDock}
      maxWidthClass={maxWidthClass}
      ariaLabel={ariaLabel}
      solid={solid}
      className={`${mobileOnly ? 'sm:hidden' : ''} ${className}`}
    >
      {children}
    </StickyBar>
  );
}

/* -------------------------------------------------------------------------- */
/* StickySidebar                                                              */
/* -------------------------------------------------------------------------- */

export interface StickySidebarProps {
  children: ReactNode;
  topOffsetClass?: string;
  className?: string;
}

export function StickySidebar({
  children,
  topOffsetClass = 'lg:top-6',
  className = '',
}: StickySidebarProps) {
  return (
    <aside className={`lg:sticky ${topOffsetClass} lg:self-start ${className}`}>
      {children}
    </aside>
  );
}

/* -------------------------------------------------------------------------- */
/* StickyActionGroup                                                          */
/* -------------------------------------------------------------------------- */

export function StickyActionGroup({
  children,
  align = 'between',
  className = '',
}: {
  children: ReactNode;
  align?: 'start' | 'end' | 'between';
  className?: string;
}) {
  const alignClass =
    align === 'end'
      ? 'justify-end'
      : align === 'start'
        ? 'justify-start'
        : 'justify-between';
  return (
    <div
      className={`flex flex-wrap items-center gap-2.5 sm:flex-nowrap ${alignClass} ${className}`}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* StickyButton & StickyButtonGroup                                           */
/* -------------------------------------------------------------------------- */

export type StickyButtonVariant =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'success'
  | 'danger'
  | 'ghost';

export interface StickyButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: StickyButtonVariant;
  loading?: boolean;
  loadingLabel?: string;
  success?: boolean;
  successLabel?: string;
  disabledReason?: string;
  fullWidthOnMobile?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<StickyButtonVariant, string> = {
  primary:
    'bg-[#1E3A8A] text-white hover:bg-[#14295F] shadow-sm ring-1 ring-[#1E3A8A]/20',
  secondary:
    'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs',
  accent:
    'bg-[#F59E0B] text-[#172033] hover:bg-amber-400 shadow-sm font-extrabold',
  success:
    'bg-[#10B981] text-white hover:bg-emerald-600 shadow-sm',
  danger:
    'bg-rose-600 text-white hover:bg-rose-700 shadow-sm',
  ghost:
    'bg-slate-100/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80',
};

export function StickyButton({
  variant = 'primary',
  loading = false,
  loadingLabel,
  success = false,
  successLabel,
  disabledReason,
  fullWidthOnMobile = false,
  disabled,
  className = '',
  children,
  title,
  onClick,
  type = 'button',
  ...rest
}: StickyButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const focusRingClass =
    variant === 'primary'
      ? 'focus-visible:outline-[#F59E0B]'
      : variant === 'danger'
        ? 'focus-visible:outline-white'
        : 'focus-visible:outline-[#1E3A8A]';

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading}
      title={isDisabled && disabledReason ? disabledReason : title}
      onClick={(e) => {
        if (isDisabled) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      className={`inline-flex min-h-11 min-w-0 max-w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 ${focusRingClass} active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 ${
        fullWidthOnMobile ? 'flex-1 sm:flex-initial' : ''
      } ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          <span>{loadingLabel || 'Processing...'}</span>
        </>
      ) : success ? (
        <>
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successLabel || 'Done'}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function StickyButtonGroup({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* StickyDropdown                                                             */
/* -------------------------------------------------------------------------- */

export interface StickyDropdownOption {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
}

export function StickyDropdown({
  label,
  options,
}: {
  label: string;
  options: StickyDropdownOption[];
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <StickyButton
        variant="secondary"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span>{label}</span>
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </StickyButton>

      {open && (
        <div
          role="menu"
          className="absolute bottom-12 right-0 z-[var(--hd-z-modal-sticky)] min-w-44 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-1 shadow-xl"
        >
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="menuitem"
              disabled={opt.disabled}
              onClick={() => {
                setOpen(false);
                opt.onSelect();
              }}
              className={`flex min-h-11 w-full items-center px-3.5 py-2 text-left text-xs font-semibold transition hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 ${
                opt.tone === 'danger' ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/35' : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* StickySummary & StickyProgress                                             */
/* -------------------------------------------------------------------------- */

export function StickySummary({
  primaryText,
  secondaryText,
  badge,
}: {
  primaryText: string;
  secondaryText?: string;
  badge?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-extrabold text-slate-950 dark:text-slate-50 tabular-nums">
          {primaryText}
        </span>
        {badge && (
          <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 text-xs font-extrabold text-[#10B981]">
            {badge}
          </span>
        )}
      </div>
      {secondaryText && (
        <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
          {secondaryText}
        </p>
      )}
    </div>
  );
}

export function StickyProgress({
  currentStep,
  totalSteps,
  label,
  percent,
}: {
  currentStep?: number;
  totalSteps?: number;
  label: string;
  percent: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="w-full space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[#1E3A8A] dark:text-blue-300">{label}</span>
        <span className="font-extrabold text-slate-700 dark:text-slate-300 tabular-nums">
          {currentStep && totalSteps ? `${currentStep}/${totalSteps} · ` : ''}
          {clamped}%
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
      >
        <div
          className="h-full origin-left rounded-full bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#F59E0B] transition-transform duration-300"
          style={{ transform: `scaleX(${clamped / 100})` }}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* StickyBulkActionBar                                                        */
/* -------------------------------------------------------------------------- */

export function StickyBulkActionBar({
  selectedCount,
  itemLabel = 'selected',
  onClear,
  children,
  aboveDock = false,
}: {
  selectedCount: number;
  itemLabel?: string;
  onClear: () => void;
  children: ReactNode;
  aboveDock?: boolean;
}) {
  if (selectedCount <= 0) return null;

  return (
    <StickyBottomBar
      visible={selectedCount > 0}
      aboveDock={aboveDock}
      ariaLabel="Bulk selection actions"
    >
      <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            role="status"
            aria-live="polite"
            className="inline-flex min-h-8 items-center rounded-lg bg-[#1E3A8A] px-2.5 text-xs font-extrabold text-white tabular-nums whitespace-nowrap"
          >
            {selectedCount} {itemLabel}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {children}
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>
    </StickyBottomBar>
  );
}
