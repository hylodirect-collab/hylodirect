'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyTextToClipboard } from './clipboard';

export interface CopyChipProps {
  value: string;
  locale: 'en' | 'kn';
  label?: string;
  className?: string;
}

/** Copy a short identifier and announce success or failure to assistive technology. */
export function CopyChip({ value, locale, label, className = '' }: CopyChipProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const resetRef = useRef<number | null>(null);
  const isKn = locale === 'kn';

  useEffect(
    () => () => {
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    },
    []
  );

  const handleCopy = async () => {
    try {
      await copyTextToClipboard(value);
      setStatus('copied');
    } catch {
      setStatus('error');
    }
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(() => setStatus('idle'), 2200);
  };

  const text =
    status === 'copied'
      ? (isKn ? 'ನಕಲಿಸಲಾಗಿದೆ ✓' : 'Copied ✓')
      : status === 'error'
        ? (isKn ? 'ನಕಲಿಸಲಾಗಲಿಲ್ಲ' : 'Copy failed')
        : label || (isKn ? 'ನಕಲಿಸಿ' : 'Copy');

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      disabled={!value}
      aria-label={`${text}: ${value}`}
      className={`inline-flex min-h-11 min-w-0 max-w-full items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full border border-white/70 bg-slate-100/85 px-3 text-xs font-bold text-slate-800 shadow-sm transition-colors hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 motion-reduce:transition-none ${className}`}
    >
      {status === 'copied' ? (
        <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span className="min-w-0 truncate">{text}</span>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {text}
      </span>
    </button>
  );
}
