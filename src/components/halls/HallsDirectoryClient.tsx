'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  BadgeCheck,
  Building2,
  Calendar,
  Car,
  ChevronLeft,
  Loader2,
  MapPin,
  Plus,
  Snowflake,
  Users,
  Utensils,
  Leaf,
} from 'lucide-react';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { readSavedTownChoice } from '@/components/storefront/TownDetectionPrompt';
import type {
  HallCapacityBand,
  HallSlot,
  PublicFunctionHall,
} from '@/lib/halls/types';
import { getTodayIstYmd } from '@/lib/halls/calendar';
import { formatInrAmount } from '@/lib/town-hub/validation';

interface HallsDirectoryClientProps {
  locale: 'en' | 'kn';
}

export function HallsDirectoryClient({ locale }: HallsDirectoryClientProps) {
  const isKn = locale === 'kn';
  const router = useRouter();
  const t = useTranslations('functionHalls');
  const { config, ready: configReady } = usePublicConfig();
  const featureEnabled = config.globalConfig?.features.functionHalls !== false;

  const [townId, setTownId] = useState('');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState<HallSlot>('full_day');
  const [capacityBand, setCapacityBand] = useState<HallCapacityBand>('all');
  const [isAc, setIsAc] = useState(false);
  const [vegOnly, setVegOnly] = useState(false);
  const [hasParking, setHasParking] = useState(false);

  const [halls, setHalls] = useState<PublicFunctionHall[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const saved = readSavedTownChoice();
    const availableIds = Object.keys(config.cities || {});
    const resolved =
      (saved?.cityId && availableIds.includes(saved.cityId) ? saved.cityId : '') ||
      availableIds[0] ||
      '';
    if (!resolved) return;
    queueMicrotask(() => {
      setTownId((prev) => (prev === resolved ? prev : resolved));
    });
  }, [config.cities, configReady]);

  const townEntry = townId ? config.cities?.[townId] : undefined;
  const townName =
    (isKn ? townEntry?.name?.kn : townEntry?.name?.en) ||
    townEntry?.name?.en ||
    townId;

  const loadHalls = useCallback(async () => {
    if (!townId || !featureEnabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const qs = new URLSearchParams({ townId });
      if (capacityBand !== 'all') qs.set('capacityBand', capacityBand);
      if (isAc) qs.set('isAc', '1');
      if (vegOnly) qs.set('vegOnly', '1');
      if (hasParking) qs.set('hasParking', '1');
      if (date) {
        qs.set('date', date);
        qs.set('slot', slot);
      }
      const res = await fetch(`/api/v1/town-hub/halls?${qs.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        setError(true);
        return;
      }
      const json = (await res.json()) as { items?: PublicFunctionHall[] };
      setHalls(Array.isArray(json.items) ? json.items : []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [townId, featureEnabled, capacityBand, isAc, vegOnly, hasParking, date, slot]);

  useEffect(() => {
    void reloadNonce;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadHalls();
    });
    return () => {
      active = false;
    };
  }, [loadHalls, reloadNonce]);

  const hasFilters =
    Boolean(date) || capacityBand !== 'all' || isAc || vegOnly || hasParking;

  if (configReady && !featureEnabled) {
    return (
      <div className="min-h-[100svh] bg-canvas px-4 py-10 text-ink">
        <div className="mx-auto max-w-lg">
          <EmptyState
            icon={Building2}
            title={t('disabledTitle')}
            description={t('disabledDesc')}
            ctaLabel={t('backToTownHub')}
            onCta={() => router.push(`/${locale}/town-hub`)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100svh] bg-canvas pb-[calc(3rem+env(safe-area-inset-bottom))] text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <Link
            href={`/${locale}/town-hub`}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl pr-2 text-xs font-semibold text-ink-secondary hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>{t('backToTownHub')}</span>
          </Link>
          <p className="truncate text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
            {t('tileTitle')}
          </p>
          <Link
            href={`/${locale}/vendor/halls`}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            <span>{t('listYourHall')}</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6">
        <section className="space-y-1">
          <h1 className="text-lg font-bold text-ink [&:lang(kn)]:leading-[1.4]">
            {t('directoryTitle')}
          </h1>
          <p className="text-xs leading-[1.5] text-ink-secondary">
            {t('directorySubtitle')}
          </p>
        </section>

        {/* Filter Bar */}
        <section className="space-y-2.5 rounded-2xl border border-line bg-surface p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_9.5rem_auto]">
            <label className="block min-w-0">
              <span className="mb-1 block text-[11px] font-semibold text-muted">
                {t('filterDate')}
              </span>
              <input
                type="date"
                min={getTodayIstYmd()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[44px] w-full min-w-0 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-medium text-ink tabular-nums"
              />
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-[11px] font-semibold text-muted">
                {t('filterSlot')}
              </span>
              <select
                value={slot}
                onChange={(e) => setSlot(e.target.value as HallSlot)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-2.5 text-xs font-medium text-ink"
              >
                <option value="full_day">{t('slotFullDay')}</option>
                <option value="morning">{t('slotMorning')}</option>
                <option value="evening">{t('slotEvening')}</option>
              </select>
            </label>
            {hasFilters && (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => {
                    setDate('');
                    setSlot('full_day');
                    setCapacityBand('all');
                    setIsAc(false);
                    setVegOnly(false);
                    setHasParking(false);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink-secondary hover:bg-surface-subtle sm:w-auto"
                >
                  {t('filterClear')}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', t('filterAllCapacity')],
                ['small', t('filterCapSmall')],
                ['medium', t('filterCapMedium')],
                ['large', t('filterCapLarge')],
              ] as const
            ).map(([band, label]) => {
              const active = capacityBand === band;
              return (
                <button
                  key={band}
                  type="button"
                  onClick={() => setCapacityBand(band)}
                  className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold tabular-nums transition ${
                    active
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-surface-subtle text-ink-secondary hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={isAc}
              onClick={() => setIsAc((v) => !v)}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-semibold transition ${
                isAc
                  ? 'border-brand bg-info-surface text-brand dark:text-info'
                  : 'border-line bg-surface text-ink-secondary hover:text-ink'
              }`}
            >
              <Snowflake className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('amenityAc')}</span>
            </button>
            <button
              type="button"
              aria-pressed={vegOnly}
              onClick={() => setVegOnly((v) => !v)}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-semibold transition ${
                vegOnly
                  ? 'border-success/50 bg-success-surface text-success'
                  : 'border-line bg-surface text-ink-secondary hover:text-ink'
              }`}
            >
              <Leaf className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('amenityVegOnly')}</span>
            </button>
            <button
              type="button"
              aria-pressed={hasParking}
              onClick={() => setHasParking((v) => !v)}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-semibold transition ${
                hasParking
                  ? 'border-brand bg-info-surface text-brand dark:text-info'
                  : 'border-line bg-surface text-ink-secondary hover:text-ink'
              }`}
            >
              <Car className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('amenityParking')}</span>
            </button>
          </div>
        </section>

        {/* Results */}
        {loading ? (
          <div className="flex min-h-[180px] items-center justify-center rounded-2xl border border-line bg-surface">
            <Loader2 className="h-6 w-6 animate-spin text-brand dark:text-info" aria-hidden="true" />
          </div>
        ) : error ? (
          <div className="space-y-3 rounded-2xl border border-line bg-surface p-6 text-center">
            <p className="text-sm font-semibold text-ink">{t('loadError')}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-hover"
            >
              {t('retry')}
            </button>
          </div>
        ) : halls.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={t('emptyTitle', { townName: townName || t('tileTitle') })}
            description={t('emptyDesc')}
            ctaLabel={t('emptyCta')}
            onCta={() => router.push(`/${locale}/vendor/halls`)}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {halls.map((hall) => {
              const title = isKn && hall.nameKn ? hall.nameKn : hall.nameEn;
              const cover = hall.photos?.[0];
              return (
                <Link
                  key={hall.hallId}
                  href={`/${locale}/town-hub/halls/${encodeURIComponent(hall.hallId)}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:border-brand/40"
                >
                  <div className="relative h-40 w-full overflow-hidden bg-brand">
                    {cover ? (
                      <Image
                        src={cover}
                        alt={title}
                        fill
                        unoptimized
                        sizes="(max-width: 640px) 100vw, 360px"
                        className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand via-brand-hover to-ink">
                        <Building2
                          className="h-10 w-10 text-white/75"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </div>
                    )}
                    <div className="absolute right-2.5 bottom-2.5 rounded-full bg-surface/95 px-2.5 py-1 text-xs font-bold text-ink tabular-nums shadow-xs">
                      {t('startingFrom', { amount: formatInrAmount(hall.startingTariffInr) })}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col gap-2 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-2 text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                        {title}
                      </h2>
                      {hall.isVerified && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-info-surface px-2 py-0.5 text-[11px] font-semibold text-brand dark:text-info">
                          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('verified')}</span>
                        </span>
                      )}
                    </div>

                    <p className="flex items-center gap-1 truncate text-xs text-ink-secondary">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                      <span className="truncate">{hall.address}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-ink-secondary">
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2 py-0.5 tabular-nums">
                        <Users className="h-3 w-3" aria-hidden="true" />
                        {t('guestsShort', { count: hall.capacity.toLocaleString('en-IN') })}
                      </span>
                      {hall.isAc && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-info-surface px-2 py-0.5 text-brand dark:text-info">
                          <Snowflake className="h-3 w-3" aria-hidden="true" />
                          {t('amenityAc')}
                        </span>
                      )}
                      {hall.vegOnly && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-success-surface px-2 py-0.5 text-success">
                          <Leaf className="h-3 w-3" aria-hidden="true" />
                          {t('amenityVegOnly')}
                        </span>
                      )}
                      {hall.hasDiningHall && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-subtle px-2 py-0.5">
                          <Utensils className="h-3 w-3" aria-hidden="true" />
                          {t('amenityDining')}
                        </span>
                      )}
                    </div>

                    <div className="mt-auto flex items-center justify-between border-t border-line/70 pt-2.5 text-xs font-semibold text-brand dark:text-info">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('viewCalendar')}
                      </span>
                      <span className="text-[11px] font-medium text-muted">
                        {t('perDayNote')}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
