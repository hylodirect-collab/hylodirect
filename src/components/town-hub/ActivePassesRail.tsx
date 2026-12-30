'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Calendar, ChevronRight, Dumbbell, Ticket } from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { TicketPassCard } from '@/components/common/TicketPassCard';
import { apiFetch } from '@/lib/api/client';
import type { ActivePassSummary } from '@/lib/fitness/types';

export interface ActivePassesRailProps {
  locale: 'en' | 'kn';
  signedIn: boolean;
  /** Increment to refetch cleanly right after booking a pass or RSVP. */
  refreshKey?: number;
}

function formatPassSlot(raw: string | undefined, locale: 'en' | 'kn'): string | undefined {
  if (!raw) return undefined;
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed) && raw.includes('T')) {
    return new Date(parsed).toLocaleString(locale === 'kn' ? 'kn-IN' : 'en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    });
  }
  return raw;
}

/**
 * "Your Active Passes" top rail: floats active Gym Free Trial & Event RSVP
 * passes as compact tappable mini-tickets opening the shared TicketPassCard.
 * Zero polling or focus refetch loops (CR-55 compliant).
 */
export function ActivePassesRail({
  locale,
  signedIn,
  refreshKey = 0,
}: ActivePassesRailProps) {
  const tHub = useTranslations('townHub');
  const tFit = useTranslations('fitness');
  const [passes, setPasses] = useState<ActivePassSummary[]>([]);
  const [selected, setSelected] = useState<ActivePassSummary | null>(null);

  useEffect(() => {
    if (!signedIn) {
      queueMicrotask(() => setPasses([]));
      return;
    }
    let active = true;
    void apiFetch('/api/v1/town-hub/active-passes', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: ActivePassSummary[] } | null) => {
        if (!active || !data || !Array.isArray(data.items)) return;
        setPasses(data.items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [signedIn, refreshKey]);

  if (!signedIn || passes.length === 0) return null;

  return (
    <section aria-label={tHub('activePassesTitle')} className="space-y-2">
      <div className="flex items-center gap-1.5 px-0.5">
        <Ticket className="h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
        <h2 className="text-xs font-bold leading-[1.45] text-ink">
          {tHub('activePassesTitle')}
        </h2>
        <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-semibold leading-[1.3] text-ink-secondary tabular-nums">
          {passes.length}
        </span>
      </div>

      <div className="-mx-3.5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-3.5 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        {passes.map((pass) => {
          const isGym = pass.kind === 'gym_trial';
          return (
            <button
              key={pass.id}
              type="button"
              data-surface={isGym ? 'fitness' : 'town'}
              data-module={isGym ? 'gyms' : 'events'}
              onClick={() => setSelected(pass)}
              className="hd-press-surface flex min-h-[60px] w-[240px] shrink-0 snap-start items-center gap-2.5 rounded-2xl border border-sf-accent-border bg-surface p-2.5 text-left shadow-xs hover:bg-sf-accent-soft"
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${
                  isGym ? 'hd-hero-fitness' : 'hd-hero-events'
                }`}
              >
                {isGym ? (
                  <Dumbbell className="h-4.5 w-4.5" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Calendar className="h-4.5 w-4.5" strokeWidth={2} aria-hidden="true" />
                )}
              </span>

              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold leading-[1.4] text-ink">
                  {pass.title}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs font-medium leading-[1.4] text-sf-accent-ink tabular-nums">
                  <span>{isGym ? tHub('activePassGymLabel') : tHub('activePassEventLabel')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold">{pass.passCode}</span>
                </span>
              </span>

              <ChevronRight className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <ActionBottomSheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.kind === 'gym_trial' ? tFit('trialPassBadge') : tHub('passEventBadge')}
        subtitle={selected?.title}
      >
        {selected && (
          <TicketPassCard
            tone={selected.kind === 'gym_trial' ? 'fitness' : 'events'}
            passBadge={
              selected.kind === 'gym_trial'
                ? tFit('trialPassBadge')
                : tHub('passEventBadge')
            }
            statusLabel={tHub('passActiveBadge')}
            title={selected.title}
            subtitle={selected.subtitle}
            slotLabel={formatPassSlot(selected.slotLabel, locale)}
            venueLabel={selected.venueLabel}
            passCode={selected.passCode}
            codeLabel={selected.kind === 'gym_trial' ? tFit('trialCodeLabel') : tHub('rsvpPassCodeLabel')}
            codeHint={selected.kind === 'gym_trial' ? tFit('trialCodeHint') : tHub('rsvpPassHint')}
            copyLabel={tHub('passCopyBtn')}
            copiedLabel={tHub('passCopiedBtn')}
            footerNote={
              selected.kind === 'gym_trial'
                ? tFit('trialPassFooter')
                : tHub('passEventFooter')
            }
          />
        )}
      </ActionBottomSheet>
    </section>
  );
}
