'use client';

import { useEffect, useState } from 'react';
import { Award, Check, Loader2, MessageCircle, RefreshCw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  DEFAULT_LOYALTY_CONFIG,
  formatLoyaltyRewardLabel,
  STARTER_PRESET_REWARDS,
  type LoyaltyCardRecord,
  type StoreLoyaltyConfig,
} from '@/lib/loyalty/stamp-cards';

interface StampCardSettingsPanelProps {
  storeNameEn: string;
  storeNameKn?: string;
}

export function StampCardSettingsPanel({
  storeNameEn,
  storeNameKn,
}: StampCardSettingsPanelProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const t = useTranslations('stampCards');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [plan, setPlan] = useState<'starter' | 'growth' | 'power'>('starter');
  const [config, setConfig] = useState<StoreLoyaltyConfig>(DEFAULT_LOYALTY_CONFIG);
  const [regulars, setRegulars] = useState<Array<Pick<LoyaltyCardRecord, 'id' | 'buyerName' | 'buyerPhone' | 'stamps' | 'stampsRequired' | 'rewardReady'>>>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadSettings = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/loyalty');
      const json = (await res.json()) as {
        error?: string;
        plan?: 'starter' | 'growth' | 'power';
        loyaltyConfig?: StoreLoyaltyConfig;
        nearCompleteRegulars?: typeof regulars;
      };
      if (!res.ok) throw new Error(json.error || t('loadError'));
      if (json.plan) setPlan(json.plan);
      if (json.loyaltyConfig) setConfig(json.loyaltyConfig);
      setRegulars(Array.isArray(json.nearCompleteRegulars) ? json.nearCompleteRegulars : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void apiFetch('/api/v1/vendor/loyalty')
      .then(async (res) => {
        const json = (await res.json()) as {
          error?: string;
          plan?: 'starter' | 'growth' | 'power';
          loyaltyConfig?: StoreLoyaltyConfig;
          nearCompleteRegulars?: typeof regulars;
        };
        if (!active) return;
        if (!res.ok) throw new Error(json.error || t('loadError'));
        if (json.plan) setPlan(json.plan);
        if (json.loyaltyConfig) setConfig(json.loyaltyConfig);
        setRegulars(Array.isArray(json.nearCompleteRegulars) ? json.nearCompleteRegulars : []);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : t('loadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t]);

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/loyalty', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const json = (await res.json()) as {
        error?: string;
        loyaltyConfig?: StoreLoyaltyConfig;
      };
      if (!res.ok) throw new Error(json.error || t('saveError'));
      if (json.loyaltyConfig) setConfig(json.loyaltyConfig);
      setSavedMsg(t('savedNotice'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  };

  const buildNudgeUrl = (row: (typeof regulars)[number]) => {
    const cleanPhone = (row.buyerPhone || '').replace(/\D/g, '');
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const storeName = (isKn ? storeNameKn : storeNameEn) || storeNameEn;
    const remaining = Math.max(0, row.stampsRequired - row.stamps);
    const rewardText = formatLoyaltyRewardLabel(config, locale);
    const message = row.rewardReady
      ? isKn
        ? `${storeName}: ನಿಮ್ಮ ಸ್ಟ್ಯಾಂಪ್ ಕಾರ್ಡ್ ಪೂರ್ಣವಾಗಿದೆ! ಮುಂದಿನ ಆರ್ಡರ್‌ನಲ್ಲಿ ${rewardText} ಪಡೆಯಿರಿ.`
        : `${storeName}: Your stamp card reward (${rewardText}) is ready to use on your next order.`
      : isKn
        ? `${storeName}: ನೀವು ${rewardText} ಪಡೆಯಲು ಕೇವಲ ${remaining} ಸ್ಟ್ಯಾಂಪ್ ದೂರದಲ್ಲಿದ್ದೀರಿ!`
        : `${storeName}: You are just ${remaining} stamp away from ${rewardText} on your next order.`;
    return waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
  };

  if (loading) {
    return (
      <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <div className="h-6 w-40 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-24 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Award className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <h2 className="text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                {t('sellerTitle')}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-muted [&:lang(kn)]:leading-[1.4]">
              {t('sellerSubtitle')}
            </p>
          </div>
          <span className="rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink uppercase">
            {plan}
          </span>
        </div>

        {/* Enable Toggle */}
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface-subtle px-3 py-2">
          <span className="text-xs font-semibold text-ink [&:lang(kn)]:leading-[1.4]">
            {t('enableToggleLabel')}
          </span>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="h-5 w-5 accent-brand"
          />
        </label>

        {plan === 'starter' ? (
          <div className="space-y-2.5 rounded-xl border border-line bg-surface-subtle p-3">
            <p className="text-xs font-semibold text-ink [&:lang(kn)]:leading-[1.4]">
              {t('starterPresetNote')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {STARTER_PRESET_REWARDS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, rewardValue: val }))}
                  className={`min-h-[44px] rounded-xl border text-xs font-bold tabular-nums ${
                    config.rewardValue === val
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-surface text-ink'
                  }`}
                >
                  ₹{val} {t('offShort')}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              <span>{t('stampsRequiredLabel')}</span>
              <input
                type="number"
                min={3}
                max={10}
                value={config.stampsRequired}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    stampsRequired: Math.max(3, Math.min(10, Math.round(Number(e.target.value) || 5))),
                  }))
                }
                className="hd-field min-h-[44px] px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              <span>{t('minOrderLabel')}</span>
              <input
                type="number"
                min={0}
                max={5000}
                value={config.minOrderAmount}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    minOrderAmount: Math.max(0, Math.min(5000, Math.round(Number(e.target.value) || 0))),
                  }))
                }
                className="hd-field min-h-[44px] px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              <span>{t('rewardTypeLabel')}</span>
              <select
                value={config.rewardType}
                onChange={(e) => {
                  const nextType = e.target.value === 'percent' ? 'percent' : 'flat';
                  setConfig((prev) => ({
                    ...prev,
                    rewardType: nextType,
                    rewardValue: nextType === 'percent' ? 10 : 50,
                    maxDiscountAmount: nextType === 'percent' ? 100 : undefined,
                  }));
                }}
                className="hd-field min-h-[44px] px-3 text-sm"
              >
                <option value="flat">{t('rewardTypeFlat')}</option>
                <option value="percent">{t('rewardTypePercent')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              <span>
                {config.rewardType === 'percent' ? t('percentValueLabel') : t('flatValueLabel')}
              </span>
              <input
                type="number"
                min={config.rewardType === 'percent' ? 5 : 20}
                max={config.rewardType === 'percent' ? 25 : 100}
                value={config.rewardValue}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    rewardValue: Number(e.target.value) || prev.rewardValue,
                  }))
                }
                className="hd-field min-h-[44px] px-3 text-sm tabular-nums"
              />
            </label>
            {config.rewardType === 'percent' && (
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                <span>{t('maxDiscountLabel')}</span>
                <input
                  type="number"
                  min={20}
                  max={200}
                  value={config.maxDiscountAmount || 100}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      maxDiscountAmount: Number(e.target.value) || 100,
                    }))
                  }
                  className="hd-field min-h-[44px] px-3 text-sm tabular-nums"
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              <span>{t('expiryDaysLabel')}</span>
              <input
                type="number"
                min={14}
                max={180}
                value={config.expiryDays}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    expiryDays: Math.max(14, Math.min(180, Math.round(Number(e.target.value) || 60))),
                  }))
                }
                className="hd-field min-h-[44px] px-3 text-sm tabular-nums"
              />
            </label>
          </div>
        )}

        {/* Closed-loop Preview Card */}
        <div className="space-y-2 rounded-2xl border border-brand/20 bg-brand p-3.5 text-white">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold [&:lang(kn)]:leading-[1.4]">
              {(isKn ? storeNameKn : storeNameEn) || storeNameEn}
            </span>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
              0 / {config.stampsRequired}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: config.stampsRequired }).map((_, idx) => (
              <span
                key={idx}
                className="h-5 w-5 rounded-full border border-white/50 bg-white/10"
              />
            ))}
          </div>
          <p className="text-[11px] text-white/90 tabular-nums [&:lang(kn)]:leading-[1.4]">
            {t('previewRuleLine', {
              stamps: config.stampsRequired,
              reward: formatLoyaltyRewardLabel(config, locale),
              minOrder: config.minOrderAmount,
            })}
          </p>
        </div>

        <p className="text-[11px] text-muted [&:lang(kn)]:leading-[1.4]">
          {t('closedLoopDisclaimer')}
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <span className="min-w-0 flex-1">{errorMsg}</span>
            <button
              type="button"
              onClick={() => void loadSettings()}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-rose-300 px-2.5 font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('retryBtn')}</span>
            </button>
          </div>
        )}

        {savedMsg && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            {savedMsg}
          </div>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-hover disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-4 w-4 text-accent" aria-hidden="true" />
          )}
          <span>{saving ? t('savingBtn') : t('saveBtn')}</span>
        </button>
      </section>

      {/* Power-only Near-Complete Regulars WhatsApp Nudge */}
      {plan === 'power' && config.enabled && (
        <section className="space-y-2.5 rounded-2xl border border-line bg-surface p-4">
          <h3 className="text-xs font-bold text-ink [&:lang(kn)]:leading-[1.4]">
            {t('regularsHeading')}
          </h3>
          {regulars.length === 0 ? (
            <p className="text-xs text-muted [&:lang(kn)]:leading-[1.4]">
              {t('regularsEmpty')}
            </p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line bg-surface-subtle">
              {regulars.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">
                      {row.buyerName || t('regularFallbackName')}
                    </p>
                    <p className="text-[11px] text-muted tabular-nums">
                      {row.stamps} / {row.stampsRequired}
                    </p>
                  </div>
                  <a
                    href={buildNudgeUrl(row)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{t('nudgeBtn')}</span>
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
