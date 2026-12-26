'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';

export interface BrandedSelectOption {
  value: string;
  label: string;
  secondaryLabel?: string;
  metadata?: string;
  searchText?: string;
  badge?: string;
  badgeTone?: 'navy' | 'amber' | 'emerald' | 'rose' | 'slate';
  icon?: ReactNode;
  logoUrl?: string;
  swatchHex?: string;
  disabled?: boolean;
}

interface BrandedSelectionSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  options: BrandedSelectOption[];
  mode?: 'select' | 'actions';
  multiple?: boolean;
  value?: string;
  values?: string[];
  onChange?: (value: string) => void;
  onChangeMultiple?: (values: string[]) => void;
  searchable?: boolean;
  searchPosition?: 'top' | 'below-list';
  autoFocusSearch?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  clearLabel?: string;
  doneLabel?: string;
}

const BADGE_CLASSES: Record<NonNullable<BrandedSelectOption['badgeTone']>, string> = {
  navy: 'bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  emerald: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-200',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
const EMPTY_VALUES: string[] = [];

export function BrandedSelectionSheet({
  open,
  onClose,
  title,
  subtitle,
  options,
  mode = 'select',
  multiple = false,
  value = '',
  values = EMPTY_VALUES,
  onChange,
  onChangeMultiple,
  searchable = false,
  searchPosition = 'top',
  autoFocusSearch,
  searchPlaceholder = 'Search options...',
  emptyText = 'No matching options found.',
  clearLabel = 'Clear',
  doneLabel = 'Done',
}: BrandedSelectionSheetProps) {
  const [query, setQuery] = useState('');
  const [draftValues, setDraftValues] = useState<string[]>(values);
  const searchRef = useRef<HTMLInputElement | null>(null);
  // Never auto-focus search on sheet open so the soft keyboard doesn't cover options across mobile portals.
  const shouldAutoFocusSearch = Boolean(autoFocusSearch);
  const { maxHeightPx, viewportHeight, keyboardOpen } = useVisualViewportHeight(open, 12);

  useBackDismiss(open, onClose);

  useEffect(() => {
    if (!open) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setQuery('');
      setDraftValues(values);
    });
    return () => {
      active = false;
    };
  }, [open, values]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !shouldAutoFocusSearch) return;
    const timer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, shouldAutoFocusSearch]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.secondaryLabel || ''} ${opt.metadata || ''} ${opt.value} ${opt.searchText || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [options, query]);

  if (!open || typeof document === 'undefined') return null;

  const isSelected = (optValue: string) =>
    multiple ? draftValues.includes(optValue) : value === optValue;

  const handleSelectOption = (opt: BrandedSelectOption) => {
    if (opt.disabled) return;
    if (multiple) {
      setDraftValues((prev) =>
        prev.includes(opt.value)
          ? prev.filter((v) => v !== opt.value)
          : [...prev, opt.value]
      );
      return;
    }
    onChange?.(opt.value);
    onClose();
  };

  const searchBlock = searchable ? (
    <div className="shrink-0 border-y border-slate-100 bg-slate-50/70 px-3.5 py-1.5 dark:border-slate-800 dark:bg-slate-900/80">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={(e) => {
            window.setTimeout(() => {
              e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            }, 80);
          }}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-11 pl-9 text-base text-slate-900 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:text-sm"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  ) : null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-hylo-selection-sheet="true"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
    >
      <div
        style={
          maxHeightPx
            ? {
                maxHeight: `${Math.min(
                  maxHeightPx,
                  Math.round((viewportHeight || maxHeightPx) * (keyboardOpen ? 0.96 : 0.8))
                )}px`,
              }
            : undefined
        }
        className="flex min-h-0 max-h-[80svh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 sm:max-w-lg sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-extrabold text-slate-950 dark:text-white sm:text-base">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Optional Search Input (top) */}
        {searchPosition === 'top' && searchBlock}

        {/* Options List */}
        <div
          role="listbox"
          aria-multiselectable={multiple || undefined}
          className={`min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-3 ${
            !multiple && searchPosition === 'top' ? 'pb-[calc(1.25rem+env(safe-area-inset-bottom))]' : ''
          }`}
        >
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {emptyText}
            </div>
          ) : (
            filtered.map((opt) => {
              const isActionMode = mode === 'actions';
              const selected = !isActionMode && isSelected(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  role={isActionMode ? 'menuitem' : 'option'}
                  aria-selected={isActionMode ? undefined : selected}
                  disabled={opt.disabled}
                  onClick={() => handleSelectOption(opt)}
                  className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    selected
                      ? 'border-[#1E3A8A] bg-blue-50/75 dark:border-[#F59E0B] dark:bg-blue-950/40'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {opt.swatchHex ? (
                      <span
                        aria-hidden="true"
                        className="h-8 w-8 shrink-0 rounded-xl border border-slate-200 shadow-2xs dark:border-slate-700"
                        style={{ backgroundColor: opt.swatchHex }}
                      />
                    ) : opt.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={opt.logoUrl}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 bg-white dark:bg-slate-900 object-cover dark:border-slate-700"
                      />
                    ) : opt.icon ? (
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          opt.badgeTone === 'rose'
                            ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                            : 'bg-slate-100 text-[#1E3A8A] dark:bg-slate-800 dark:text-[#F59E0B]'
                        }`}
                      >
                        {opt.icon}
                      </span>
                    ) : null}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-xs font-extrabold sm:text-sm ${
                            isActionMode && opt.badgeTone === 'rose'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-950 dark:text-white'
                          }`}
                        >
                          {opt.label}
                        </span>
                        {opt.secondaryLabel && (
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            ({opt.secondaryLabel})
                          </span>
                        )}
                        {opt.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                              BADGE_CLASSES[opt.badgeTone || 'slate']
                            }`}
                          >
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      {opt.metadata && (
                        <p className="mt-0.5 truncate text-xs font-medium text-slate-600 dark:text-slate-400">
                          {opt.metadata}
                        </p>
                      )}
                    </div>
                  </div>

                  {isActionMode ? (
                    <ChevronRight
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 ${
                        opt.badgeTone === 'rose' ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                        selected
                          ? 'border-[#1E3A8A] bg-[#1E3A8A] text-[#F59E0B] dark:border-[#F59E0B] dark:bg-[#F59E0B] dark:text-[#14295F]'
                          : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 stroke-[2.75]" />}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Optional Search Input (below list) */}
        {searchPosition === 'below-list' && searchBlock}

        {/* Sticky Footer for Multi-Select */}
        {multiple && (
          <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setDraftValues([])}
              className="min-h-[44px] rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {clearLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeMultiple?.(draftValues);
                onClose();
              }}
              className="min-h-[44px] rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
            >
              {doneLabel} ({draftValues.length})
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

export function BrandedPickerTrigger({
  label,
  metadata,
  leading,
  swatchHex,
  ariaLabel,
  disabled = false,
  onClick,
  className = '',
}: {
  label: string;
  metadata?: string;
  leading?: ReactNode;
  swatchHex?: string;
  ariaLabel?: string;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel || label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-slate-900 shadow-2xs transition hover:border-[#1E3A8A]/45 focus-visible:outline-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${className}`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        {swatchHex ? (
          <span
            aria-hidden="true"
            className="h-6 w-6 shrink-0 rounded-lg border border-slate-200 shadow-2xs dark:border-slate-700"
            style={{ backgroundColor: swatchHex }}
          />
        ) : leading ? (
          <span className="shrink-0 text-[#1E3A8A] dark:text-[#F59E0B]">{leading}</span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-extrabold text-slate-950 dark:text-white sm:text-sm">
            {label}
          </span>
          {metadata && (
            <span className="block truncate text-xs font-medium text-slate-600 dark:text-slate-400">
              {metadata}
            </span>
          )}
        </span>
      </span>
      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
    </button>
  );
}

export function BrandedSelectField({
  value,
  options,
  onChange,
  title,
  placeholder = 'Select an option',
  ariaLabel,
  leading,
  swatchHex,
  searchable = false,
  searchPosition = 'top',
  autoFocusSearch,
  searchPlaceholder,
  disabled = false,
  className = '',
}: {
  value: string;
  options: BrandedSelectOption[];
  onChange: (value: string) => void;
  title: string;
  placeholder?: string;
  ariaLabel?: string;
  leading?: ReactNode;
  swatchHex?: string;
  searchable?: boolean;
  searchPosition?: 'top' | 'below-list';
  autoFocusSearch?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selectedOption = options.find((option) => option.value === value);

  return (
    <>
      <BrandedPickerTrigger
        label={selectedOption?.label || placeholder}
        ariaLabel={ariaLabel || title}
        leading={leading}
        swatchHex={swatchHex}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={className}
      />
      <BrandedSelectionSheet
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        options={options}
        value={value}
        onChange={onChange}
        searchable={searchable}
        searchPosition={searchPosition}
        autoFocusSearch={autoFocusSearch}
        searchPlaceholder={searchPlaceholder}
      />
    </>
  );
}
