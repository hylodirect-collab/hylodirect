'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  getDaysInMonth,
  getMonthFirstWeekday,
  getTodayIstYmd,
  resolveEffectiveDaySlots,
  shiftMonthKey,
} from '@/lib/halls/calendar';
import type { HallCalendarDoc, SlotStatus } from '@/lib/halls/types';

interface HallMonthCalendarProps {
  locale: 'en' | 'kn';
  monthKey: string;
  calendar: HallCalendarDoc | null;
  selectedDate: string | null;
  onSelectDate: (ymd: string) => void;
  onChangeMonth: (nextMonthKey: string) => void;
  loading?: boolean;
  allowPastDates?: boolean;
  labels: {
    prevMonth: string;
    nextMonth: string;
    morningShort: string;
    eveningShort: string;
    statusAvailable: string;
    statusHold: string;
    statusBooked: string;
  };
}

function dotToneClass(status: SlotStatus): string {
  if (status === 'booked') return 'bg-danger';
  if (status === 'hold') return 'bg-warning';
  return 'bg-success';
}

function cellSurfaceClass(
  morning: SlotStatus,
  evening: SlotStatus,
  selected: boolean
): string {
  if (selected) {
    return 'border-brand bg-info-surface ring-1 ring-brand';
  }
  if (morning === 'booked' && evening === 'booked') {
    return 'border-danger/30 bg-danger-surface/60 hover:bg-danger-surface';
  }
  if (morning !== 'available' || evening !== 'available') {
    return 'border-warning/35 bg-warning-surface/55 hover:bg-warning-surface';
  }
  return 'border-line bg-surface hover:bg-success-surface/50';
}

export function HallMonthCalendar({
  locale,
  monthKey,
  calendar,
  selectedDate,
  onSelectDate,
  onChangeMonth,
  loading = false,
  allowPastDates = false,
  labels,
}: HallMonthCalendarProps) {
  const isKn = locale === 'kn';
  const todayYmd = getTodayIstYmd();
  const days = getDaysInMonth(monthKey);
  const firstWeekday = getMonthFirstWeekday(monthKey);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    queueMicrotask(() => setNowMs(Date.now()));
  }, [calendar, monthKey]);

  const monthHeading = new Date(`${monthKey}-01T00:00:00Z`).toLocaleDateString(
    isKn ? 'kn-IN' : 'en-IN',
    { month: 'long', year: 'numeric', timeZone: 'UTC' }
  );

  const weekdays = isKn
    ? ['ಭಾ', 'ಸೋ', 'ಮಂ', 'ಬು', 'ಗು', 'ಶು', 'ಶ']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  return (
    <div className="rounded-2xl border border-line bg-surface p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={labels.prevMonth}
          onClick={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface text-ink transition hover:bg-surface-subtle active:scale-[0.98]"
        >
          <ChevronLeft className="h-4.5 w-4.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <p className="text-sm font-bold text-ink tabular-nums [&:lang(kn)]:leading-[1.4]">
          {monthHeading}
        </p>
        <button
          type="button"
          aria-label={labels.nextMonth}
          onClick={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface text-ink transition hover:bg-surface-subtle active:scale-[0.98]"
        >
          <ChevronRight className="h-4.5 w-4.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Compact Legend */}
      <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-ink-secondary">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          <span>{labels.statusAvailable}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
          <span>{labels.statusHold}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
          <span>{labels.statusBooked}</span>
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-[11px] font-semibold text-muted">
        {weekdays.map((wd) => (
          <div key={wd} className="[&:lang(kn)]:leading-[1.4]">
            {wd}
          </div>
        ))}
      </div>

      <div
        className={`grid grid-cols-7 gap-1 transition-opacity duration-150 ${
          loading ? 'opacity-50' : 'opacity-100'
        }`}
      >
        {Array.from({ length: firstWeekday }).map((_, idx) => (
          <div key={`pad-${idx}`} aria-hidden="true" />
        ))}
        {days.map((ymd) => {
          const dayNum = Number(ymd.slice(8, 10));
          const isPast = !allowPastDates && ymd < todayYmd;
          const isSelected = selectedDate === ymd;
          const eff = resolveEffectiveDaySlots(calendar?.days?.[ymd], nowMs);
          return (
            <button
              key={ymd}
              type="button"
              disabled={isPast}
              onClick={() => onSelectDate(ymd)}
              aria-pressed={isSelected}
              aria-label={`${ymd} ${labels.morningShort}: ${eff.morning.status}, ${labels.eveningShort}: ${eff.evening.status}`}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border px-0.5 py-1 text-center transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35 ${cellSurfaceClass(
                eff.morning.status,
                eff.evening.status,
                isSelected
              )}`}
            >
              <span className="text-xs font-bold leading-none text-ink tabular-nums">
                {dayNum}
              </span>
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className={`h-1.5 w-1.5 rounded-full ${dotToneClass(eff.morning.status)}`} />
                <span className={`h-1.5 w-1.5 rounded-full ${dotToneClass(eff.evening.status)}`} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
