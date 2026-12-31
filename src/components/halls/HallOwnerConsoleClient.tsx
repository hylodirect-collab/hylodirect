'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  Building2,
  Calendar,
  Check,
  ChevronLeft,
  Download,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Trash2,
  X,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { HallMonthCalendar } from '@/components/halls/HallMonthCalendar';
import { apiFetch } from '@/lib/api/client';
import { createSignInHref } from '@/lib/auth/return-to';
import {
  buildHallBookingWhatsAppReply,
  formatSlotLabel,
  getCurrentIstMonthKey,
  resolveEffectiveDaySlots,
} from '@/lib/halls/calendar';
import { generateHallOpenDatesPoster } from '@/lib/halls/posterCanvas';
import {
  HALL_MAX_PHOTOS,
  type FunctionHall,
  type HallBooking,
  type HallCalendarDoc,
  type HallSlot,
} from '@/lib/halls/types';
import { uploadTownHubPhoto } from '@/lib/town-hub/compress-image';
import { formatInrAmount } from '@/lib/town-hub/validation';

interface HallOwnerConsoleClientProps {
  locale: 'en' | 'kn';
}

type ConsoleTab = 'queue' | 'calendar' | 'profile';

export function HallOwnerConsoleClient({ locale }: HallOwnerConsoleClientProps) {
  const isKn = locale === 'kn';
  const t = useTranslations('functionHalls');
  const { user, ready: authReady } = useAuthSession();
  const { config } = usePublicConfig();
  const cities = Object.values(config.cities || {});
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<ConsoleTab>('queue');
  const [monthKey, setMonthKey] = useState<string>(() => getCurrentIstMonthKey());
  const [activeHall, setActiveHall] = useState<FunctionHall | null>(null);
  const [calendar, setCalendar] = useState<HallCalendarDoc | null>(null);
  const [renderNowMs, setRenderNowMs] = useState<number>(() => Date.now());
  const [bookings, setBookings] = useState<HallBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [calLoading, setCalLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);

  // Form fields
  const [townId, setTownId] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [capacity, setCapacity] = useState('400');
  const [startingTariffInr, setStartingTariffInr] = useState('25000');
  const [guestRoomsCount, setGuestRoomsCount] = useState('4');
  const [isAc, setIsAc] = useState(true);
  const [vegOnly, setVegOnly] = useState(true);
  const [hasParking, setHasParking] = useState(true);
  const [hasDiningHall, setHasDiningHall] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Walk-in blocker sheet
  const [blockDate, setBlockDate] = useState<string | null>(null);
  const [blockSlot, setBlockSlot] = useState<HallSlot>('full_day');
  const [blockNote, setBlockNote] = useState('');
  const [blockingBusy, setBlockingBusy] = useState(false);

  // Direct advance/balance ledger editor sheet
  const [noteBooking, setNoteBooking] = useState<HallBooking | null>(null);
  const [advInput, setAdvInput] = useState('');
  const [balInput, setBalInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Power-plan Canvas poster state
  const [posterBusy, setPosterBusy] = useState(false);

  const hydrateForm = useCallback((hall: FunctionHall) => {
    setTownId(hall.townId);
    setNameEn(hall.nameEn);
    setNameKn(hall.nameKn || '');
    setAddress(hall.address);
    setPhone(hall.phone);
    setWhatsappPhone(hall.whatsappPhone || hall.phone);
    setCapacity(String(hall.capacity));
    setStartingTariffInr(String(hall.startingTariffInr));
    setGuestRoomsCount(String(hall.guestRoomsCount || 0));
    setIsAc(Boolean(hall.isAc));
    setVegOnly(Boolean(hall.vegOnly));
    setHasParking(Boolean(hall.hasParking));
    setHasDiningHall(Boolean(hall.hasDiningHall));
    setPhotos(Array.isArray(hall.photos) ? hall.photos : []);
  }, []);

  const loadData = useCallback(
    async (targetMonth: string, silentCalendarOnly = false) => {
      if (!user) {
        setLoading(false);
        return;
      }
      if (silentCalendarOnly) setCalLoading(true);
      else setLoading(true);
      try {
        const res = await apiFetch(
          `/api/v1/vendor/halls?month=${encodeURIComponent(targetMonth)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          activeHall?: FunctionHall | null;
          calendar?: HallCalendarDoc | null;
          bookings?: HallBooking[];
        };
        if (json.activeHall) {
          setActiveHall(json.activeHall);
          if (!silentCalendarOnly) hydrateForm(json.activeHall);
        } else {
          setActiveHall(null);
          if (!silentCalendarOnly) setTab('profile');
        }
        setCalendar(json.calendar ?? null);
        setRenderNowMs(Date.now());
        setBookings(Array.isArray(json.bookings) ? json.bookings : []);
      } finally {
        setLoading(false);
        setCalLoading(false);
      }
    },
    [user, hydrateForm]
  );

  useEffect(() => {
    if (!townId && cities.length > 0 && !activeHall) {
      queueMicrotask(() => setTownId(cities[0].id));
    }
  }, [cities, townId, activeHall]);

  const firstLoadRef = useRef(false);
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const silent = firstLoadRef.current;
      firstLoadRef.current = true;
      void loadData(monthKey, silent);
    });
    return () => {
      active = false;
    };
  }, [authReady, user, monthKey, loadData]);

  const handlePhotoUpload = async (file: File | null) => {
    if (!file || photos.length >= HALL_MAX_PHOTOS) return;
    setUploading(true);
    setMsg(null);
    try {
      const uploaded = await uploadTownHubPhoto(
        file,
        'hylodirect/town-hub/halls',
        nameEn || 'Function hall'
      );
      setPhotos((prev) => [...prev, uploaded.src].slice(0, HALL_MAX_PHOTOS));
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSaveHall = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const townObj = config.cities?.[townId];
      const payload = {
        ...(activeHall ? { action: 'update_hall', hallId: activeHall.hallId } : {}),
        townId,
        townName: townObj?.name?.en || townId,
        nameEn: nameEn.trim(),
        nameKn: nameKn.trim(),
        address: address.trim(),
        phone: phone.trim(),
        whatsappPhone: whatsappPhone.trim() || phone.trim(),
        capacity: Number(capacity),
        startingTariffInr: Number(startingTariffInr),
        guestRoomsCount: Number(guestRoomsCount || 0),
        isAc,
        vegOnly,
        hasParking,
        hasDiningHall,
        photos,
      };
      const res = await apiFetch('/api/v1/vendor/halls', {
        method: activeHall ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string; hall?: FunctionHall };
      if (!res.ok) {
        setMsg(json.error || t('loadError'));
        return;
      }
      if (json.hall) {
        setActiveHall(json.hall);
        hydrateForm(json.hall);
        setMsg(t('ownerSaved'));
        setTab('calendar');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSlot = async (targetStatus: 'booked' | 'available') => {
    if (!activeHall || !blockDate) return;
    setBlockingBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/halls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_slot',
          hallId: activeHall.hallId,
          date: blockDate,
          slot: blockSlot,
          status: targetStatus,
          note: blockNote.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string; calendar?: HallCalendarDoc };
      if (!res.ok) {
        setMsg(json.error || t('loadError'));
        return;
      }
      if (json.calendar) {
        setCalendar(json.calendar);
        setRenderNowMs(Date.now());
      }
      setBlockDate(null);
      setBlockNote('');
    } finally {
      setBlockingBusy(false);
    }
  };

  const handleBookingAction = async (bookingId: string, action: 'confirm' | 'decline') => {
    if (!activeHall) return;
    setBusyBookingId(bookingId);
    setMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/halls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, hallId: activeHall.hallId, bookingId }),
      });
      const json = (await res.json()) as { error?: string; booking?: HallBooking };
      if (!res.ok) {
        setMsg(res.status === 409 ? t('slotUnavailable') : json.error || t('loadError'));
        return;
      }
      await loadData(monthKey, true);
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleSavePaymentNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHall || !noteBooking) return;
    setSavingNote(true);
    try {
      const res = await apiFetch('/api/v1/vendor/halls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_payment_note',
          hallId: activeHall.hallId,
          bookingId: noteBooking.bookingId,
          advancePaidInr: Number(advInput || 0),
          balanceDueInr: Number(balInput || 0),
          paymentNote: noteInput.trim(),
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { booking?: HallBooking };
        if (json.booking) {
          setBookings((prev) =>
            prev.map((b) => (b.bookingId === json.booking!.bookingId ? json.booking! : b))
          );
        }
        setNoteBooking(null);
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (!activeHall || activeHall.planId !== 'power' || posterBusy) return;
    setPosterBusy(true);
    setMsg(null);
    try {
      const blob = await generateHallOpenDatesPoster({
        hallName: isKn && activeHall.nameKn ? activeHall.nameKn : activeHall.nameEn,
        townName: activeHall.townName || activeHall.townId,
        monthKey,
        startingTariffInr: activeHall.startingTariffInr,
        capacity: activeHall.capacity,
        phone: activeHall.whatsappPhone || activeHall.phone,
        calendar,
        locale,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `open-dates-${activeHall.hallId.slice(0, 8)}-${monthKey}.png`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg(t('posterReady'));
    } catch {
      setMsg(t('loadError'));
    } finally {
      setPosterBusy(false);
    }
  };

  if (!authReady || (user && loading)) {
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-canvas">
        <Loader2 className="h-6 w-6 animate-spin text-brand dark:text-info" aria-hidden="true" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[100svh] bg-canvas px-4 py-12 text-ink">
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-line bg-surface p-6 text-center">
          <Building2 className="mx-auto h-10 w-10 text-brand dark:text-info" aria-hidden="true" />
          <h1 className="text-lg font-bold [&:lang(kn)]:leading-[1.4]">{t('ownerTitle')}</h1>
          <p className="text-xs leading-[1.5] text-ink-secondary">{t('ownerSubtitle')}</p>
          <Link
            href={createSignInHref(locale, `/${locale}/vendor/halls`)}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            {t('signInCta')}
          </Link>
        </div>
      </div>
    );
  }

  const blockDaySlots = blockDate
    ? resolveEffectiveDaySlots(calendar?.days?.[blockDate], renderNowMs)
    : null;
  const canDownloadPoster = activeHall?.planId === 'power';

  return (
    <div className="min-h-[100svh] bg-canvas pb-[calc(4rem+env(safe-area-inset-bottom))] text-ink">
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
            {t('ownerTitle')}
          </p>
          <span className="w-12 shrink-0" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6">
        {activeHall?.status === 'pending' && (
          <p className="rounded-xl border border-warning/40 bg-warning-surface px-3.5 py-2.5 text-xs font-semibold text-warning">
            {t('ownerPendingBanner')}
          </p>
        )}

        {msg && (
          <p
            role="status"
            className="rounded-xl border border-brand/25 bg-info-surface px-3.5 py-2.5 text-xs font-semibold text-brand dark:text-info"
          >
            {msg}
          </p>
        )}

        {activeHall && (
          <div className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface p-1">
            {(
              [
                ['queue', t('ownerTabQueue')],
                ['calendar', t('ownerTabCalendar')],
                ['profile', t('ownerTabProfile')],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`min-h-[44px] rounded-xl px-2 text-xs font-semibold transition ${
                  tab === key ? 'bg-brand text-white' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* TAB 1: Incoming Hold Queue & Payment Ledger */}
        {activeHall && tab === 'queue' && (
          <section className="space-y-3">
            {bookings.length === 0 ? (
              <div className="rounded-2xl border border-line bg-surface p-6 text-center text-xs font-medium text-ink-secondary">
                {t('queueEmpty')}
              </div>
            ) : (
              bookings.map((b) => {
                const isBusy = busyBookingId === b.bookingId;
                const waConfirmHref = buildHallBookingWhatsAppReply({
                  buyerPhone: b.buyerPhone,
                  buyerName: b.buyerName,
                  hallName: isKn && activeHall.nameKn ? activeHall.nameKn : activeHall.nameEn,
                  bookingRef: b.bookingRef,
                  date: b.date,
                  slot: b.slot,
                  status: b.status === 'declined' ? 'declined' : 'confirmed',
                  advancePaidInr: b.advancePaidInr,
                  balanceDueInr: b.balanceDueInr,
                  locale,
                });
                const statusBadgeCls =
                  b.status === 'confirmed'
                    ? 'bg-success-surface text-success'
                    : b.status === 'hold'
                      ? 'bg-warning-surface text-warning'
                      : 'bg-surface-subtle text-muted';
                return (
                  <article
                    key={b.bookingId}
                    className="space-y-2.5 rounded-2xl border border-line bg-surface p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-ink">{b.buyerName}</p>
                        <p className="text-xs text-ink-secondary tabular-nums">
                          {b.bookingRef} · {b.date} · {formatSlotLabel(b.slot, locale)}
                        </p>
                        <p className="text-[11px] text-muted tabular-nums">
                          {b.eventType} · {t('guestsShort', { count: b.guestCount })} · {b.buyerPhone}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusBadgeCls}`}
                      >
                        {b.status === 'confirmed'
                          ? t('statusConfirmed')
                          : b.status === 'hold'
                            ? t('statusHold')
                            : b.status === 'declined'
                              ? t('statusDeclined')
                              : t('statusExpired')}
                      </span>
                    </div>

                    {(Number(b.advancePaidInr || 0) > 0 ||
                      Number(b.balanceDueInr || 0) > 0 ||
                      b.paymentNote) && (
                      <div className="rounded-xl bg-surface-subtle px-3 py-2 text-xs text-ink tabular-nums">
                        {Number(b.advancePaidInr || 0) > 0 && (
                          <span className="mr-3 font-semibold text-success">
                            Adv: {formatInrAmount(b.advancePaidInr || 0)}
                          </span>
                        )}
                        {Number(b.balanceDueInr || 0) > 0 && (
                          <span className="font-semibold text-accent-ink">
                            Bal: {formatInrAmount(b.balanceDueInr || 0)}
                          </span>
                        )}
                        {b.paymentNote && (
                          <p className="mt-0.5 text-[11px] text-ink-secondary">{b.paymentNote}</p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {b.status === 'hold' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleBookingAction(b.bookingId, 'confirm')}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-success px-3 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>{t('confirmBtn')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleBookingAction(b.bookingId, 'decline')}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-danger/40 bg-danger-surface px-3 text-xs font-semibold text-danger disabled:opacity-50"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                            <span>{t('declineBtn')}</span>
                          </button>
                        </>
                      )}
                      {waConfirmHref && (
                        <a
                          href={waConfirmHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-success/35 bg-surface px-3 text-xs font-semibold text-success hover:bg-success-surface"
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" />
                          <span>{t('replyWhatsapp')}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setNoteBooking(b);
                          setAdvInput(String(b.advancePaidInr || 0));
                          setBalInput(String(b.balanceDueInr || 0));
                          setNoteInput(b.paymentNote || '');
                        }}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-subtle"
                      >
                        {t('paymentLedgerTitle')}
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* TAB 2: 2-Tap Walk-in Blocker Calendar + Power Poster */}
        {activeHall && tab === 'calendar' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs leading-[1.45] text-ink-secondary">{t('walkInHint')}</p>
              <button
                type="button"
                disabled={!canDownloadPoster || posterBusy}
                onClick={() => void handleDownloadPoster()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-60"
              >
                {canDownloadPoster ? (
                  <Download className="h-4 w-4 text-brand dark:text-info" aria-hidden="true" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                )}
                <span>
                  {posterBusy
                    ? t('posterGenerating')
                    : canDownloadPoster
                      ? t('posterBtn')
                      : `${t('posterBtn')} (${t('posterLocked')})`}
                </span>
              </button>
            </div>
            <HallMonthCalendar
              locale={locale}
              monthKey={monthKey}
              calendar={calendar}
              selectedDate={blockDate}
              onSelectDate={(ymd) => {
                setBlockDate(ymd);
                setBlockNote('');
              }}
              onChangeMonth={setMonthKey}
              loading={calLoading}
              allowPastDates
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
          </section>
        )}

        {/* TAB 3: Create / Edit Hall Details */}
        {tab === 'profile' && (
          <form
            onSubmit={handleSaveHall}
            className="space-y-3.5 rounded-2xl border border-line bg-surface p-4"
          >
            <h2 className="text-base font-bold text-ink [&:lang(kn)]:leading-[1.4]">
              {activeHall ? t('ownerTabProfile') : t('ownerCreateTitle')}
            </h2>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink">{t('fieldTown')}</span>
              <select
                required
                value={townId}
                onChange={(e) => setTownId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm text-ink"
              >
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name?.en || c.id}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink">{t('fieldNameEn')}</span>
                <input
                  type="text"
                  required
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink">{t('fieldNameKn')}</span>
                <input
                  type="text"
                  value={nameKn}
                  onChange={(e) => setNameKn(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                />
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink">{t('fieldAddress')}</span>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink">{t('fieldPhone')}</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink tabular-nums"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink">{t('fieldWhatsapp')}</span>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block min-w-0">
                <span className="mb-1 block truncate text-xs font-semibold text-ink">
                  {t('fieldCapacity')}
                </span>
                <input
                  type="number"
                  min={20}
                  max={10000}
                  required
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-2.5 text-sm text-ink tabular-nums"
                />
              </label>
              <label className="block min-w-0">
                <span className="mb-1 block truncate text-xs font-semibold text-ink">
                  {t('fieldTariff')}
                </span>
                <input
                  type="number"
                  min={500}
                  max={5000000}
                  required
                  value={startingTariffInr}
                  onChange={(e) => setStartingTariffInr(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-2.5 text-sm text-ink tabular-nums"
                />
              </label>
              <label className="block min-w-0">
                <span className="mb-1 block truncate text-xs font-semibold text-ink">
                  {t('fieldRooms')}
                </span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={guestRoomsCount}
                  onChange={(e) => setGuestRoomsCount(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-2.5 text-sm text-ink tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-ink sm:grid-cols-4">
              {(
                [
                  [isAc, setIsAc, t('amenityAc')],
                  [vegOnly, setVegOnly, t('amenityVegOnly')],
                  [hasParking, setHasParking, t('amenityParking')],
                  [hasDiningHall, setHasDiningHall, t('amenityDining')],
                ] as const
              ).map(([checked, setter, label]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => setter(!checked)}
                  className={`min-h-[44px] rounded-xl border px-2 text-center transition ${
                    checked
                      ? 'border-brand bg-info-surface text-brand dark:text-info'
                      : 'border-line bg-surface-subtle text-ink-secondary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">{t('fieldPhotos')}</span>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePhotoUpload(e.target.files?.[0] ?? null)}
                />
                {photos.length < HALL_MAX_PHOTOS && (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold text-ink hover:bg-surface"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>{uploading ? t('uploadingPhoto') : t('uploadPhotoBtn')}</span>
                  </button>
                )}
              </div>
              {photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {photos.map((url, idx) => (
                    <div
                      key={url}
                      className="relative h-20 overflow-hidden rounded-xl border border-line"
                    >
                      <Image
                        src={url}
                        alt={`Hall photo ${idx + 1}`}
                        fill
                        unoptimized
                        sizes="120px"
                        className="object-cover"
                      />
                      <button
                        type="button"
                        aria-label="Remove photo"
                        onClick={() => setPhotos((prev) => prev.filter((p) => p !== url))}
                        className="absolute top-1 right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50"
            >
              {saving ? t('ownerSaving') : t('ownerSaveBtn')}
            </button>
          </form>
        )}
      </main>

      {/* 2-Tap Walk-In Block Sheet */}
      <ActionBottomSheet
        open={Boolean(blockDate)}
        onClose={() => {
          if (!blockingBusy) setBlockDate(null);
        }}
        busy={blockingBusy}
        title={blockDate || ''}
        subtitle={t('walkInHint')}
      >
        <div className="space-y-3">
          {blockDaySlots && (
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-ink">
                {t('slotMorning')}: {blockDaySlots.morning.status}
              </span>
              <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-ink">
                {t('slotEvening')}: {blockDaySlots.evening.status}
              </span>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['morning', t('slotMorning')],
                ['evening', t('slotEvening')],
                ['full_day', t('slotFullDay')],
              ] as const
            ).map(([s, label]) => (
              <button
                key={s}
                type="button"
                onClick={() => setBlockSlot(s)}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                  blockSlot === s
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface-subtle text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={blockNote}
            onChange={(e) => setBlockNote(e.target.value)}
            placeholder={t('walkInNotePlaceholder')}
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={blockingBusy}
              onClick={() => void handleToggleSlot('booked')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-danger px-3 text-xs font-semibold text-white"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              <span>{t('markBookedBtn')}</span>
            </button>
            <button
              type="button"
              disabled={blockingBusy}
              onClick={() => void handleToggleSlot('available')}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-success/40 bg-success-surface px-3 text-xs font-semibold text-success"
            >
              {t('markOpenBtn')}
            </button>
          </div>
        </div>
      </ActionBottomSheet>

      {/* Direct Advance / Balance Ledger Note Sheet */}
      <ActionBottomSheet
        open={Boolean(noteBooking)}
        onClose={() => {
          if (!savingNote) setNoteBooking(null);
        }}
        busy={savingNote}
        title={t('paymentLedgerTitle')}
        subtitle={noteBooking ? `${noteBooking.bookingRef} · ${noteBooking.buyerName}` : ''}
      >
        <form onSubmit={handleSavePaymentNote} className="space-y-3">
          <p className="rounded-xl bg-surface-subtle px-3 py-2 text-[11px] text-ink-secondary">
            {t('noEscrowNotice')}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink">
                {t('advancePaidLabel')}
              </span>
              <input
                type="number"
                min={0}
                value={advInput}
                onChange={(e) => setAdvInput(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink">
                {t('balanceDueLabel')}
              </span>
              <input
                type="number"
                min={0}
                value={balInput}
                onChange={(e) => setBalInput(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink tabular-nums"
              />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink">
              {t('paymentNoteLabel')}
            </span>
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={savingNote}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            {t('saveNoteBtn')}
          </button>
        </form>
      </ActionBottomSheet>
    </div>
  );
}
