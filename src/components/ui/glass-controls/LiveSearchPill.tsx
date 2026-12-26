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
  void matchCount;
  void locale;

  return (
    <div
      className={`flex h-11 min-w-0 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-100/90 px-2.5 shadow-sm transition-colors focus-within:border-[#1E3A8A]/60 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:ring-2 focus-within:ring-[#1E3A8A]/10 dark:border-slate-700 dark:bg-slate-900/85 dark:focus-within:border-[#F59E0B] dark:focus-within:ring-[#F59E0B]/20 ${className}`}
    >
      <Search className="ml-0.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-300" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-full min-w-0 flex-1 border-0 bg-transparent px-1 text-base text-slate-900 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 sm:text-sm dark:text-slate-50 dark:placeholder:text-slate-400"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={clearLabel}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-[#1E3A8A] dark:text-slate-200 dark:hover:bg-white/10"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {trailingAction}
    </div>
  );
}
