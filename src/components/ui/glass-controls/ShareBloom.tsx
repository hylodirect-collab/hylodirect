'use client';

import { useEffect, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { copyTextToClipboard } from './clipboard';

export interface ShareBloomProps {
  url: string;
  title: string;
  text: string;
  locale: 'en' | 'kn';
  className?: string;
}

/** Shares a store/catalogue link and falls back to copying it when sharing is unavailable. */
export function ShareBloom({ url, title, text, locale, className = '' }: ShareBloomProps) {
  const [status, setStatus] = useState<'idle' | 'shared' | 'copied' | 'error'>('idle');
  const resetRef = useRef<number | null>(null);
  const isKn = locale === 'kn';

  useEffect(
    () => () => {
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    },
    []
  );

  const share = async () => {
    const shareUrl = new URL(url, window.location.origin).toString();
    setStatus('idle');
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title, text, url: shareUrl });
          setStatus('shared');
          if (resetRef.current !== null) window.clearTimeout(resetRef.current);
          resetRef.current = window.setTimeout(() => setStatus('idle'), 2400);
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      await copyTextToClipboard(shareUrl);
      setStatus('copied');
    } catch {
      setStatus('error');
    }
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(() => setStatus('idle'), 2400);
  };

  const statusText =
    status === 'shared'
      ? (isKn ? 'ಹಂಚಲಾಗಿದೆ ✓' : 'Shared ✓')
      : status === 'copied'
        ? (isKn ? 'ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ ✓' : 'Link copied ✓')
        : status === 'error'
          ? (isKn ? 'ಹಂಚಲಾಗಲಿಲ್ಲ' : 'Could not share')
          : '';

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void share()}
        aria-label={isKn ? 'ಅಂಗಡಿ ಹಂಚಿಕೊಳ್ಳಿ' : 'Share store'}
        className={`group relative inline-flex min-h-11 min-w-11 items-center justify-center overflow-hidden rounded-full border border-white/70 bg-white/80 text-[#1E3A8A] shadow-[0_8px_18px_-12px_rgba(16,185,129,0.5)] transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] dark:focus-visible:outline-[#F59E0B] dark:border-slate-600 dark:bg-slate-900/85 dark:text-slate-100 motion-reduce:transform-none motion-reduce:transition-none ${
          status === 'shared' || status === 'copied'
            ? 'ring-2 ring-emerald-500/40 shadow-[0_0_18px_rgba(16,185,129,0.32)]'
            : ''
        } ${className}`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.28)_0%,transparent_72%)] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        />
        <Share2 className="relative z-10 h-4 w-4" aria-hidden="true" />
      </button>
      <span aria-live="polite" aria-atomic="true" className="sr-only">
        {statusText}
      </span>
      {statusText && (
        <span
          aria-hidden="true"
          className={`max-w-20 truncate text-xs font-semibold ${
            status === 'error' ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {statusText}
        </span>
      )}
    </span>
  );
}
