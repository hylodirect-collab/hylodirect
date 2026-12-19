'use client';

import { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Copy, Save } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { GlowBadge, GlowSection } from '@/components/common/GlowSystem';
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
          sat: { ...mon },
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

  return (
    <GlowSection variant="subtle" className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#1E3A8A]" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-slate-950 sm:text-base">
              {isKn ? 'ವಾರದ ಅಂಗಡಿ ತೆರೆಯುವ / ಮುಚ್ಚುವ ಸಮಯ' : 'Weekly Open & Close Schedule'}
            </h3>
            <GlowBadge tone="brand">IST · Asia/Kolkata</GlowBadge>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {isKn
              ? 'ನಿಮ್ಮ ಅಂಗಡಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತೆರೆಯಲು ಮತ್ತು ಮುಚ್ಚಲು ಪ್ರತಿದಿನದ ಸಮಯ ಹೊಂದಿಸಿ.'
              : 'Automate your daily store availability in IST. You can still manually override anytime.'}
          </p>
        </div>

        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-slate-900">
          <input
            type="checkbox"
            checked={schedule.enabled}
            onChange={(e) => {
              setSavedNotice(null);
              setSchedule((prev) => ({ ...prev, enabled: e.target.checked }));
            }}
            className="h-4 w-4 rounded accent-[#1E3A8A]"
          />
          <span>{isKn ? 'ಸ್ವಯಂ ವೇಳಾಪಟ್ಟಿ ಸಕ್ರಿಯ' : 'Enable Auto-Schedule'}</span>
        </label>
      </div>

      {/* Live Preview Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
              livePreview.isOpen
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-rose-100 text-rose-800'
            }`}
          >
            {livePreview.isOpen
              ? isKn
                ? 'ಪ್ರಸ್ತುತ ತೆರೆದಿದೆ'
                : 'Preview: OPEN'
              : isKn
                ? 'ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ'
                : 'Preview: CLOSED'}
          </span>
          <span className="font-semibold text-slate-700">{livePreview.nextEventLabel}</span>
        </div>

        {schedule.enabled && (
          <button
            type="button"
            onClick={copyMondayToWeekdays}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-[#1E3A8A] hover:bg-blue-50"
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>{isKn ? 'ಸೋಮವಾರ → ಶನಿ ನಕಲಿಸಿ' : 'Copy Mon → Mon–Sat'}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}
      {savedNotice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Monday - Sunday Grid */}
      <div className={`space-y-2 ${!schedule.enabled ? 'opacity-65' : ''}`}>
        {STORE_DAY_KEYS.map((dayKey) => {
          const day = schedule.days[dayKey];
          const label = isKn ? STORE_DAY_LABELS[dayKey].fullKn : STORE_DAY_LABELS[dayKey].fullEn;
          return (
            <div
              key={dayKey}
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3"
            >
              <label className="flex min-w-[7.5rem] cursor-pointer items-center gap-2.5 text-xs font-extrabold text-slate-900">
                <input
                  type="checkbox"
                  checked={day.enabled}
                  disabled={!schedule.enabled}
                  onChange={(e) => updateDay(dayKey, { enabled: e.target.checked })}
                  className="h-4 w-4 rounded accent-[#1E3A8A]"
                />
                <span>{label}</span>
              </label>

              {day.enabled ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-600">
                    <span>{isKn ? 'ತೆರೆಯುವ' : 'Open'}</span>
                    <input
                      type="time"
                      aria-label={`${label} opening time`}
                      disabled={!schedule.enabled}
                      value={day.open}
                      onChange={(e) => updateDay(dayKey, { open: e.target.value })}
                      className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-900"
                    />
                  </label>
                  <span className="text-slate-400">–</span>
                  <label className="flex items-center gap-1.5 font-semibold text-slate-600">
                    <span>{isKn ? 'ಮುಚ್ಚುವ' : 'Close'}</span>
                    <input
                      type="time"
                      aria-label={`${label} closing time`}
                      disabled={!schedule.enabled}
                      value={day.close}
                      onChange={(e) => updateDay(dayKey, { close: e.target.value })}
                      className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-900"
                    />
                  </label>
                  <span className="hidden text-[11px] font-medium text-slate-500 sm:inline">
                    ({formatScheduleTime(day.open, locale)} – {formatScheduleTime(day.close, locale)})
                  </span>
                </div>
              ) : (
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                  {isKn ? 'ರಜೆ / ಮುಚ್ಚಿದೆ' : 'Closed all day'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveSchedule()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] shadow-2xs transition hover:bg-[#14295F] disabled:opacity-60"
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
    </GlowSection>
  );
}
