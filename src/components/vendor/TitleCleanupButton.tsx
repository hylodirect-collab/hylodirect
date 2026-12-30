'use client';

import { useState } from 'react';
import { Check, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';

interface QuotaBucket {
  used: number;
  limit: number;
  remaining: number;
  exceeded: boolean;
}

interface QuotaSummary {
  plan: 'starter' | 'growth' | 'power';
  titleCleanup: QuotaBucket;
  photoPolish: QuotaBucket;
}

interface TitleSuggestion {
  titleEn: string;
  titleKn: string;
  brand: string;
  unit: string;
  keptExistingKannada: boolean;
}

interface TitleCleanupButtonProps {
  titleEn: string;
  titleKn: string;
  brand: string;
  unit: string;
  categoryName?: string;
  onApply: (next: { titleEn: string; titleKn: string; brand: string; unit: string }) => void;
}

export function TitleCleanupButton({
  titleEn,
  titleKn,
  brand,
  unit,
  categoryName,
  onApply,
}: TitleCleanupButtonProps) {
  const t = useTranslations('studioPolish');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const [quotaReached, setQuotaReached] = useState(false);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [suggestion, setSuggestion] = useState<TitleSuggestion | null>(null);

  const runCleanup = async () => {
    const cleanEn = titleEn.trim();
    if (!cleanEn) {
      setErrorMsg(t('titleRequiredError'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setAiUnavailable(false);
    setQuotaReached(false);

    try {
      const res = await apiFetch('/api/v1/vendor/ai/clean-title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titleEn: cleanEn,
          titleKn: titleKn.trim(),
          brand: brand.trim(),
          unit: unit.trim(),
          categoryName: categoryName || '',
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        code?: string;
        aiUnavailable?: boolean;
        suggestion?: TitleSuggestion | null;
        quota?: QuotaSummary;
      };
      if (json.quota) setQuota(json.quota);

      if (res.status === 429 || json.code === 'AI_QUOTA_EXCEEDED') {
        setQuotaReached(true);
        setSuggestion(null);
        return;
      }
      if (!res.ok) {
        throw new Error(json.error || t('titleCleanupError'));
      }
      if (json.aiUnavailable || !json.suggestion) {
        setAiUnavailable(true);
        setSuggestion(null);
        return;
      }
      setSuggestion(json.suggestion);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('titleCleanupError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-2xl border border-line bg-surface-subtle p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-brand dark:text-info [&:lang(kn)]:leading-[1.4]">
            {t('titleSectionHeading')}
          </p>
          {quota && (
            <p className="mt-0.5 text-[11px] text-muted tabular-nums [&:lang(kn)]:leading-[1.4]">
              {t('quotaLabel', {
                used: quota.titleCleanup.used,
                limit: quota.titleCleanup.limit,
                plan: quota.plan,
              })}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void runCleanup()}
          disabled={busy || !titleEn.trim()}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          )}
          <span className="[&:lang(kn)]:leading-[1.4]">
            {busy ? t('cleaningTitle') : t('cleanTitleBtn')}
          </span>
        </button>
      </div>

      {aiUnavailable && (
        <div className="rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-xs text-ink [&:lang(kn)]:leading-[1.4]">
          {t('titleAiUnavailable')}
        </div>
      )}

      {quotaReached && (
        <div className="rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-xs text-ink [&:lang(kn)]:leading-[1.4]">
          {t('quotaUpgradeHint', { plan: quota?.plan || 'starter' })}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <span className="min-w-0 flex-1 [&:lang(kn)]:leading-[1.4]">{errorMsg}</span>
          <button
            type="button"
            onClick={() => void runCleanup()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-rose-300 px-2.5 text-xs font-semibold dark:border-rose-700"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>{t('retryBtn')}</span>
          </button>
        </div>
      )}

      {suggestion && (
        <div className="space-y-2 rounded-xl border border-brand/25 bg-surface p-3 dark:border-info/30">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-xs font-bold text-ink [&:lang(kn)]:leading-[1.4]">
              {t('reviewSuggestionTitle')}
            </span>
            {suggestion.keptExistingKannada && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 [&:lang(kn)]:leading-[1.4]">
                {t('keptExistingKannadaBadge')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-surface-subtle p-2 text-xs">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                {t('beforeLabel')}
              </p>
              <p className="mt-1 break-words font-medium text-ink">{titleEn || '-'}</p>
              <p className="mt-0.5 break-words text-muted [&:lang(kn)]:leading-[1.4]">
                {titleKn || '-'}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-300/70 bg-emerald-50/70 p-2 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/30">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                {t('afterLabel')}
              </p>
              <p className="mt-1 break-words font-semibold text-ink">{suggestion.titleEn}</p>
              <p className="mt-0.5 break-words text-ink [&:lang(kn)]:leading-[1.4]">
                {suggestion.titleKn}
              </p>
            </div>
          </div>

          {(suggestion.brand || suggestion.unit) && (
            <div className="flex flex-wrap gap-1.5 text-[11px] text-muted">
              {suggestion.brand && (
                <span className="rounded-full border border-line bg-surface-subtle px-2 py-0.5">
                  {t('brandTokenLabel')}: {suggestion.brand}
                </span>
              )}
              {suggestion.unit && (
                <span className="rounded-full border border-line bg-surface-subtle px-2 py-0.5 tabular-nums">
                  {t('unitTokenLabel')}: {suggestion.unit}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSuggestion(null)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface-subtle"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="[&:lang(kn)]:leading-[1.4]">{t('keepOriginalBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onApply({
                  titleEn: suggestion.titleEn,
                  titleKn: suggestion.titleKn,
                  brand: suggestion.brand,
                  unit: suggestion.unit,
                });
                setSuggestion(null);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover"
            >
              <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span className="[&:lang(kn)]:leading-[1.4]">{t('applyBtn')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
