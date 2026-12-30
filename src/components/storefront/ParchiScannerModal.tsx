'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';
import { compressImageForStudioUpload } from '@/lib/media/client-compress';
import {
  buildChatGptParchiUrl,
  EXTERNAL_AI_PARCHI_PROMPT,
  formatWhatsAppParchiSummary,
  type ParchiMatchedLine,
  type ParchiShelfCandidate,
} from '@/lib/orders/parchi-parser';
import { useCart } from '@/components/customer/CartProvider';

interface QuotaBucket {
  used: number;
  limit: number;
  remaining: number;
  exceeded: boolean;
}

interface ParchiQuotaState {
  plan: 'starter' | 'growth' | 'power';
  parchiScan: QuotaBucket;
}

interface ParchiScannerModalProps {
  open: boolean;
  onClose: () => void;
  role: 'buyer' | 'seller';
  storeId: string;
  storeNameEn: string;
  storeNameKn?: string;
  cityId?: string;
}

export function ParchiScannerModal({
  open,
  onClose,
  role,
  storeId,
  storeNameEn,
  storeNameKn,
  cityId = '',
}: ParchiScannerModalProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const t = useTranslations('parchi');
  const { addItemsBatch } = useCart();

  const [tab, setTab] = useState<'photo' | 'text'>('photo');
  const [pasteText, setPasteText] = useState('');
  const [quota, setQuota] = useState<ParchiQuotaState | null>(null);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fallbackMode, setFallbackMode] = useState<'none' | 'aiUnavailable' | 'quotaReached'>('none');
  const [wasCached, setWasCached] = useState(false);
  const [emptyParsed, setEmptyParsed] = useState(false);
  const [matches, setMatches] = useState<ParchiMatchedLine[]>([]);
  const [shelfItems, setShelfItems] = useState<ParchiShelfCandidate[]>([]);
  const [pickingRowId, setPickingRowId] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [promptCopied, setPromptCopied] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);
  const [cartAddedMsg, setCartAddedMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastFileRef = useRef<File | null>(null);

  const displayStoreName = (isKn ? storeNameKn : storeNameEn) || storeNameEn;

  useEffect(() => {
    if (!open || !storeId) return;
    let active = true;
    void apiFetch(`/api/v1/parchi/quota?storeId=${encodeURIComponent(storeId)}`)
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as {
          plan?: 'starter' | 'growth' | 'power';
          parchiScan?: QuotaBucket;
          aiConfigured?: boolean;
        };
        if (!active) return;
        if (json.plan && json.parchiScan) {
          setQuota({ plan: json.plan, parchiScan: json.parchiScan });
          if (json.parchiScan.exceeded) setFallbackMode('quotaReached');
        }
        if (typeof json.aiConfigured === 'boolean') {
          setAiConfigured(json.aiConfigured);
          if (!json.aiConfigured) setFallbackMode('aiUnavailable');
        }
      })
      .catch(() => {
        // fail soft on quota badge read
      });
    return () => {
      active = false;
    };
  }, [open, storeId]);

  const matchedRows = useMemo(
    () => matches.filter((m) => m.selectedItem),
    [matches]
  );

  const estimatedSubtotal = useMemo(
    () =>
      matchedRows.reduce(
        (sum, row) => sum + (row.selectedItem ? row.selectedItem.sellingPrice * row.qty : 0),
        0
      ),
    [matchedRows]
  );

  const pickerResults = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const inStock = shelfItems.filter((i) => i.inStock && i.stockQty > 0);
    if (!q) return inStock.slice(0, 8);
    return inStock
      .filter(
        (i) =>
          i.nameEn.toLowerCase().includes(q) ||
          i.nameKn.toLowerCase().includes(q) ||
          (i.brand || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [pickerQuery, shelfItems]);

  if (!open) return null;

  const focusPasteTab = () => {
    setTab('text');
    window.setTimeout(() => textAreaRef.current?.focus(), 60);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(EXTERNAL_AI_PARCHI_PROMPT);
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2200);
    } catch {
      setErrorMsg(t('clipboardError'));
    }
  };

  const handlePhotoUpload = async (file: File) => {
    lastFileRef.current = file;
    setBusy(true);
    setErrorMsg(null);
    setEmptyParsed(false);
    setWasCached(false);
    setCartAddedMsg(null);

    try {
      const compressed = await compressImageForStudioUpload(file, 1200, 0.82);
      const form = new FormData();
      form.append('storeId', storeId);
      form.append('file', compressed);

      const res = await apiFetch('/api/v1/parchi/parse', {
        method: 'POST',
        body: form,
      });
      const json = (await res.json()) as {
        error?: string;
        code?: string;
        cached?: boolean;
        aiUnavailable?: boolean;
        matches?: ParchiMatchedLine[];
        shelfItems?: ParchiShelfCandidate[];
        quota?: ParchiQuotaState;
      };
      if (json.quota) setQuota(json.quota);
      if (Array.isArray(json.shelfItems)) setShelfItems(json.shelfItems);

      if (res.status === 429 || json.code === 'AI_QUOTA_EXCEEDED') {
        setFallbackMode('quotaReached');
        return;
      }
      if (!res.ok) {
        throw new Error(json.error || t('parseError'));
      }
      if (json.aiUnavailable) {
        setFallbackMode('aiUnavailable');
        return;
      }

      setFallbackMode('none');
      setWasCached(Boolean(json.cached));
      const nextMatches = Array.isArray(json.matches) ? json.matches : [];
      setMatches(nextMatches);
      if (nextMatches.length === 0) setEmptyParsed(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('parseError'));
    } finally {
      setBusy(false);
    }
  };

  const handleTextParse = async () => {
    const clean = pasteText.trim();
    if (!clean) {
      setErrorMsg(t('textRequiredError'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setEmptyParsed(false);
    setWasCached(false);
    setCartAddedMsg(null);

    try {
      const res = await apiFetch('/api/v1/parchi/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, mode: 'text', text: clean }),
      });
      const json = (await res.json()) as {
        error?: string;
        matches?: ParchiMatchedLine[];
        shelfItems?: ParchiShelfCandidate[];
        quota?: ParchiQuotaState;
      };
      if (json.quota) setQuota(json.quota);
      if (Array.isArray(json.shelfItems)) setShelfItems(json.shelfItems);
      if (!res.ok) throw new Error(json.error || t('parseError'));

      const nextMatches = Array.isArray(json.matches) ? json.matches : [];
      setMatches(nextMatches);
      if (nextMatches.length === 0) setEmptyParsed(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('parseError'));
    } finally {
      setBusy(false);
    }
  };

  const updateRowQty = (rowId: string, delta: number) => {
    setMatches((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? { ...row, qty: Math.max(1, Math.min(99, row.qty + delta)) }
          : row
      )
    );
  };

  const selectRowItem = (rowId: string, item: ParchiShelfCandidate | null) => {
    setMatches((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              selectedItem: item,
              confidence: item ? 'green' : 'red',
            }
          : row
      )
    );
    setPickingRowId(null);
    setPickerQuery('');
  };

  const handleAddAllToCart = () => {
    if (matchedRows.length === 0) return;
    const result = addItemsBatch(
      matchedRows.map((row) => {
        const item = row.selectedItem!;
        return {
          storeItemId: item.id,
          masterItemId: item.masterItemId,
          storeId,
          storeName: { en: storeNameEn, kn: storeNameKn || storeNameEn },
          cityId,
          categoryId: item.categoryId,
          name: { en: item.nameEn, kn: item.nameKn || item.nameEn },
          unit: item.unit,
          imageUrl: item.imageUrl,
          mrp: item.mrp,
          sellingPrice: item.sellingPrice,
          stockQty: item.stockQty,
          qty: row.qty,
        };
      })
    );
    if (result.pendingSwitch) {
      onClose();
      return;
    }
    setCartAddedMsg(t('addedToCartNotice', { count: result.addedCount }));
  };

  const handleCopySummary = async () => {
    const text = formatWhatsAppParchiSummary(matches, displayStoreName, locale);
    try {
      await navigator.clipboard.writeText(text);
      setSummaryCopied(true);
      window.setTimeout(() => setSummaryCopied(false), 2400);
    } catch {
      setErrorMsg(t('clipboardError'));
    }
  };

  const showHelperProminently =
    fallbackMode === 'aiUnavailable' || fallbackMode === 'quotaReached' || !aiConfigured;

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
              <FileText className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <h2 className="truncate text-sm font-bold [&:lang(kn)]:leading-[1.4]">
                {role === 'seller' ? t('sellerModalTitle') : t('modalTitle')}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-white/85 tabular-nums [&:lang(kn)]:leading-[1.4]">
              {quota
                ? t('quotaLabel', {
                    used: quota.parchiScan.used,
                    limit: quota.parchiScan.limit,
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

        {/* Input Mode Tabs */}
        <div className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-line bg-surface-subtle px-4 py-2.5">
          <button
            type="button"
            onClick={() => setTab('photo')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
              tab === 'photo'
                ? 'bg-brand text-white'
                : 'border border-line bg-surface text-ink'
            }`}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>{t('photoTab')}</span>
          </button>
          <button
            type="button"
            onClick={focusPasteTab}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
              tab === 'text'
                ? 'bg-brand text-white'
                : 'border border-line bg-surface text-ink'
            }`}
          >
            <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
            <span>{t('textTab')}</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {tab === 'photo' ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handlePhotoUpload(f);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[84px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-brand/35 bg-surface-subtle px-4 py-4 text-center transition hover:border-brand dark:border-accent/40"
              >
                <Camera className="h-6 w-6 text-brand dark:text-accent" aria-hidden="true" />
                <span className="text-xs font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                  {t('uploadSlipBtn')}
                </span>
                <span className="text-[11px] text-muted [&:lang(kn)]:leading-[1.4]">
                  {t('uploadPrivacyHint')}
                </span>
              </button>

              {/* Rs.0 Use Your Own AI App overflow helper */}
              <div
                className={`space-y-2 rounded-2xl border p-3 ${
                  showHelperProminently
                    ? 'border-accent/60 bg-accent-soft'
                    : 'border-line bg-surface-subtle'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                    {fallbackMode === 'quotaReached'
                      ? t('quotaReachedTitle', { plan: quota?.plan || 'starter' })
                      : fallbackMode === 'aiUnavailable' || !aiConfigured
                        ? t('aiUnavailableTitle')
                        : t('ownAiHeading')}
                  </p>
                  <p className="text-[11px] text-muted [&:lang(kn)]:leading-[1.4]">
                    {fallbackMode === 'quotaReached'
                      ? t('quotaUpgradeHint', { plan: quota?.plan || 'starter' })
                      : t('ownAiHint')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface-subtle"
                  >
                    {promptCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{promptCopied ? t('promptCopiedBtn') : t('copyPromptBtn')}</span>
                  </button>
                  <a
                    href={buildChatGptParchiUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface-subtle"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('openChatGptBtn')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={focusPasteTab}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{t('pasteResultBtn')}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                <span>{t('textLabel')}</span>
                <textarea
                  ref={textAreaRef}
                  rows={5}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={t('textPlaceholder')}
                  className="hd-field w-full rounded-2xl p-3 text-sm leading-relaxed [&:lang(kn)]:leading-[1.45]"
                />
              </label>
              <button
                type="button"
                disabled={busy || !pasteText.trim()}
                onClick={() => void handleTextParse()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                )}
                <span>{busy ? t('parsingLabel') : t('parseTextBtn')}</span>
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {busy && (
            <div className="space-y-2 py-2" aria-live="polite">
              <div className="h-14 w-full animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-14 w-full animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-14 w-3/4 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <span className="min-w-0 flex-1 [&:lang(kn)]:leading-[1.4]">{errorMsg}</span>
              <button
                type="button"
                onClick={() => {
                  if (tab === 'text') void handleTextParse();
                  else if (lastFileRef.current) void handlePhotoUpload(lastFileRef.current);
                  else setErrorMsg(null);
                }}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-300 px-3 font-semibold dark:border-rose-700"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('retryBtn')}</span>
              </button>
            </div>
          )}

          {emptyParsed && !busy && (
            <div className="rounded-2xl border border-line bg-surface-subtle p-4 text-center text-xs text-muted [&:lang(kn)]:leading-[1.4]">
              {t('emptySlipState')}
            </div>
          )}

          {cartAddedMsg && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              {cartAddedMsg}
            </div>
          )}

          {/* Green / Yellow / Red Review List */}
          {matches.length > 0 && !busy && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-ink tabular-nums [&:lang(kn)]:leading-[1.4]">
                  {t('reviewHeading', { matched: matchedRows.length, total: matches.length })}
                </p>
                {wasCached && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                    {t('cachedBadge')}
                  </span>
                )}
              </div>

              {matches.map((row) => {
                const bandCls =
                  row.confidence === 'green'
                    ? 'border-emerald-300/80 bg-emerald-50/50 dark:border-emerald-800/60 dark:bg-emerald-950/25'
                    : row.confidence === 'yellow'
                      ? 'border-amber-300/90 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/25'
                      : 'border-rose-300/80 bg-rose-50/50 dark:border-rose-800/60 dark:bg-rose-950/25';

                const badgeCls =
                  row.confidence === 'green'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200'
                    : row.confidence === 'yellow'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200';

                return (
                  <div key={row.id} className={`space-y-2 rounded-2xl border p-3 ${bandCls}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] text-muted [&:lang(kn)]:leading-[1.4]">
                          {row.rawText}
                        </p>
                        {row.selectedItem ? (
                          <p className="mt-0.5 text-xs font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                            {(isKn ? row.selectedItem.nameKn : row.selectedItem.nameEn) ||
                              row.selectedItem.nameEn}
                          </p>
                        ) : (
                          <p className="mt-0.5 text-xs font-semibold text-rose-800 dark:text-rose-200 [&:lang(kn)]:leading-[1.4]">
                            {t('notFoundLabel')}
                          </p>
                        )}
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                        {row.confidence === 'green'
                          ? t('badgeGreen')
                          : row.confidence === 'yellow'
                            ? t('badgeYellow')
                            : t('badgeRed')}
                      </span>
                    </div>

                    {row.selectedItem && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink tabular-nums">
                          {formatInr(row.selectedItem.sellingPrice)} × {row.qty} ={' '}
                          {formatInr(row.selectedItem.sellingPrice * row.qty)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateRowQty(row.id, -1)}
                            aria-label={t('decreaseQtyLabel')}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-ink"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold text-ink tabular-nums">
                            {row.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateRowQty(row.id, 1)}
                            aria-label={t('increaseQtyLabel')}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-ink"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => selectRowItem(row.id, null)}
                            aria-label={t('skipRowBtn')}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-muted"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Yellow 1-tap swap alternatives */}
                    {row.confidence === 'yellow' && row.alternatives.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {row.alternatives.map((alt) => {
                          const active = row.selectedItem?.id === alt.id;
                          return (
                            <button
                              key={alt.id}
                              type="button"
                              onClick={() => selectRowItem(row.id, alt)}
                              className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold transition ${
                                active
                                  ? 'border-brand bg-brand text-white'
                                  : 'border-line bg-surface text-ink'
                              }`}
                            >
                              {(isKn ? alt.nameKn : alt.nameEn) || alt.nameEn} ·{' '}
                              <span className="tabular-nums">{formatInr(alt.sellingPrice)}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Red quick-pick trigger */}
                    {!row.selectedItem && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPickingRowId(pickingRowId === row.id ? null : row.id);
                            setPickerQuery(row.normalizedName);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink"
                        >
                          <Search className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('pickFromShelfBtn')}</span>
                        </button>
                        {pickingRowId === row.id && (
                          <div className="space-y-2 rounded-xl border border-line bg-surface p-2">
                            <input
                              type="search"
                              value={pickerQuery}
                              onChange={(e) => setPickerQuery(e.target.value)}
                              placeholder={t('searchShelfPlaceholder')}
                              className="hd-field min-h-[44px] w-full px-3 text-xs"
                            />
                            <div className="max-h-40 space-y-1 overflow-y-auto">
                              {pickerResults.map((cand) => (
                                <button
                                  key={cand.id}
                                  type="button"
                                  onClick={() => selectRowItem(row.id, cand)}
                                  className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-xs text-ink hover:bg-surface-subtle"
                                >
                                  <span className="min-w-0 flex-1 truncate [&:lang(kn)]:leading-[1.4]">
                                    {(isKn ? cand.nameKn : cand.nameEn) || cand.nameEn} ({cand.unit})
                                  </span>
                                  <span className="shrink-0 font-semibold tabular-nums">
                                    {formatInr(cand.sellingPrice)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        {matches.length > 0 && (
          <div className="shrink-0 border-t border-line bg-surface px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-muted">{t('estimatedSubtotalLabel')}</p>
                <p className="text-sm font-bold text-ink tabular-nums">
                  {formatInr(estimatedSubtotal)}
                </p>
              </div>
              {role === 'buyer' ? (
                <button
                  type="button"
                  disabled={matchedRows.length === 0}
                  onClick={handleAddAllToCart}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-45"
                >
                  <ShoppingCart className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span className="tabular-nums">
                    {t('addMatchedBtn', { count: matchedRows.length })}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={matchedRows.length === 0}
                  onClick={() => void handleCopySummary()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-45"
                >
                  {summaryCopied ? (
                    <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4 text-accent" aria-hidden="true" />
                  )}
                  <span>{summaryCopied ? t('summaryCopiedBtn') : t('copySummaryBtn')}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
