'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, ChevronRight, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { formatSlotLabel } from '@/lib/halls/calendar';
import type { HallBooking } from '@/lib/halls/types';
import { buildGoogleMapsUrl } from '@/lib/maps';

export function MyHallBookingsStrip({ authenticated }: { authenticated: boolean }) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('functionHalls');
  const [bookings, setBookings] = useState<HallBooking[]>([]);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    void apiFetch('/api/v1/town-hub/halls/my-bookings', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const json = (await res.json()) as { bookings?: HallBooking[] };
        if (active && Array.isArray(json.bookings)) {
          setBookings(
            json.bookings.filter(
              (b) => b.status === 'confirmed' || b.status === 'hold'
            )
          );
        }
      })
      .catch(() => {
        // fail soft
      });
    return () => {
      active = false;
    };
  }, [authenticated]);

  if (!authenticated || bookings.length === 0) return null;

  return (
    <section className="space-y-2">
      <h2 className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
        {t('accountHeading')}
      </h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {bookings.map((b) => {
          const mapsHref = buildGoogleMapsUrl({
            name: b.hallName,
            address: b.hallAddress,
            townName: b.townId,
          });
          const badgeCls =
            b.status === 'confirmed'
              ? 'bg-success-surface text-success'
              : 'bg-warning-surface text-warning';
          return (
            <div
              key={b.bookingId}
              className="flex min-h-[60px] items-center justify-between gap-2.5 px-3.5 py-2.5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-surface text-brand dark:text-info">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <Link
                href={`/${locale}/town-hub/halls/${encodeURIComponent(b.hallId)}`}
                className="min-w-0 flex-1"
              >
                <p className="truncate text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                  {b.hallName}
                </p>
                <p className="truncate text-xs text-muted tabular-nums">
                  {b.bookingRef} · {b.date} · {formatSlotLabel(b.slot, locale)}
                </p>
              </Link>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}
              >
                {b.status === 'confirmed' ? t('statusConfirmed') : t('statusHold')}
              </span>
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('directions')}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-subtle text-ink-secondary hover:text-ink"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
              </a>
              <Link
                href={`/${locale}/town-hub/halls/${encodeURIComponent(b.hallId)}`}
                aria-label={t('viewCalendar')}
                className="text-muted hover:text-ink"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          );
        })}
      </div>
    </section>
  );
}
