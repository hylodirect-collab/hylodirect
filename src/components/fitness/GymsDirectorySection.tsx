'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Dumbbell, Plus } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { GymDetailSheet } from '@/components/fitness/GymDetailSheet';
import { GymHeroCard } from '@/components/fitness/GymHeroCard';
import { GymTrialBookingSheet } from '@/components/fitness/GymTrialBookingSheet';
import { ListingSkeleton } from '@/components/town-hub/ui';
import type { GymMoodFilter, PublicServiceBusiness } from '@/lib/fitness/types';
import { computeGymOpenStatus } from '@/lib/fitness/validation';

export interface GymsDirectorySectionProps {
  locale: 'en' | 'kn';
  townId: string;
  townName: string;
  onPassBooked?: () => void;
}

export function GymsDirectorySection({
  locale,
  townId,
  townName,
  onPassBooked,
}: GymsDirectorySectionProps) {
  const t = useTranslations('fitness');
  const [gyms, setGyms] = useState<PublicServiceBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [filter, setFilter] = useState<GymMoodFilter>('all');
  const [detailGym, setDetailGym] = useState<PublicServiceBusiness | null>(null);
  const [bookingGym, setBookingGym] = useState<PublicServiceBusiness | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!townId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setLoading(true);
        setError(false);
      }
    });

    void fetch(`/api/v1/fitness/gyms?townId=${encodeURIComponent(townId)}&limit=20`)
      .then((res) => {
        if (!res.ok) throw new Error('Read failed');
        return res.json() as Promise<{ items?: PublicServiceBusiness[] }>;
      })
      .then((data) => {
        if (!active) return;
        setGyms(Array.isArray(data.items) ? data.items : []);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [townId, reloadNonce]);

  const filtered = useMemo(() => {
    return gyms.filter((gym) => {
      if (filter === 'all') return true;
      if (filter === 'open_now') return computeGymOpenStatus(gym.batches || [], nowMs).isOpen;
      if (filter === 'ladies_batch') {
        return (
          gym.batches.some((b) => b.gender === 'ladies') ||
          gym.facilities.some((f) => f.toLowerCase().includes('ladies'))
        );
      }
      if (filter === 'under_1000') {
        return typeof gym.lowestMonthlyInr === 'number' && gym.lowestMonthlyInr > 0 && gym.lowestMonthlyInr <= 1000;
      }
      if (filter === 'ac') {
        return gym.facilities.some((f) => f.trim().toLowerCase() === 'ac');
      }
      return true;
    });
  }, [gyms, filter, nowMs]);

  const filterChips: Array<{ id: GymMoodFilter; label: string }> = [
    { id: 'all', label: t('filterAll') },
    { id: 'open_now', label: t('filterOpenNow') },
    { id: 'ladies_batch', label: t('filterLadies') },
    { id: 'under_1000', label: t('filterUnder1000') },
    { id: 'ac', label: t('filterAc') },
  ];

  return (
    <section data-surface="fitness" data-module="gyms" className="space-y-3.5">
      {/* Header row with link to Gym Owner Starter Portal */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-[1.4] text-ink">
            {t('sectionTitle')}
          </h2>
          <p className="text-xs leading-[1.45] text-ink-secondary">
            {t('sectionSubtitle')}
          </p>
        </div>
        <Link
          href={`/${locale}/partner/fitness`}
          className="hd-press-surface inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-sf-accent-border bg-sf-accent-soft px-3 text-xs font-semibold leading-[1.4] text-sf-accent-ink hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{t('listYourGymBtn')}</span>
        </Link>
      </div>

      {/* Mood Filter Chips */}
      <div
        role="group"
        aria-label={t('sectionTitle')}
        className="-mx-3.5 flex gap-1.5 overflow-x-auto px-3.5 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {filterChips.map((chip) => {
          const active = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(chip.id)}
              className={`hd-press-surface min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-semibold leading-[1.4] transition-colors duration-150 ${
                active
                  ? 'border-sf-cta bg-sf-cta text-white'
                  : 'border-line bg-surface text-ink-secondary hover:border-sf-accent-border hover:text-ink'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-danger/30 bg-danger-surface p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-danger">{t('errorTitle')}</p>
              <p className="text-xs text-ink-secondary">{t('errorDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-[44px] shrink-0 rounded-xl border border-danger/30 bg-surface px-4 text-xs font-semibold text-danger"
          >
            {t('retryBtn')}
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ListingSkeleton variant="listing" count={2} />
        </div>
      ) : gyms.length === 0 ? (
        <EmptyState
          icon={Dumbbell}
          title={t('emptyTitle', { town: townName || '...' })}
          description={t('emptyDesc')}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Dumbbell}
          title={t('emptyFilteredTitle')}
          description={t('emptyFilteredDesc')}
          ctaLabel={t('clearFilterBtn')}
          onCta={() => setFilter('all')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {filtered.map((gym, idx) => (
            <GymHeroCard
              key={gym.id}
              gym={gym}
              locale={locale}
              index={idx}
              nowMs={nowMs}
              onOpenDetail={(g) => setDetailGym(g)}
              onBookTrial={(g) => setBookingGym(g)}
            />
          ))}
        </div>
      )}

      <GymDetailSheet
        open={Boolean(detailGym)}
        gym={detailGym}
        locale={locale}
        nowMs={nowMs}
        onClose={() => setDetailGym(null)}
        onBookTrial={(g) => {
          setDetailGym(null);
          setBookingGym(g);
        }}
      />

      <GymTrialBookingSheet
        open={Boolean(bookingGym)}
        gym={bookingGym}
        locale={locale}
        onClose={() => setBookingGym(null)}
        onBooked={() => onPassBooked?.()}
      />
    </section>
  );
}
