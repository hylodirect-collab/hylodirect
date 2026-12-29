'use client';

import { MessageCircle, Phone } from 'lucide-react';

export interface ContactActionBarProps {
  callLabel: string;
  whatsappLabel: string;
  phoneHref?: string;
  whatsappHref?: string;
  disabled?: boolean;
  inactiveLabel?: string;
  onCall?: () => void;
  onWhatsApp?: () => void;
  className?: string;
}

/**
 * Sticky bottom contact action bar with equal 48px Call & WhatsApp buttons.
 * Swaps cleanly to a calm muted status notice when disabled / inactive.
 */
export function ContactActionBar({
  callLabel,
  whatsappLabel,
  phoneHref,
  whatsappHref,
  disabled = false,
  inactiveLabel,
  onCall,
  onWhatsApp,
  className = '',
}: ContactActionBarProps) {
  return (
    <div
      className={`sticky bottom-0 z-30 border-t border-line bg-surface/95 px-3.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm ${className}`}
    >
      {disabled ? (
        <div className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-line bg-surface-subtle px-4 py-2 text-center text-sm font-medium leading-[1.5] text-ink-secondary">
          {inactiveLabel || ''}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {phoneHref ? (
            <a
              href={phoneHref}
              onClick={onCall}
              className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Phone className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{callLabel}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onCall}
              className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Phone className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{callLabel}</span>
            </button>
          )}

          {whatsappHref ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onWhatsApp}
              className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-2 rounded-xl bg-success px-4 text-sm font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:opacity-95 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-canvas"
            >
              <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{whatsappLabel}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onWhatsApp}
              className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-2 rounded-xl bg-success px-4 text-sm font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:opacity-95 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-canvas"
            >
              <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{whatsappLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
