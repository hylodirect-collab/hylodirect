'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  BadgeCheck,
  BedDouble,
  Building2,
  Car,
  CheckCircle2,
  ChevronLeft,
  Leaf,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Snowflake,
  Users,
  Utensils,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { EmptyState } from '@/components/common/EmptyState';
import { HallMonthCalendar } from '@/components/halls/HallMonthCalendar';
import { apiFetch } from '@/lib/api/client';
import { createSignInHref } from '@/lib/auth/return-to';
import {
  getCurrentIstMonthKey,
  hasSlotConflict,
} from '@/lib/halls/calendar';
import {
  HALL_EVENT_TYPES,
  type HallBooking,
  type HallCalendarDoc,
  type HallSlot,
  type PublicFunctionHall,
} from '@/lib/halls/types';
import { formatInrAmount } from '@/lib/town-hub/validation';

interface HallDetailClientProps {
  locale: 'en' | 'kn';
  hallId: string;
}

export function HallDetailClient({ locale, hallId }: HallDetailClientProps) {
  const isKn = locale === 'kn';
  const router = useRouter();
  const t = useTranslations('functionHalls');
  const { user } = useAuthSession();

  const [monthKey, setMonthKey] = useState<string>(() => getCurrentIstMonthKey());
  const [hall, setHall] = useState<PublicFunctionHall | null>(null);
  const [calendar, setCalendar] = useState<HallCalendarDoc | null>(null);
  const [renderNowMs, setRenderNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [calLoading, setCalLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [activePhoto, setActivePhoto] = useState(0);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<HallSlot>('full_day');
  const [eventType, setEventType] = useState<string>(HALL_EVENT_TYPES[0]);
  const [guestCount, setGuestCount] = useState<string>('250');
  const [buyerName, setBuyerName] = useState<string>('');
  const [buyerPhone, setBuyerPhone] = useState<string>('');

  const [holdSheetOpen, setHoldSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<HallBooking | null>(null);

  useEffect(() => {
    if (!user) return;
    queueMicrotask(() => {
      setBuyerName((prev) => prev || user.displayName || '');
      setBuyerPhone((prev) => prev || user.phone || '');
    });
  }, [user]);

  const loadHallAndCalendar = useCallback(
    async (targetMonth: string, initial: boolean) => {
      if (initial) setLoading(true);
      else setCalLoading(true);
      try {
        const res = await fetch(
          `/api/v1/town-hub/halls/${encodeURIComponent(hallId)}?month=${encodeURIComponent(targetMonth)}`,
          { cache: 'no-store' }
        );
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (!res.ok) return;
        const json = (await res.json()) as {
          hall?: PublicFunctionHall;
          calendar?: HallCalendarDoc;
        };
        if (json.hall) {
          setHall(json.hall);
          setGuestCount((prev) =>
            prev === '250' ? String(Math.min(250, json.hall!.capacity)) : prev
          );
        }
        if (json.calendar) {
          setCalendar(json.calendar);
          setRenderNowMs(Date.now());
        }
      } finally {
        setLoading(false);
        setCalLoading(false);
      }
    },
    [hallId]
  );

  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const isInitial = !hasLoadedOnceRef.current;
      hasLoadedOnceRef.current = true;
      void loadHallAndCalendar(monthKey, isInitial);
    });
    return () => {
      active = false;
    };
  }, [monthKey, loadHallAndCalendar]);

  const selectedDayEntry = selectedDate ? calendar?.days?.[selectedDate] : undefined;
  const selectedConflict = selectedDate
    ? hasSlotConflict(selectedDayEntry, slot, renderNowMs)
    : false;

  const handleSubmitHold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate || !hall) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/halls/${encodeURIComponent(hall.hallId)}/bookings`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: selectedDate,
            slot,
            eventType,
            guestCount: Number(guestCount),
            buyerName: buyerName.trim(),
            buyerPhone: buyerPhone.trim(),
          }),
        }
      );
      const json = (await res.json()) as { error?: string; booking?: HallBooking };
      if (!res.ok) {
        setFormError(
          res.status === 409 ? t('slotUnavailable') : json.error || t('loadError')
        );
        return;
      }
      if (json.booking) {
        setCreatedBooking(json.booking);
        await loadHallAndCalendar(monthKey, false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-canvas">
        <Loader2 className="h-6 w-6 animate-spin text-brand dark:text-info" aria-hidden="true" />
      </div>
    );
  }

  if (notFound || !hall) {
    return (
      <div className="min-h-[100svh] bg-canvas px-4 py-10">
        <div className="mx-auto max-w-lg">
          <EmptyState
            icon={Building2}
            title={t('disabledTitle')}
            description={t('disabledDesc')}
            ctaLabel={t('backToDirectory')}
            onCta={() => router.push(`/${locale}/town-hub/halls`)}
          />
        </div>
      </div>
    );
  }

  const title = isKn && hall.nameKn ? hall.nameKn : hall.nameEn;
  const photos = hall.photos || [];
  const currentPhoto = photos[activePhoto] || photos[0];

  return (
    <div className="min-h-[100svh] bg-canvas pb-[calc(6rem+env(safe-area-inset-bottom))] text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <Link
            href={`/${locale}/town-hub/halls`}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl pr-2 text-xs font-semibold text-ink-secondary hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>{t('backToDirectory')}</span>
          </Link>
          <p className="truncate text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
            {title}
          </p>
          <span className="w-14 shrink-0" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6">
        {/* Photo Gallery */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="relative h-56 w-full bg-brand sm:h-72">
            {currentPhoto ? (
              <Image
                src={currentPhoto}
                alt={title}
                fill
                unoptimized
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand via-brand-hover to-ink">
                <Building2 className="h-12 w-12 text-white/75" strokeWidth={1.5} aria-hidden="true" />
              </div>
            )}
          </div>
          {photos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto p-2.5">
              {photos.map((src, idx) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setActivePhoto(idx)}
                  aria-label={`Photo ${idx + 1}`}
                  className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                    idx === activePhoto ? 'border-brand' : 'border-transparent opacity-75'
                  }`}
                >
                  <Image
                    src={src}
                    alt={`${title} ${idx + 1}`}
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Hall Details */}
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                  {title}
                </h1>
                {hall.isVerified && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-info-surface px-2 py-0.5 text-[11px] font-semibold text-brand dark:text-info">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('verified')}</span>
                  </span>
                )}
              </div>
              <p className="flex items-start gap-1 text-xs text-ink-secondary">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                <span>{hall.address}</span>
              </p>
            </div>
            <div className="rounded-xl bg-accent-surface px-3 py-2 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-accent-ink">
                {t('perDayNote')}
              </p>
              <p className="text-base font-bold text-accent-ink tabular-nums">
                {formatInrAmount(hall.startingTariffInr)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs font-semibold text-ink-secondary">
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-1 tabular-nums">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {t('guestsShort', { count: hall.capacity.toLocaleString('en-IN') })}
            </span>
            {hall.isAc && (
              <span className="inline-flex items-center gap-1 rounded-full bg-info-surface px-2.5 py-1 text-brand dark:text-info">
                <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                {t('amenityAc')}
              </span>
            )}
            {hall.vegOnly && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-surface px-2.5 py-1 text-success">
                <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
                {t('amenityVegOnly')}
              </span>
            )}
            {hall.hasParking && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-1">
                <Car className="h-3.5 w-3.5" aria-hidden="true" />
                {t('amenityParking')}
              </span>
            )}
            {hall.hasDiningHall && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-1">
                <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
                {t('amenityDining')}
              </span>
            )}
            {hall.guestRoomsCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-1 tabular-nums">
                <BedDouble className="h-3.5 w-3.5" aria-hidden="true" />
                {t('roomsShort', { count: hall.guestRoomsCount })}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            {hall.phoneHref && (
              <a
                href={hall.phoneHref}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                <Phone className="h-4 w-4 text-brand dark:text-info" aria-hidden="true" />
                <span>{t('callOwner')}</span>
              </a>
            )}
            {hall.whatsappHref && (
              <a
                href={hall.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-success/35 bg-success-surface px-2 text-xs font-semibold text-success hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>{t('whatsappOwner')}</span>
              </a>
            )}
            {hall.mapsHref && (
              <a
                href={hall.mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                <MapPin className="h-4 w-4 text-accent-ink" aria-hidden="true" />
                <span>{t('directions')}</span>
              </a>
            )}
          </div>
        </section>

        {/* Live Monthly Availability Calendar */}
        <section className="space-y-2">
          <div className="px-0.5">
            <h2 className="text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
              {t('calendarTitle')}
            </h2>
            <p className="text-xs leading-[1.45] text-ink-secondary">
              {t('calendarHint')}
            </p>
          </div>
          <HallMonthCalendar
            locale={locale}
            monthKey={monthKey}
            calendar={calendar}
            selectedDate={selectedDate}
            onSelectDate={(ymd) => {
              setSelectedDate(ymd);
              setCreatedBooking(null);
              setFormError(null);
              setHoldSheetOpen(true);
            }}
            onChangeMonth={setMonthKey}
            loading={calLoading}
            labels={{
              prevMonth: t('prevMonth'),
              nextMonth: t('nextMonth'),
              morningShort: t('morningShort'),
              eveningShort: t('eveningShort'),
              statusAvailable: t('statusAvailable'),
              statusHold: t('statusHold'),
              statusBooked: t('statusBooked'),
            }}
          />
          <p className="rounded-xl border border-line bg-surface-subtle px-3 py-2 text-[11px] leading-[1.45] text-ink-secondary">
            {t('noEscrowNotice')}
          </p>
        </section>
      </main>

      {/* Request 24h Date Hold Sheet */}
      <ActionBottomSheet
        open={holdSheetOpen}
        onClose={() => {
          if (!submitting) setHoldSheetOpen(false);
        }}
        busy={submitting}
        title={user ? t('holdSheetTitle') : t('guestHoldTitle')}
        subtitle={
          user
            ? `${selectedDate || ''} · ${t('holdSheetSubtitle')}`
            : t('guestHoldDesc')
        }
        footer={
          !user ? (
            <Link
              href={createSignInHref(locale, `/${locale}/town-hub/halls/${hall.hallId}`)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              {t('signInCta')}
            </Link>
          ) : createdBooking ? (
            <button
              type="button"
              onClick={() => setHoldSheetOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              {t('close')}
            </button>
          ) : null
        }
      >
        {!user ? (
          <p className="text-xs leading-[1.5] text-ink-secondary">
            {t('noEscrowNotice')}
          </p>
        ) : createdBooking ? (
          <div className="space-y-3 rounded-2xl border border-success/35 bg-success-surface p-4">
            <div className="flex items-center gap-2 text-success">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm font-bold">{t('holdSuccessTitle')}</p>
            </div>
            <p className="text-xs leading-[1.5] text-ink tabular-nums">
              {t('holdSuccessDesc', { ref: createdBooking.bookingRef })}
            </p>
            <div className="flex flex-wrap gap-2">
              {hall.whatsappHref && (
                <a
                  href={hall.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-success px-4 text-xs font-semibold text-white"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>{t('whatsappOwner')}</span>
                </a>
              )}
              <Link
                href={`/${locale}/account`}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink"
              >
                {t('accountHeading')}
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitHold} className="space-y-3">
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-ink">
                {t('filterSlot')}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['morning', t('slotMorning')],
                    ['evening', t('slotEvening')],
                    ['full_day', t('slotFullDay')],
                  ] as const
                ).map(([s, lbl]) => {
                  const active = slot === s;
                  const conflict = selectedDate
                    ? hasSlotConflict(selectedDayEntry, s, renderNowMs)
                    : false;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setSlot(s);
                        setFormError(null);
                      }}
                      className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition ${
                        active
                          ? conflict
                            ? 'border-danger bg-danger-surface text-danger'
                            : 'border-brand bg-brand text-white'
                          : conflict
                            ? 'border-danger/30 bg-danger-surface/40 text-danger/80'
                            : 'border-line bg-surface-subtle text-ink'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              {selectedConflict && (
                <p className="mt-1.5 text-xs font-medium text-danger">
                  {t('slotUnavailable')}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block min-w-0">
                <span className="mb-1 block text-xs font-semibold text-ink">
                  {t('eventTypeLabel')}
                </span>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-2.5 text-xs text-ink"
                >
                  {HALL_EVENT_TYPES.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block min-w-0">
                <span className="mb-1 block text-xs font-semibold text-ink">
                  {t('guestCountLabel')}
                </span>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  required
                  value={guestCount}
                  onChange={(e) => setGuestCount(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block min-w-0">
                <span className="mb-1 block text-xs font-semibold text-ink">
                  {t('buyerNameLabel')}
                </span>
                <input
                  type="text"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
                />
              </label>
              <label className="block min-w-0">
                <span className="mb-1 block text-xs font-semibold text-ink">
                  {t('buyerPhoneLabel')}
                </span>
                <input
                  type="tel"
                  required
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink tabular-nums"
                />
              </label>
            </div>

            {formError && (
              <p className="rounded-xl bg-danger-surface px-3 py-2 text-xs font-semibold text-danger">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || selectedConflict}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50"
            >
              {submitting ? t('holdSubmitting') : t('submitHoldBtn')}
            </button>
          </form>
        )}
      </ActionBottomSheet>
    </div>
  );
}
