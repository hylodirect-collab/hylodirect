'use client';

import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  DEFAULT_FEATURE_RULES,
  FEATURE_KEYS,
  SELLER_PLANS,
  type FeatureKey,
  type PlanFeaturesMap,
  type SellerPlan,
} from '@/lib/plans/entitlements';

interface PlanFeaturesMatrixCardProps {
  canManageSettings: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  saveTriggerRef?: MutableRefObject<(() => Promise<boolean>) | null>;
  discardTriggerRef?: MutableRefObject<(() => void) | null>;
  onLoadedCount?: (total: number, enabled: number) => void;
}

export function PlanFeaturesMatrixCard({
  canManageSettings,
  onDirtyChange,
  saveTriggerRef,
  discardTriggerRef,
  onLoadedCount,
}: PlanFeaturesMatrixCardProps) {
  const isKn = useLocale() === 'kn';
  const t = useTranslations('planFeatures');
  const [features, setFeatures] = useState<PlanFeaturesMap>(DEFAULT_FEATURE_RULES);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/plan-features', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as
        | { features?: PlanFeaturesMap; error?: string }
        | null;
      if (!res.ok || !data?.features) {
        throw new Error(data?.error || 'Could not load plan feature matrix.');
      }
      setFeatures(data.features);
      setSavedSnapshot(JSON.stringify(data.features));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load plan feature matrix.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadConfig();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadConfig]);

  const isDirty = useMemo(
    () => Boolean(savedSnapshot && JSON.stringify(features) !== savedSnapshot),
    [features, savedSnapshot]
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    const enabled = FEATURE_KEYS.filter((k) => (features[k] || DEFAULT_FEATURE_RULES[k]).enabled).length;
    onLoadedCount?.(FEATURE_KEYS.length, enabled);
  }, [features, onLoadedCount]);

  const updateRule = (
    key: FeatureKey,
    patch: Partial<{ enabled: boolean; minPlan: SellerPlan }>
  ) => {
    setNotice(null);
    setFeatures((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  };

  const updateQuota = (key: FeatureKey, plan: SellerPlan, rawValue: string) => {
    setNotice(null);
    setFeatures((prev) => {
      const currentRule = prev[key];
      const nextQuotas: Partial<Record<SellerPlan, number>> = {
        ...(currentRule.quotas || {}),
      };
      if (rawValue.trim() === '') {
        delete nextQuotas[plan];
      } else {
        const parsed = Number.parseInt(rawValue, 10);
        if (Number.isFinite(parsed)) {
          nextQuotas[plan] = Math.max(-1, Math.min(100000, parsed));
        }
      }
      return {
        ...prev,
        [key]: {
          ...currentRule,
          quotas: Object.keys(nextQuotas).length > 0 ? nextQuotas : undefined,
        },
      };
    });
  };

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!canManageSettings) return false;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/admin/plan-features', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ features }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; features?: PlanFeaturesMap; error?: string }
        | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Could not save plan feature matrix.');
      }
      if (data.features) {
        setFeatures(data.features);
        setSavedSnapshot(JSON.stringify(data.features));
      } else {
        setSavedSnapshot(JSON.stringify(features));
      }
      setNotice(t('saveSuccess'));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveError'));
      return false;
    }
  }, [canManageSettings, features, t]);

  const handleDiscard = useCallback(() => {
    if (!savedSnapshot) return;
    try {
      setFeatures(JSON.parse(savedSnapshot) as PlanFeaturesMap);
      setNotice(null);
      setError(null);
    } catch {
      // ignore malformed snapshot
    }
  }, [savedSnapshot]);

  useEffect(() => {
    if (saveTriggerRef) {
      saveTriggerRef.current = handleSave;
      return () => {
        saveTriggerRef.current = null;
      };
    }
    return undefined;
  }, [saveTriggerRef, handleSave]);

  useEffect(() => {
    if (discardTriggerRef) {
      discardTriggerRef.current = handleDiscard;
      return () => {
        discardTriggerRef.current = null;
      };
    }
    return undefined;
  }, [discardTriggerRef, handleDiscard]);

  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
        {t('matrixSubtitle')}
      </p>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {FEATURE_KEYS.map((key) => {
            const rule = features[key] || DEFAULT_FEATURE_RULES[key];
            return (
              <div
                key={key}
                className={`space-y-2.5 rounded-xl border p-3 transition ${
                  rule.enabled
                    ? 'border-slate-200 bg-white dark:border-slate-700/80 dark:bg-slate-900'
                    : 'border-slate-200/70 bg-slate-50/80 opacity-80 dark:border-slate-800 dark:bg-slate-900/50'
                }`}
              >
                {/* Row 1: Feature name + slug + Enabled toggle */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {isKn ? rule.labelKn : rule.labelEn}
                    </p>
                    <p className="mt-0.5 truncate font-code-id text-[10px] text-slate-500 dark:text-slate-400">
                      {key}
                    </p>
                  </div>
                  <label className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      aria-label={`${rule.labelEn} enabled`}
                      disabled={!canManageSettings}
                      checked={rule.enabled}
                      onChange={(e) => updateRule(key, { enabled: e.target.checked })}
                      className="h-4 w-4 cursor-pointer accent-[#1E3A8A]"
                    />
                    <span>{rule.enabled ? 'On' : 'Off'}</span>
                  </label>
                </div>

                {/* Row 2: Minimum plan tier selector pills */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    {t('colMinPlan')}
                  </span>
                  <div
                    role="group"
                    aria-label={`${rule.labelEn} minimum plan`}
                    className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
                  >
                    {SELLER_PLANS.map((plan) => {
                      const active = rule.minPlan === plan;
                      const label =
                        plan === 'STARTER'
                          ? t('tierFree')
                          : plan === 'GROWTH'
                            ? t('tierPro')
                            : t('tierUltra');
                      return (
                        <button
                          key={plan}
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => updateRule(key, { minPlan: plan })}
                          className={`min-h-[32px] whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 ${
                            active
                              ? 'bg-[#1E3A8A] text-white shadow-2xs dark:bg-blue-600'
                              : 'text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-700/70'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Row 3: Compact per-tier quota inputs */}
                <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                  {SELLER_PLANS.map((plan) => {
                    const val = rule.quotas?.[plan];
                    const label =
                      plan === 'STARTER'
                        ? t('tierFree')
                        : plan === 'GROWTH'
                          ? t('tierPro')
                          : t('tierUltra');
                    return (
                      <div key={plan} className="min-w-0">
                        <label className="mb-1 block text-[10px] font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">
                          {label} Quota
                        </label>
                        <input
                          type="number"
                          min={-1}
                          max={100000}
                          step={1}
                          disabled={!canManageSettings}
                          aria-label={`${rule.labelEn} ${label} quota`}
                          placeholder="—"
                          value={val === undefined ? '' : String(val)}
                          onChange={(e) => updateQuota(key, plan, e.target.value)}
                          className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-center text-xs font-semibold text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-[#1E3A8A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Leave quota blank to use plan defaults, or set <span className="font-mono">-1</span> for unlimited.
          </p>
        </div>
      )}
    </div>
  );
}
