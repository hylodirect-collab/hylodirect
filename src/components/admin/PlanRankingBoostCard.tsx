'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Save, TrendingUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import type { PlanBoostConfig } from '@/lib/ranking/types';

interface PlanRankingBoostCardProps {
  canManageSettings: boolean;
}

export function PlanRankingBoostCard({ canManageSettings }: PlanRankingBoostCardProps) {
  const t = useTranslations('planBoostAdmin');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<PlanBoostConfig>({
    enabled: false,
    growthBoost: 0,
    powerBoost: 0,
  });
  const [savedSnapshot, setSavedSnapshot] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setErrorText(null);
    try {
      const res = await apiFetch('/api/v1/admin/ranking-config', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        planBoost?: PlanBoostConfig;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.planBoost) {
        throw new Error(data?.error || t('loadFailed'));
      }
      setConfig(data.planBoost);
      setSavedSnapshot(JSON.stringify(data.planBoost));
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadConfig();
    });
  }, [loadConfig]);

  const growthError =
    !Number.isFinite(config.growthBoost) || config.growthBoost < 0 || config.growthBoost > 10
      ? t('growthInvalid')
      : null;
  const powerError =
    !Number.isFinite(config.powerBoost) || config.powerBoost < 0 || config.powerBoost > 15
      ? t('powerInvalid')
      : null;
  const isDirty = savedSnapshot !== '' && JSON.stringify(config) !== savedSnapshot;

  const handleSave = async () => {
    if (saving || growthError || powerError) return;
    setSaving(true);
    setErrorText(null);
    setSavedNotice(null);
    try {
      const res = await apiFetch('/api/v1/admin/ranking-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        planBoost?: PlanBoostConfig;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.planBoost) {
        throw new Error(data?.error || t('saveFailed'));
      }
      setConfig(data.planBoost);
      setSavedSnapshot(JSON.stringify(data.planBoost));
      setSavedNotice(t('savedNotice'));
      window.setTimeout(() => setSavedNotice(null), 2600);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label={t('title')}
      className="space-y-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-surface text-brand dark:text-info">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold leading-[1.4] text-ink">
              {t('title')}
            </h3>
            <p className="mt-0.5 text-xs leading-[1.4] text-muted">
              {t('subtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!canManageSettings || loading || saving}
          aria-pressed={config.enabled}
          onClick={() => setConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold leading-[1.4] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 ${
            config.enabled
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-line bg-surface-subtle text-ink-secondary'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full ${
              config.enabled ? 'bg-success' : 'bg-slate-400'
            }`}
          />
          <span>{config.enabled ? t('enabledLabel') : t('disabledLabel')}</span>
        </button>
      </div>

      {errorText && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium leading-[1.4] text-rose-900 dark:border-rose-700/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <span className="flex min-w-0 flex-1 items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="break-words">{errorText}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadConfig()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-rose-300 bg-surface px-3 text-xs font-semibold text-rose-800 dark:border-rose-700 dark:text-rose-200"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('retryBtn')}</span>
          </button>
        </div>
      )}

      {savedNotice && (
        <p
          role="status"
          className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium leading-[1.4] text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
          <span>{savedNotice}</span>
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-16 animate-pulse rounded-xl bg-surface-subtle motion-reduce:animate-none" />
          <div className="h-16 animate-pulse rounded-xl bg-surface-subtle motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface-subtle p-3">
            <p className="text-xs font-semibold leading-[1.4] text-ink">
              {t('starterLabel')}
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-muted">0</p>
            <p className="mt-0.5 text-[11px] leading-[1.4] text-muted">{t('starterHint')}</p>
          </div>

          <label className="block rounded-xl border border-line bg-surface-subtle p-3">
            <span className="block text-xs font-semibold leading-[1.4] text-ink">
              {t('growthLabel')}
            </span>
            <input
              type="number"
              min={0}
              max={10}
              step={0.5}
              disabled={!canManageSettings || saving}
              value={config.growthBoost}
              onChange={(e) => {
                const v = Number(e.target.value);
                setConfig((prev) => ({ ...prev, growthBoost: Number.isFinite(v) ? v : 0 }));
              }}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold tabular-nums text-ink focus:border-brand focus:outline-none dark:focus:border-accent"
            />
            <span className="mt-1 block text-[11px] leading-[1.4] text-muted">
              {t('growthHint')}
            </span>
            {growthError && (
              <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                {growthError}
              </span>
            )}
          </label>

          <label className="block rounded-xl border border-line bg-surface-subtle p-3">
            <span className="block text-xs font-semibold leading-[1.4] text-ink">
              {t('powerLabel')}
            </span>
            <input
              type="number"
              min={0}
              max={15}
              step={0.5}
              disabled={!canManageSettings || saving}
              value={config.powerBoost}
              onChange={(e) => {
                const v = Number(e.target.value);
                setConfig((prev) => ({ ...prev, powerBoost: Number.isFinite(v) ? v : 0 }));
              }}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold tabular-nums text-ink focus:border-brand focus:outline-none dark:focus:border-accent"
            />
            <span className="mt-1 block text-[11px] leading-[1.4] text-muted">
              {t('powerHint')}
            </span>
            {powerError && (
              <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                {powerError}
              </span>
            )}
          </label>
        </div>
      )}

      {canManageSettings && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
          <p className="text-[11px] leading-[1.4] text-muted">{t('safetyNote')}</p>
          <button
            type="button"
            disabled={!isDirty || saving || Boolean(growthError) || Boolean(powerError)}
            onClick={() => void handleSave()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45"
          >
            <Save className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>{saving ? t('savingLabel') : t('saveBtn')}</span>
          </button>
        </div>
      )}
    </section>
  );
}
