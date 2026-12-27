'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Layers, LoaderCircle, Save } from 'lucide-react';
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
}

export function PlanFeaturesMatrixCard({ canManageSettings }: PlanFeaturesMatrixCardProps) {
  const isKn = useLocale() === 'kn';
  const t = useTranslations('planFeatures');
  const [features, setFeatures] = useState<PlanFeaturesMap>(DEFAULT_FEATURE_RULES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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

  const handleSave = async () => {
    if (!canManageSettings) return;
    setSaving(true);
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
      if (data.features) setFeatures(data.features);
      setNotice(t('saveSuccess'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('matrixTitle')}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {t('matrixSubtitle')}
          </p>
        </div>

        <button
          type="button"
          disabled={!canManageSettings || loading || saving}
          onClick={() => void handleSave()}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-[#F59E0B] transition hover:bg-[#14295F] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{saving ? t('saving') : t('saveChanges')}</span>
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-200"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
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
              className="h-12 animate-pulse rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60"
            />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="min-w-[680px] w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5">{t('colFeature')}</th>
                <th className="px-2.5 py-2.5 text-center">{t('colEnabled')}</th>
                <th className="px-2.5 py-2.5">{t('colMinPlan')}</th>
                <th className="px-2 py-2.5 text-center">FREE</th>
                <th className="px-2 py-2.5 text-center">PRO</th>
                <th className="px-2 py-2.5 text-center">ULTRA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
              {FEATURE_KEYS.map((key) => {
                const rule = features[key] || DEFAULT_FEATURE_RULES[key];
                return (
                  <tr
                    key={key}
                    className={
                      rule.enabled ? '' : 'bg-slate-50/70 dark:bg-slate-900/50 opacity-75'
                    }
                  >
                    <td className="px-3 py-2">
                      <p className="font-bold text-slate-900 dark:text-slate-100">
                        {isKn ? rule.labelKn : rule.labelEn}
                      </p>
                      <p className="font-code-id text-[10px] text-slate-400 dark:text-slate-500">
                        {key}
                      </p>
                    </td>
                    <td className="px-2.5 py-2 text-center">
                      <input
                        type="checkbox"
                        aria-label={`${rule.labelEn} enabled`}
                        disabled={!canManageSettings}
                        checked={rule.enabled}
                        onChange={(e) => updateRule(key, { enabled: e.target.checked })}
                        className="h-4 w-4 cursor-pointer accent-[#1E3A8A]"
                      />
                    </td>
                    <td className="px-2.5 py-2">
                      <select
                        aria-label={`${rule.labelEn} minimum plan`}
                        disabled={!canManageSettings}
                        value={rule.minPlan}
                        onChange={(e) =>
                          updateRule(key, { minPlan: e.target.value as SellerPlan })
                        }
                        className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] focus:outline-none"
                      >
                        {SELLER_PLANS.map((plan) => (
                          <option key={plan} value={plan}>
                            {plan}
                          </option>
                        ))}
                      </select>
                    </td>
                    {SELLER_PLANS.map((plan) => {
                      const val = rule.quotas?.[plan];
                      return (
                        <td key={plan} className="px-2 py-2 text-center">
                          <input
                            type="number"
                            min={-1}
                            max={100000}
                            step={1}
                            disabled={!canManageSettings}
                            aria-label={`${rule.labelEn} ${plan} quota`}
                            placeholder="—"
                            value={val === undefined ? '' : String(val)}
                            onChange={(e) => updateQuota(key, plan, e.target.value)}
                            className="h-8 w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 text-center text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
