'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Share2 } from 'lucide-react';

interface ShareProductButtonProps {
  /** Locale-aware relative path, e.g. /en/store/abc/product/xyz */
  productPath: string;
  productName: string;
  unit?: string;
  price?: number;
  locale: 'en' | 'kn';
  className?: string;
}

async function copyTextFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.top = '-9999px';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function ShareProductButton({
  productPath,
  productName,
  unit,
  price,
  locale,
  className = '',
}: ShareProductButtonProps) {
  const isKn = locale === 'kn';
  const [copied, setCopied] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => {
      setToastMsg(null);
      setCopied(false);
    }, 2200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const fullUrl = productPath.startsWith('http') ? productPath : `${origin}${productPath}`;
    const cleanUnit = unit ? ` (${unit.trim()})` : '';
    const priceText = typeof price === 'number' && price > 0 ? `₹${price}` : '';
    const shareText = isKn
      ? priceText
        ? `HyloDirect ನಲ್ಲಿ ${productName}${cleanUnit} ${priceText} ಗೆ ನೋಡಿ!`
        : `HyloDirect ನಲ್ಲಿ ${productName}${cleanUnit} ನೋಡಿ!`
      : priceText
        ? `Check out ${productName}${cleanUnit} at ${priceText} on HyloDirect!`
        : `Check out ${productName}${cleanUnit} on HyloDirect!`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: productName,
          text: shareText,
          url: fullUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // fall through to clipboard copy if share API fails
      }
    }

    const ok = await copyTextFallback(`${shareText} ${fullUrl}`);
    if (ok) {
      setCopied(true);
      setToastMsg(isKn ? 'ಹಂಚಲು ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ!' : 'Link copied to share!');
    } else {
      setToastMsg(isKn ? 'ಲಿಂಕ್ ನಕಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not copy link.');
    }
  };

  const label = isKn ? `${productName} ಹಂಚಿಕೊಳ್ಳಿ` : `Share ${productName}`;

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={(e) => void handleShare(e)}
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 text-slate-600 dark:text-slate-300 shadow-xs backdrop-blur-xs transition hover:border-[#1E3A8A]/40 hover:text-[#1E3A8A] dark:hover:text-blue-300 active:scale-95 ${className}`}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
        ) : (
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      {toastMsg &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed inset-x-0 top-14 z-[100] flex justify-center px-4"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-800/60 bg-[#1E3A8A] px-3.5 py-2 text-xs font-extrabold text-white shadow-lg">
              <Check className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
              <span>{toastMsg}</span>
            </span>
          </div>,
          document.body
        )}
    </>
  );
}
