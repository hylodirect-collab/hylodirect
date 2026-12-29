'use client';

import { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Copy, Save } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { StatusPill } from '@/components/common/BrandUI';
import { HyloButtonLoader } from '@/components/common/HyloLoaders';
import {
  evaluateStoreAvailability,
  formatScheduleTime,
  normalizeWeeklySchedule,
  STORE_DAY_KEYS,
  STORE_DAY_LABELS,
  validateWeeklySchedule,
} from '@/lib/store/schedule';
import type { StoreDayKey, StoreProfile, StoreWeeklySchedule } from '@/types/catalog';

interface StoreScheduleEditorProps {
  store: StoreProfile;
  locale: 'en' | 'kn';
  onSaved: () => Promise<void>;
}

export function StoreScheduleEditor({ store, locale, onSaved }: StoreScheduleEditorProps) {
  const isKn = locale === 'kn';
  const [schedule, setSchedule] = useState<StoreWeeklySchedule>(() =>
    normalizeWeeklySchedule(store.schedule)
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const livePreview = useMemo(
    () =>
      evaluateStoreAvailability(
        {
          ...store,
          schedule,
        },
        locale
      ),
    [store, schedule, locale]
  );

  const updateDay = (key: StoreDayKey, patch: Partial<{ enabled: boolean; open: string; close: string }>) => {
    setSavedNotice(null);
    setErrorMsg(null);
    setSchedule((prev) => ({
      ...prev,
      days: {
        ...prev.days,
        [key]: { ...prev.days[key], ...patch },
      },
    }));
  };

  const copyMondayToWeekdays = () => {
    setSavedNotice(null);
    setErrorMsg(null);
    setSchedule((prev) => {
      const mon = prev.days.mon;
      return {
        ...prev,
        days: {
          ...prev.days,
          tue: { ...mon },
          wed: { ...mon },
          thu: { ...mon },
          fri: { ...mon },
        },
      };
    });
  };

  const copyMondayToAllDays = () => {
    setSavedNotice(null);
    setErrorMsg(null);
    setSchedule((prev) => {
      const mon = prev.days.mon;
      return {
        ...prev,
        days: {
          mon: { ...mon },
          tue: { ...mon },
          wed: { ...mon },
          thu: { ...mon },
          fri: { ...mon },
          sat: { ...mon },
          sun: { ...mon },
        },
      };
    });
  };

  const handleSaveSchedule = async () => {
    setErrorMsg(null);
    setSavedNotice(null);
    const check = validateWeeklySchedule(schedule);
    if (!check.valid || !check.schedule) {
      setErrorMsg(check.error || 'Fix invalid schedule times before saving.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schedule: check.schedule }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save weekly schedule.');
      setSavedNotice(
        isKn
          ? 'ವಾರದ ಅಂಗಡಿ ಸಮಯ ಉಳಿಸಲ್ಪಟ್ಟಿದೆ!'
          : 'Weekly store schedule saved and applied live.'
      );
      await onSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save schedule.');
    } finally {
      setSaving(false);
    }
  };

  const uniqueDayKeys = useMemo(() => Array.from(new Set(STORE_DAY_KEYS)), []);

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-3.5 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 sm:text-base">
              {isKn ? 'ವಾರದ ಅಂಗಡಿ ಸಮಯ' : 'Weekly Open & Close Schedule'}
            </h3>
            <StatusPill tone="brand">IST · Asia/Kolkata</StatusPill>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            {isKn
              ? 'ಪ್ರತಿದಿನದ ತೆರೆಯುವ ಮತ್ತು ಮುಚ್ಚುವ ಸಮಯವನ್ನು ಹೊಂದಿಸಿ.'
              : 'Configure opening and closing hours for Monday–Sunday (IST).'}
          </p>
        </div>

        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 text-xs font-extrabold text-slate-900 dark:text-slate-100">
          <input
            type="checkbox"
            checked={schedule.enabled}
            onChange={(e) => {
              setSavedNotice(null);
              setSchedule((prev) => ({ ...prev, enabled: e.target.checked }));
            }}
            className="h-4 w-4 rounded accent-[#1E3A8A]"
          />
          <span>{isKn ? 'ಸ್ವಯಂ ವೇಳಾಪಟ್ಟಿ' : 'Enable Auto-Schedule'}</span>
        </label>
      </div>

      {/* Live Preview + Quick Apply Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
              livePreview.isOpen
                ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300'
            }`}
          >
            {livePreview.isOpen
              ? isKn
                ? 'ತೆರೆದಿದೆ'
                : 'OPEN'
              : isKn
                ? 'ಮುಚ್ಚಿದೆ'
                : 'CLOSED'}
          </span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">{livePreview.nextEventLabel}</span>
        </div>

        {schedule.enabled && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={copyMondayToWeekdays}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>{isKn ? 'ವಾರದ ದಿನಗಳು' : 'Apply weekdays'}</span>
            </button>
            <button
              type="button"
              onClick={copyMondayToAllDays}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>{isKn ? 'ಎಲ್ಲಾ 7 ದಿನಗಳು' : 'Copy to all days'}</span>
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
          {errorMsg}
        </div>
      )}
      {savedNotice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Canonical Monday - Sunday Responsive Row Layout (7 unique days) */}
      <div className={`space-y-2 ${!schedule.enabled ? 'opacity-65' : ''}`}>
        {uniqueDayKeys.map((dayKey) => {
          const day = schedule.days[dayKey];
          const label = isKn ? STORE_DAY_LABELS[dayKey].fullKn : STORE_DAY_LABELS[dayKey].fullEn;
          const shortLabel = isKn ? STORE_DAY_LABELS[dayKey].shortKn : STORE_DAY_LABELS[dayKey].shortEn;
          return (
            <div
              key={dayKey}
              className="flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
            >
              <div className="flex items-center justify-between gap-2 sm:min-w-[8.25rem]">
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 sm:min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={day.enabled}
                    disabled={!schedule.enabled}
                    onChange={(e) => updateDay(dayKey, { enabled: e.target.checked })}
                    className="h-4 w-4 shrink-0 rounded accent-[#1E3A8A]"
                  />
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline">{label}</span>
                </label>
                {day.enabled ? (
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                    {formatScheduleTime(day.open, locale)} – {formatScheduleTime(day.close, locale)}
                  </span>
                ) : (
                  <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 sm:hidden">
                    {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                  </span>
                )}
              </div>

              {day.enabled ? (
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 text-xs sm:flex sm:flex-1 sm:items-center sm:justify-end sm:gap-2">
                  <input
                    type="time"
                    aria-label={`${label} opening time`}
                    disabled={!schedule.enabled}
                    value={day.open}
                    onChange={(e) => updateDay(dayKey, { open: e.target.value })}
                    className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2 text-sm font-bold text-slate-900 dark:text-slate-100 sm:w-auto sm:min-w-[110px]"
                  />
                  <span className="shrink-0 text-center font-bold text-slate-400">–</span>
                  <input
                    type="time"
                    aria-label={`${label} closing time`}
                    disabled={!schedule.enabled}
                    value={day.close}
                    onChange={(e) => updateDay(dayKey, { close: e.target.value })}
                    className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2 text-sm font-bold text-slate-900 dark:text-slate-100 sm:w-auto sm:min-w-[110px]"
                  />
                  <span className="hidden shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400 md:inline">
                    ({formatScheduleTime(day.open, locale)} – {formatScheduleTime(day.close, locale)})
                  </span>
                </div>
              ) : (
                <span className="hidden rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 sm:inline-block">
                  {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Explicit Sticky Save Footer (solid white, pinned flush above bottom dock) */}
      <div className="sticky bottom-[calc(3.4375rem+env(safe-area-inset-bottom))] z-30 -mx-3.5 -mb-3.5 flex justify-end rounded-b-2xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-3 shadow-[0_-6px_18px_-12px_rgba(15,23,42,0.22)] sm:-mx-5 sm:-mb-5 sm:px-5 lg:static lg:mx-0 lg:mb-0 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveSchedule()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] shadow-2xs transition hover:bg-[#14295F] disabled:opacity-60 sm:w-auto"
        >
          {saving ? (
            <HyloButtonLoader label={isKn ? 'ಉಳಿಸುತ್ತಿದೆ...' : 'Saving schedule...'} />
          ) : (
            <>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isKn ? 'ವೇಳಾಪಟ್ಟಿ ಉಳಿಸಿ' : 'Save Schedule'}</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
