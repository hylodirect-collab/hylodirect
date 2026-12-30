'use client';

import { useState } from 'react';
import { Calendar, Check, CheckCircle2, Clock, Copy, MapPin, Ticket } from 'lucide-react';
import { CodeDigitStrip } from '@/components/ui/CodeDigitStrip';

export type TicketPassTone = 'fitness' | 'events';

export interface TicketPassCardProps {
  /** Tone maps strictly to scoped surface tokens (`fitness` = emerald, `events` = violet). */
  tone: TicketPassTone;
  /** Top badge label (e.g. "Free Trial Pass" or "Free Event Pass"). */
  passBadge: string;
  /** Main venue or gym/event title. */
  title: string;
  /** Optional subtitle (e.g. batch label or organizer name). */
  subtitle?: string;
  /** Optional date/slot string displayed with tabular-nums. */
  slotLabel?: string;
  /** Optional area / venue location string. */
  venueLabel?: string;
  /** 4-digit pass / check-in code. */
  passCode: string;
  /** Label shown inside CodeDigitStrip. */
  codeLabel: string;
  /** Short hint shown beneath code label. */
  codeHint: string;
  /** Copy button text & copied confirmation text. */
  copyLabel: string;
  copiedLabel: string;
  /** Optional confirmation badge text (e.g. "Pass Active" / "Confirmed"). */
  statusLabel?: string;
  /** Optional footer note (e.g. non-medical / show at front desk). */
  footerNote?: string;
  className?: string;
}

/**
 * Shared perforated ticket-stub 4-digit pass card.
 * Reused across Gym Free Trial Pass (US-44) and Town Hub Event RSVP Pass (US-42).
 * Uses GPU-only pop-in (scale 0.95 -> 1) and checkmark pulse; respects prefers-reduced-motion.
 */
export function TicketPassCard({
  tone,
  passBadge,
  title,
  subtitle,
  slotLabel,
  venueLabel,
  passCode,
  codeLabel,
  codeHint,
  copyLabel,
  copiedLabel,
  statusLabel,
  footerNote,
  className = '',
}: TicketPassCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const clean = String(passCode || '').trim();
    if (!clean) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(clean).catch(() => undefined);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const heroClass = tone === 'fitness' ? 'hd-hero-fitness' : 'hd-hero-events';
  const surfaceAttr = tone === 'fitness' ? 'fitness' : 'town';
  const moduleAttr = tone === 'fitness' ? 'gyms' : 'events';
  const stripTone = tone === 'fitness' ? 'success' : 'brand';

  return (
    <div
      data-surface={surfaceAttr}
      data-module={moduleAttr}
      className={`hd-ticket-pop relative overflow-hidden rounded-2xl border border-sf-accent-border bg-surface text-ink shadow-sm ${className}`}
    >
      {/* Curated Duo-Tone Ticket Header */}
      <div className={`${heroClass} relative px-4 pt-4 pb-5 text-white`}>
        <div className="flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-0.5 text-xs font-semibold leading-[1.45] backdrop-blur-xs">
            <Ticket className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{passBadge}</span>
          </span>

          {statusLabel && (
            <span className="hd-check-pulse inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-semibold leading-[1.45] text-slate-900">
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                strokeWidth={2.2}
                aria-hidden="true"
              />
              <span>{statusLabel}</span>
            </span>
          )}
        </div>

        <h3 className="mt-3 line-clamp-2 text-base font-bold leading-[1.45] text-white">
          {title}
        </h3>
        {subtitle && (
          <p className="mt-0.5 line-clamp-1 text-xs font-medium leading-[1.5] text-white/85">
            {subtitle}
          </p>
        )}
      </div>

      {/* Perforated Tear Line with Side Cutout Notches */}
      <div className="relative flex items-center bg-surface" aria-hidden="true">
        <span className="hd-ticket-notch -ml-3 h-6 w-6 shrink-0 rounded-full border" />
        <div className="mx-1 h-0 flex-1 border-t-2 border-dashed border-sf-accent-border" />
        <span className="hd-ticket-notch -mr-3 h-6 w-6 shrink-0 rounded-full border" />
      </div>

      {/* Ticket Stub Body */}
      <div className="space-y-3 px-4 pt-2 pb-4">
        {(slotLabel || venueLabel) && (
          <div className="space-y-1.5 rounded-xl bg-sf-accent-soft px-3 py-2.5 text-xs leading-[1.5] text-ink">
            {slotLabel && (
              <div className="flex items-center gap-2 font-semibold tabular-nums">
                {tone === 'fitness' ? (
                  <Clock className="h-3.5 w-3.5 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                )}
                <span className="min-w-0 truncate">{slotLabel}</span>
              </div>
            )}
            {venueLabel && (
              <div className="flex items-center gap-2 text-ink-secondary">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-sf-accent-ink" strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 line-clamp-2">{venueLabel}</span>
              </div>
            )}
          </div>
        )}

        <CodeDigitStrip
          code={passCode}
          label={codeLabel}
          sublabel={codeHint}
          tone={stripTone}
          action={
            <button
              type="button"
              onClick={handleCopy}
              className="hd-press-surface inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-sf-accent-border bg-surface px-2.5 text-xs font-semibold leading-[1.45] text-sf-accent-ink hover:bg-sf-accent-soft"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{copied ? copiedLabel : copyLabel}</span>
            </button>
          }
        />

        {footerNote && (
          <p className="text-center text-xs font-normal leading-[1.5] text-muted">
            {footerNote}
          </p>
        )}
      </div>
    </div>
  );
}
