'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  Camera,
  Check,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { compressImageForStudioUpload } from '@/lib/media/client-compress';
import type { StoreItem } from '@/types/inventory';

type QualityFlag = 'too_small' | 'too_dark' | 'blurry' | 'suspected_watermark';

interface QualityReport {
  ok: boolean;
  score: number;
  flags: QualityFlag[];
}

interface QuotaBucket {
  used: number;
  limit: number;
  remaining: number;
  exceeded: boolean;
}

interface QuotaSummary {
  plan: 'starter' | 'growth' | 'power';
  photoPolish: QuotaBucket;
  titleCleanup: QuotaBucket;
}

interface PolishItemResult {
  storeItemId: string;
  name: string;
  status: 'idle' | 'processing' | 'precheck_warning' | 'ready' | 'applied' | 'kept' | 'error';
  beforeUrl?: string;
  previewUrl?: string;
  modeUsed?: 'ai' | 'local';
  fallbackReason?: string | null;
  quality?: QualityReport;
  error?: string;
  viewSide?: 'before' | 'after';
}

interface StudioPolishModalProps {
  open: boolean;
  onClose: () => void;
  items: StoreItem[];
  initialItem?: StoreItem | null;
  onItemApplied?: (storeItemId: string, imageUrl: string, images: string[]) => void;
}

const MAX_BATCH = 10;

export function StudioPolishModal({
  open,
  onClose,
  items,
  initialItem = null,
  onItemApplied,
}: StudioPolishModalProps) {
  const isKn = useLocale() === 'kn';
  const t = useTranslations('studioPolish');

  const [tab, setTab] = useState<'single' | 'batch'>(initialItem ? 'single' : 'batch');
  const [requestedMode, setRequestedMode] = useState<'auto' | 'local'>('auto');
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [imageAiConfigured, setImageAiConfigured] = useState<boolean>(true);
  const [loadingQuota, setLoadingQuota] = useState(false);

  // Single mode state
  const [singleItemId, setSingleItemId] = useState<string>(initialItem?.id || items[0]?.id || '');
  const [singleFile, setSingleFile] = useState<File | null>(null);
  const [singleFilePreview, setSingleFilePreview] = useState<string>('');
  const [singleResult, setSingleResult] = useState<PolishItemResult | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Batch mode state (max 10)
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialItem ? [initialItem.id] : items.slice(0, Math.min(3, items.length)).map((i) => i.id)
  );
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchDone, setBatchDone] = useState(0);
  const [batchTotal, setBatchTotal] = useState(0);
  const [batchResults, setBatchResults] = useState<Record<string, PolishItemResult>>({});

  const liveItems = useMemo(
    () => items.filter((item) => item.isDeleted !== true),
    [items]
  );

  const singleItem = useMemo(
    () => liveItems.find((item) => item.id === singleItemId) || liveItems[0] || null,
    [liveItems, singleItemId]
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    const loadQuota = async () => {
      setLoadingQuota(true);
      try {
        const res = await apiFetch('/api/v1/vendor/ai/quota');
        if (!res.ok) return;
        const json = (await res.json()) as {
          quota?: QuotaSummary;
          provider?: { imageConfigured?: boolean };
        };
        if (!active) return;
        if (json.quota) setQuota(json.quota);
        if (json.provider) setImageAiConfigured(Boolean(json.provider.imageConfigured));
      } finally {
        if (active) setLoadingQuota(false);
      }
    };
    void loadQuota();
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (singleFilePreview) URL.revokeObjectURL(singleFilePreview);
    };
  }, [singleFilePreview]);

  if (!open) return null;

  const getItemLabel = (item: StoreItem) =>
    (isKn ? item.name?.kn : item.name?.en) || item.name?.en || item.id;

  const flagLabel = (flag: QualityFlag) => {
    if (flag === 'too_dark') return t('flagDark');
    if (flag === 'blurry') return t('flagBlurry');
    if (flag === 'suspected_watermark') return t('flagWatermark');
    return t('flagSmall');
  };

  const fallbackLabel = (reason?: string | null) => {
    if (reason === 'quota_reached') return t('fallbackQuotaReached');
    if (reason === 'ai_unavailable') return t('fallbackAiUnavailable');
    if (reason === 'timeout') return t('fallbackTimeout');
    if (reason === 'upstream_error' || reason === 'invalid_output') return t('fallbackUpstream');
    return null;
  };

  const callPolishApi = async (
    item: StoreItem,
    opts: { file?: File | null; ignoreWarnings?: boolean }
  ): Promise<PolishItemResult> => {
    const beforeFallback = item.images?.[0] || item.imageUrl || '';
    try {
      let res: Response;
      if (opts.file) {
        const compressed = await compressImageForStudioUpload(opts.file, 1280, 0.85);
        const form = new FormData();
        form.append('file', compressed);
        form.append('storeItemId', item.id);
        form.append('mode', requestedMode);
        if (opts.ignoreWarnings) form.append('ignoreWarnings', '1');
        res = await apiFetch('/api/v1/vendor/ai/polish-photo', {
          method: 'POST',
          body: form,
        });
      } else {
        const sourceUrl = item.images?.[0] || item.imageUrl || '';
        if (!sourceUrl) {
          return {
            storeItemId: item.id,
            name: getItemLabel(item),
            status: 'error',
            error: t('noSourceImageError'),
          };
        }
        res = await apiFetch('/api/v1/vendor/ai/polish-photo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeItemId: item.id,
            sourceUrl,
            mode: requestedMode,
            ignoreWarnings: Boolean(opts.ignoreWarnings),
          }),
        });
      }

      const json = (await res.json()) as {
        error?: string;
        stage?: 'precheck_warning' | 'ready';
        previewUrl?: string;
        beforeUrl?: string;
        modeUsed?: 'ai' | 'local';
        fallbackReason?: string | null;
        quality?: QualityReport;
        quota?: QuotaSummary;
      };
      if (json.quota) setQuota(json.quota);

      if (!res.ok) {
        return {
          storeItemId: item.id,
          name: getItemLabel(item),
          status: 'error',
          error: json.error || t('polishError'),
        };
      }

      if (json.stage === 'precheck_warning') {
        return {
          storeItemId: item.id,
          name: getItemLabel(item),
          status: 'precheck_warning',
          beforeUrl: singleFilePreview && opts.file ? singleFilePreview : beforeFallback,
          quality: json.quality,
        };
      }

      return {
        storeItemId: item.id,
        name: getItemLabel(item),
        status: 'ready',
        beforeUrl:
          singleFilePreview && opts.file ? singleFilePreview : json.beforeUrl || beforeFallback,
        previewUrl: json.previewUrl,
        modeUsed: json.modeUsed || 'local',
        fallbackReason: json.fallbackReason || null,
        quality: json.quality,
        viewSide: 'after',
      };
    } catch (err) {
      return {
        storeItemId: item.id,
        name: getItemLabel(item),
        status: 'error',
        error: err instanceof Error ? err.message : t('polishError'),
      };
    }
  };

  const applyPolishedResult = async (result: PolishItemResult, isBatch: boolean) => {
    if (!result.previewUrl) return;
    setApplyingId(result.storeItemId);
    try {
      const res = await apiFetch('/api/v1/vendor/ai/polish-photo/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeItemId: result.storeItemId,
          polishedUrl: result.previewUrl,
          modeUsed: result.modeUsed || 'local',
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        imageUrl?: string;
        images?: string[];
      };
      if (!res.ok) {
        throw new Error(json.error || t('applyError'));
      }
      onItemApplied?.(
        result.storeItemId,
        json.imageUrl || result.previewUrl,
        json.images || [result.previewUrl]
      );
      if (isBatch) {
        setBatchResults((prev) => ({
          ...prev,
          [result.storeItemId]: { ...result, status: 'applied' },
        }));
      } else {
        setSingleResult({ ...result, status: 'applied' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('applyError');
      if (isBatch) {
        setBatchResults((prev) => ({
          ...prev,
          [result.storeItemId]: { ...result, error: msg },
        }));
      } else {
        setSingleResult({ ...result, error: msg });
      }
    } finally {
      setApplyingId(null);
    }
  };

  const handleSingleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (singleFilePreview) URL.revokeObjectURL(singleFilePreview);
    setSingleFile(file);
    setSingleFilePreview(URL.createObjectURL(file));
    setSingleResult(null);
  };

  const runSinglePolish = async (ignoreWarnings = false) => {
    if (!singleItem) return;
    setSingleResult({
      storeItemId: singleItem.id,
      name: getItemLabel(singleItem),
      status: 'processing',
    });
    const res = await callPolishApi(singleItem, { file: singleFile, ignoreWarnings });
    setSingleResult(res);
  };

  const toggleBatchId = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_BATCH) return prev;
      return [...prev, id];
    });
  };

  const runBatchPolish = async () => {
    const targets = selectedIds
      .slice(0, MAX_BATCH)
      .map((id) => liveItems.find((i) => i.id === id))
      .filter((i): i is StoreItem => Boolean(i));
    if (targets.length === 0) return;

    setBatchRunning(true);
    setBatchDone(0);
    setBatchTotal(targets.length);

    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      setBatchResults((prev) => ({
        ...prev,
        [item.id]: {
          storeItemId: item.id,
          name: getItemLabel(item),
          status: 'processing',
        },
      }));
      const res = await callPolishApi(item, { ignoreWarnings: false });
      setBatchResults((prev) => ({ ...prev, [item.id]: res }));
      setBatchDone(i + 1);
    }
    setBatchRunning(false);
  };

  const retryBatchItem = async (itemId: string, ignoreWarnings = false) => {
    const item = liveItems.find((i) => i.id === itemId);
    if (!item) return;
    setBatchResults((prev) => ({
      ...prev,
      [itemId]: {
        storeItemId: itemId,
        name: getItemLabel(item),
        status: 'processing',
      },
    }));
    const res = await callPolishApi(item, { ignoreWarnings });
    setBatchResults((prev) => ({ ...prev, [itemId]: res }));
  };

  const quotaReached = Boolean(quota?.photoPolish.exceeded);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('modalTitle')}
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-line bg-surface sm:rounded-3xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-brand px-4 py-3 text-white">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <h2 className="truncate text-sm font-bold [&:lang(kn)]:leading-[1.4]">
                {t('modalTitle')}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-white/85 tabular-nums [&:lang(kn)]:leading-[1.4]">
              {loadingQuota
                ? t('loadingQuota')
                : quota
                  ? t('quotaLabel', {
                      used: quota.photoPolish.used,
                      limit: quota.photoPolish.limit,
                      plan: quota.plan,
                    })
                  : t('modalSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeBtn')}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode & Tab Controls */}
        <div className="shrink-0 space-y-2 border-b border-line bg-surface-subtle px-4 py-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTab('single')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
                tab === 'single'
                  ? 'bg-brand text-white'
                  : 'border border-line bg-surface text-ink hover:bg-surface-subtle'
              }`}
            >
              {t('singleTab')}
            </button>
            <button
              type="button"
              onClick={() => setTab('batch')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold tabular-nums transition ${
                tab === 'batch'
                  ? 'bg-brand text-white'
                  : 'border border-line bg-surface text-ink hover:bg-surface-subtle'
              }`}
            >
              {t('batchTab', { count: selectedIds.length, max: MAX_BATCH })}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setRequestedMode('auto')}
              className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition ${
                requestedMode === 'auto'
                  ? 'border-brand bg-brand/10 text-brand dark:border-accent dark:bg-accent/15 dark:text-accent'
                  : 'border-line bg-surface text-muted'
              }`}
            >
              {t('modeAuto')}
            </button>
            <button
              type="button"
              onClick={() => setRequestedMode('local')}
              className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition ${
                requestedMode === 'local'
                  ? 'border-brand bg-brand/10 text-brand dark:border-accent dark:bg-accent/15 dark:text-accent'
                  : 'border-line bg-surface text-muted'
              }`}
            >
              {t('modeLocalOnly')}
            </button>
          </div>

          {(!imageAiConfigured || quotaReached) && requestedMode === 'auto' && (
            <div className="rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-xs text-ink [&:lang(kn)]:leading-[1.4]">
              {quotaReached
                ? t('quotaUpgradeHint', { plan: quota?.plan || 'starter' })
                : t('aiUnavailableLocalNotice')}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 pb-8">
          {tab === 'single' ? (
            singleItem ? (
              <div className="space-y-3">
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  <span>{t('selectProductLabel')}</span>
                  <select
                    value={singleItem.id}
                    onChange={(e) => {
                      setSingleItemId(e.target.value);
                      setSingleResult(null);
                      setSingleFile(null);
                      if (singleFilePreview) {
                        URL.revokeObjectURL(singleFilePreview);
                        setSingleFilePreview('');
                      }
                    }}
                    className="hd-field min-h-[44px] w-full px-3 text-sm"
                  >
                    {liveItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {getItemLabel(item)}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleSingleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold text-ink transition hover:bg-surface"
                  >
                    <Camera className="h-4 w-4 text-brand dark:text-accent" aria-hidden="true" />
                    <span>{singleFile ? t('changePhotoBtn') : t('uploadPhotoBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runSinglePolish(false)}
                    disabled={singleResult?.status === 'processing'}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50"
                  >
                    {singleResult?.status === 'processing' ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
                    )}
                    <span>{t('polishNowBtn')}</span>
                  </button>
                </div>

                {/* Single Result States */}
                {singleResult?.status === 'precheck_warning' && singleResult.quality && (
                  <div className="space-y-2 rounded-2xl border border-accent/50 bg-accent-soft p-3 text-xs text-ink">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-accent" aria-hidden="true" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-bold [&:lang(kn)]:leading-[1.4]">
                          {t('precheckTitle', { score: singleResult.quality.score })}
                        </p>
                        <p className="text-muted [&:lang(kn)]:leading-[1.4]">
                          {singleResult.quality.flags.map(flagLabel).join(' · ')}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink"
                      >
                        {t('chooseBetterBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void runSinglePolish(true)}
                        className="min-h-[44px] rounded-xl bg-brand px-3 text-xs font-semibold text-white"
                      >
                        {t('polishAnywayBtn')}
                      </button>
                    </div>
                  </div>
                )}

                {singleResult?.status === 'error' && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    <span className="min-w-0 flex-1 [&:lang(kn)]:leading-[1.4]">
                      {singleResult.error}
                    </span>
                    <button
                      type="button"
                      onClick={() => void runSinglePolish(false)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-300 px-3 font-semibold dark:border-rose-700"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('retryBtn')}</span>
                    </button>
                  </div>
                )}

                {singleResult &&
                  (singleResult.status === 'ready' || singleResult.status === 'applied' || singleResult.status === 'kept') && (
                    <div className="space-y-3 rounded-2xl border border-line bg-surface-subtle p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            singleResult.modeUsed === 'ai'
                              ? 'bg-brand text-white'
                              : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {singleResult.modeUsed === 'ai' ? t('badgeAi') : t('badgeLocal')}
                        </span>
                        {singleResult.quality && (
                          <span className="text-[11px] text-muted tabular-nums">
                            {t('qualityScoreLabel', { score: singleResult.quality.score })}
                          </span>
                        )}
                      </div>

                      {fallbackLabel(singleResult.fallbackReason) && (
                        <p className="rounded-xl border border-accent/40 bg-accent-soft px-2.5 py-1.5 text-xs text-ink [&:lang(kn)]:leading-[1.4]">
                          {fallbackLabel(singleResult.fallbackReason)}
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSingleResult((prev) => (prev ? { ...prev, viewSide: 'before' } : prev))
                          }
                          className={`min-h-[44px] rounded-xl text-xs font-semibold ${
                            singleResult.viewSide === 'before'
                              ? 'bg-brand text-white'
                              : 'border border-line bg-surface text-ink'
                          }`}
                        >
                          {t('beforeLabel')}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSingleResult((prev) => (prev ? { ...prev, viewSide: 'after' } : prev))
                          }
                          className={`min-h-[44px] rounded-xl text-xs font-semibold ${
                            singleResult.viewSide !== 'before'
                              ? 'bg-brand text-white'
                              : 'border border-line bg-surface text-ink'
                          }`}
                        >
                          {t('afterLabel')}
                        </button>
                      </div>

                      <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-2xl border border-line bg-surface">
                        {(singleResult.viewSide === 'before'
                          ? singleResult.beforeUrl
                          : singleResult.previewUrl) && (
                          <Image
                            src={
                              (singleResult.viewSide === 'before'
                                ? singleResult.beforeUrl
                                : singleResult.previewUrl) || ''
                            }
                            alt={singleResult.name}
                            fill
                            unoptimized
                            className="object-contain"
                          />
                        )}
                      </div>

                      {singleResult.status === 'ready' ? (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setSingleResult({ ...singleResult, status: 'kept' })}
                            className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink"
                          >
                            {t('keepOriginalBtn')}
                          </button>
                          <button
                            type="button"
                            disabled={applyingId === singleResult.storeItemId}
                            onClick={() => void applyPolishedResult(singleResult, false)}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                            <span>
                              {applyingId === singleResult.storeItemId
                                ? t('applyingBtn')
                                : t('applyBtn')}
                            </span>
                          </button>
                        </div>
                      ) : (
                        <p className="rounded-xl bg-emerald-100 px-3 py-2 text-center text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                          {singleResult.status === 'applied' ? t('appliedState') : t('keptState')}
                        </p>
                      )}
                    </div>
                  )}
              </div>
            ) : (
              <p className="py-8 text-center text-xs text-muted">{t('emptyItems')}</p>
            )
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink tabular-nums [&:lang(kn)]:leading-[1.4]">
                  {t('batchHint', { max: MAX_BATCH, count: selectedIds.length })}
                </p>
                <button
                  type="button"
                  disabled={batchRunning || selectedIds.length === 0}
                  onClick={() => void runBatchPolish()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {batchRunning ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                  )}
                  <span className="tabular-nums">
                    {batchRunning
                      ? t('batchProgress', { done: batchDone, total: batchTotal })
                      : t('runBatchBtn')}
                  </span>
                </button>
              </div>

              <div className="space-y-2">
                {liveItems.slice(0, 40).map((item) => {
                  const checked = selectedIds.includes(item.id);
                  const res = batchResults[item.id];
                  const thumb = item.images?.[0] || item.imageUrl || '';
                  return (
                    <div
                      key={item.id}
                      className="space-y-2 rounded-2xl border border-line bg-surface-subtle p-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => toggleBatchId(item.id)}
                          aria-pressed={checked}
                          disabled={!checked && selectedIds.length >= MAX_BATCH}
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                            checked
                              ? 'border-brand bg-brand text-white'
                              : 'border-line bg-surface text-transparent disabled:opacity-40'
                          }`}
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
                          {thumb && (
                            <Image
                              src={thumb}
                              alt={getItemLabel(item)}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-ink [&:lang(kn)]:leading-[1.4]">
                            {getItemLabel(item)}
                          </p>
                          {res?.status === 'processing' && (
                            <p className="text-[11px] text-brand dark:text-accent">
                              {t('processingLabel')}
                            </p>
                          )}
                          {res?.status === 'applied' && (
                            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              {t('appliedState')}
                            </p>
                          )}
                          {res?.status === 'kept' && (
                            <p className="text-[11px] text-muted">{t('keptState')}</p>
                          )}
                          {res?.status === 'error' && (
                            <p className="text-[11px] text-rose-700 dark:text-rose-300">
                              {res.error}
                            </p>
                          )}
                        </div>
                        {res?.modeUsed && (
                          <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink border border-line">
                            {res.modeUsed === 'ai' ? t('badgeAi') : t('badgeLocal')}
                          </span>
                        )}
                      </div>

                      {res?.status === 'precheck_warning' && res.quality && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent-soft px-2.5 py-2 text-xs text-ink">
                          <span className="min-w-0 flex-1 [&:lang(kn)]:leading-[1.4]">
                            {t('precheckTitle', { score: res.quality.score })} —{' '}
                            {res.quality.flags.map(flagLabel).join(' · ')}
                          </span>
                          <button
                            type="button"
                            onClick={() => void retryBatchItem(item.id, true)}
                            className="min-h-[44px] rounded-lg bg-brand px-2.5 text-xs font-semibold text-white"
                          >
                            {t('polishAnywayBtn')}
                          </button>
                        </div>
                      )}

                      {res?.status === 'ready' && res.previewUrl && (
                        <div className="space-y-2 rounded-xl border border-line bg-surface p-2">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="relative aspect-square overflow-hidden rounded-lg border border-line bg-surface-subtle">
                              {res.beforeUrl && (
                                <Image
                                  src={res.beforeUrl}
                                  alt={t('beforeLabel')}
                                  fill
                                  unoptimized
                                  className="object-contain"
                                />
                              )}
                            </div>
                            <div className="relative aspect-square overflow-hidden rounded-lg border border-emerald-400/60 bg-surface-subtle">
                              <Image
                                src={res.previewUrl}
                                alt={t('afterLabel')}
                                fill
                                unoptimized
                                className="object-contain"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setBatchResults((prev) => ({
                                  ...prev,
                                  [item.id]: { ...res, status: 'kept' },
                                }))
                              }
                              className="min-h-[44px] rounded-xl border border-line bg-surface text-xs font-semibold text-ink"
                            >
                              {t('keepOriginalBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={applyingId === item.id}
                              onClick={() => void applyPolishedResult(res, true)}
                              className="min-h-[44px] rounded-xl bg-brand text-xs font-semibold text-white disabled:opacity-50"
                            >
                              {applyingId === item.id ? t('applyingBtn') : t('applyBtn')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
