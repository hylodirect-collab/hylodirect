'use client';

import { type ReactNode } from 'react';
import { Search, X } from 'lucide-react';

export interface LiveSearchPillProps {
  value: string;
  matchCount: number;
  locale: 'en' | 'kn';
  placeholder: string;
  ariaLabel: string;
  clearLabel: string;
  onChange: (value: string) => void;
  trailingAction?: ReactNode;
  className?: string;
}

/** Search surface that keeps filtering synchronous and reports the caller's current match count. */
export function LiveSearchPill({
  value,
  matchCount,
  locale,
  placeholder,
  ariaLabel,
  clearLabel,
  onChange,
  trailingAction,
  className = '',
}: LiveSearchPillProps) {
  const count = Math.max(0, Math.floor(matchCount));
  const resultLabel =
    locale === 'kn'
      ? `${count} ${count === 1 ? 'ಫಲಿತಾಂಶ' : 'ಫಲಿತಾಂಶಗಳು'}`
      : `${count} found`;

  return (
    <div
      className={`flex min-h-11 min-w-0 items-center gap-1.5 rounded-2xl border border-white/80 bg-white/85 px-2 shadow-sm transition-[box-shadow,border-color] focus-within:border-[#1E3A8A] focus-within:ring-2 focus-within:ring-[#1E3A8A]/30 dark:border-slate-700 dark:bg-slate-900/85 dark:focus-within:border-[#F59E0B] dark:focus-within:ring-[#F59E0B]/35 ${className}`}
    >
      <Search className="ml-1 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-300" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="min-h-11 min-w-0 flex-1 bg-transparent px-1 text-base text-slate-950 outline-none placeholder:text-slate-500 focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 sm:text-sm dark:text-slate-50 dark:placeholder:text-slate-300"
      />
      <span
        aria-hidden="true"
        className="inline-flex max-w-[5.5rem] shrink-0 truncate rounded-full border border-slate-200 bg-white/70 px-1.5 py-1 text-xs font-bold tabular-nums text-slate-700 sm:px-2 sm:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      >
        {resultLabel}
      </span>
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={clearLabel}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] dark:text-slate-200 dark:hover:bg-white/10"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {trailingAction}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {resultLabel}
      </span>
    </div>
  );
}
