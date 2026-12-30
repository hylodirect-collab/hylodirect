'use client';

import { useState } from 'react';
import { Check, Clock, Copy, PauseCircle, PlayCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  formatRushRemainingLabel,
  resolveEffectiveRushMode,
  type RushPauseDuration,
  type StoreRushMode,
} from '@/lib/store/rush-mode';
import type { StoreProfile } from '@/types/catalog';

interface RushModeControlProps {
  store: StoreProfile;
  nowMs: number;
  onStoreUpdated?: (updatedStore: StoreProfile) => void;
}

export function RushModeControl({
  store,
  nowMs,
  onStoreUpdated,
}: RushModeControlProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('rushMode');
  const [busyMode, setBusyMode] = useState<string | null>(null);
  const [showPauseChips, setShowPauseChips] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const effective = resolveEffectiveRushMode(
    { rushMode: store.rushMode, rushResumeAt: store.rushResumeAt },
    nowMs
  );
  const activeMode: StoreRushMode = effective.mode;
  const remainingLabel = formatRushRemainingLabel(effective.remainingMinutes, locale);
  const storeName =
    (locale === 'kn' ? store.name?.kn : store.name?.en) ||
    store.name?.en ||
    store.name?.kn ||
    '';

  const applyRushMode = async (mode: StoreRushMode, duration?: RushPauseDuration) => {
    const busyKey = duration ? `${mode}_${duration}` : mode;
    if (busyMode) return;
    setBusyMode(busyKey);
    setErrorText(null);
    try {
      const res = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rushMode: mode,
          ...(duration ? { rushDuration: duration } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        store?: StoreProfile;
        error?: string;
      } | null;
      if (!res.ok || !json?.store) {
        throw new Error(json?.error || t('updateFailed'));
      }
      onStoreUpdated?.(json.store);
      setShowPauseChips(mode === 'paused');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('updateFailed'));
    } finally {
      setBusyMode(null);
    }
  };

  const handleCopyBusyMessage = async () => {
    const text =
      activeMode === 'busy_pickup_only'
        ? t('whatsappBusyPickupOnly', {
            storeName,
            remaining: remainingLabel || '30m',
          })
        : t('whatsappPaused', {
            storeName,
            remaining: remainingLabel || '30m',
          });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 2200);
    } catch {
      setErrorText(t('copyFailed'));
    }
  };

  const pauseChipsVisible = showPauseChips || activeMode === 'paused';

  return (
    <section
      aria-label={t('sectionLabel')}
      className="rounded-2xl border border-line bg-surface p-3 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Clock
            className="h-3.5 w-3.5 shrink-0 text-brand dark:text-info"
            aria-hidden="true"
          />
          <h3 className="truncate text-xs font-semibold leading-[1.4] text-ink">
            {t('title')}
          </h3>
        </div>

        {activeMode !== 'open' && remainingLabel && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums leading-[1.4] ${
              activeMode === 'busy_pickup_only'
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                : 'bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
            }`}
          >
            {t('autoResumesIn', { remaining: remainingLabel })}
          </span>
        )}
      </div>

      {/* 1-Tap 3-Way Segmented Control */}
      <div
        role="group"
        aria-label={t('sectionLabel')}
        className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface-subtle p-1"
      >
        <button
          type="button"
          disabled={Boolean(busyMode)}
          aria-pressed={activeMode === 'open'}
          onClick={() => void applyRushMode('open')}
          className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-1.5 py-1.5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 ${
            activeMode === 'open'
              ? 'bg-emerald-700 text-white shadow-xs dark:bg-emerald-600'
              : 'text-ink-secondary hover:bg-surface'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-xs font-semibold leading-[1.4]">
            <PlayCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('openLabel')}</span>
          </span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyMode)}
          aria-pressed={activeMode === 'busy_pickup_only'}
          onClick={() => void applyRushMode('busy_pickup_only')}
          className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-1.5 py-1.5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 ${
            activeMode === 'busy_pickup_only'
              ? 'bg-amber-500 text-slate-950 shadow-xs dark:bg-amber-400'
              : 'text-ink-secondary hover:bg-surface'
          }`}
        >
          <span className="text-xs font-semibold leading-[1.3] tabular-nums">
            {t('busyLabel')}
          </span>
          <span
            className={`text-[10px] font-medium leading-[1.2] ${
              activeMode === 'busy_pickup_only'
                ? 'text-slate-900'
                : 'text-muted'
            }`}
          >
            {t('pickupOnlySub')}
          </span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyMode)}
          aria-pressed={activeMode === 'paused'}
          onClick={() => {
            if (activeMode === 'paused') {
              setShowPauseChips((prev) => !prev);
            } else {
              setShowPauseChips(true);
              void applyRushMode('paused', '30m');
            }
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-1.5 py-1.5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 ${
            activeMode === 'paused'
              ? 'bg-rose-700 text-white shadow-xs dark:bg-rose-700'
              : 'text-ink-secondary hover:bg-surface'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-xs font-semibold leading-[1.4]">
            <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('pausedLabel')}</span>
          </span>
        </button>
      </div>

      {/* Pause Duration Chips */}
      {pauseChipsVisible && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[11px] font-medium leading-[1.4] text-muted">
            {t('durationLabel')}
          </span>
          {([
            ['30m', t('dur30m')],
            ['1h', t('dur1h')],
            ['today', t('durToday')],
          ] as const).map(([dur, label]) => (
            <button
              key={dur}
              type="button"
              disabled={Boolean(busyMode)}
              onClick={() => void applyRushMode('paused', dur)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold tabular-nums leading-[1.4] text-ink transition hover:border-brand hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 dark:hover:border-accent dark:hover:text-accent"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Optional Copy WhatsApp Busy Message (manual copy only, zero auto-spam) */}
      {activeMode !== 'open' && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
          <p className="min-w-0 flex-1 text-[11px] leading-[1.4] text-muted">
            {activeMode === 'busy_pickup_only' ? t('busyHint') : t('pausedHint')}
          </p>
          <button
            type="button"
            onClick={() => void handleCopyBusyMessage()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold leading-[1.4] text-brand transition hover:bg-info-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-info"
          >
            {copiedMsg ? (
              <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedMsg ? t('copiedBtn') : t('copyWhatsappBtn')}</span>
          </button>
        </div>
      )}

      {errorText && (
        <p
          role="alert"
          className="mt-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium leading-[1.4] text-rose-900 dark:border-rose-700/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {errorText}
        </p>
      )}
    </section>
  );
}
