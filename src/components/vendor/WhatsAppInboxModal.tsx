'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Loader2,
  MessageSquareText,
  Mic,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';
import { compressImageForStudioUpload } from '@/lib/media/client-compress';
import { resolveEffectivePlan } from '@/lib/plans/entitlements';
import type { ParchiMatchedLine } from '@/lib/orders/parchi-parser';
import { normalizeVoiceTranscript } from '@/lib/voice/command-parser';
import type { StoreProfile } from '@/types/catalog';

interface DraftItem {
  storeItemId: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

interface DraftSummary {
  id: string;
  orderNumber: string;
  status: 'DRAFT_AWAITING_CONFIRM' | 'BUYER_CONFIRMED' | 'SELLER_ACCEPTED' | 'CANCELLED';
  fulfillmentMode: 'SELF_PICKUP' | 'STORE_DELIVERY';
  customerLabel: string;
  items: DraftItem[];
  grandTotal: number;
  confirmPath: string;
  createdAt: string;
}

interface WhatsAppInboxModalProps {
  open: boolean;
  onClose: () => void;
  store: StoreProfile;
}

export function WhatsAppInboxModal({
  open,
  onClose,
  store,
}: WhatsAppInboxModalProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const t = useTranslations('whatsappInbox');
  const tParchi = useTranslations('parchi');

  const planTier = useMemo(() => resolveEffectivePlan(store), [store]);
  const isAllowed = planTier === 'GROWTH' || planTier === 'POWER';

  const [view, setView] = useState<'inbox' | 'new'>('inbox');
  const [inputTab, setInputTab] = useState<'text' | 'image' | 'voice'>('text');
  const [rawText, setRawText] = useState('');
  const [customerLabel, setCustomerLabel] = useState('');
  const [fulfillmentMode, setFulfillmentMode] = useState<'SELF_PICKUP' | 'STORE_DELIVERY'>(
    'SELF_PICKUP'
  );

  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [loadingDrafts, setLoadingDrafts] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [audioUnavailable, setAudioUnavailable] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [matches, setMatches] = useState<ParchiMatchedLine[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyDraftId, setBusyDraftId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const loadDrafts = useCallback(async () => {
    setLoadingDrafts(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/whatsapp-inbox/drafts');
      const json = (await res.json()) as {
        error?: string;
        drafts?: DraftSummary[];
      };
      if (!res.ok) throw new Error(json.error || t('loadDraftsError'));
      setDrafts(Array.isArray(json.drafts) ? json.drafts : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('loadDraftsError'));
    } finally {
      setLoadingDrafts(false);
    }
  }, [t]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void apiFetch('/api/v1/vendor/whatsapp-inbox/drafts')
      .then(async (res) => {
        if (!res.ok || !active) return;
        const json = (await res.json()) as { drafts?: DraftSummary[] };
        if (active) setDrafts(Array.isArray(json.drafts) ? json.drafts : []);
      })
      .catch(() => {
        // fail soft on initial load
      });
    return () => {
      active = false;
    };
  }, [open]);

  const matchedRows = useMemo(() => matches.filter((m) => m.selectedItem), [matches]);
  const draftTotal = useMemo(
    () =>
      matchedRows.reduce(
        (sum, r) => sum + (r.selectedItem ? r.selectedItem.sellingPrice * r.qty : 0),
        0
      ),
    [matchedRows]
  );

  if (!open) return null;

  const parseTextMessage = async (textToParse: string) => {
    const clean = textToParse.trim();
    if (!clean) {
      setErrorMsg(t('textRequiredError'));
      return;
    }
    setParsing(true);
    setErrorMsg(null);
    try {
      // Reuse US-25 phonetic normalization + US-24 deterministic text parser endpoint (Rs.0 AI cost)
      const normalized = clean
        .split(/\r?\n/)
        .map((line) => normalizeVoiceTranscript(line))
        .join('\n');
      const res = await apiFetch('/api/v1/parchi/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId: store.id, mode: 'text', text: normalized }),
      });
      const json = (await res.json()) as {
        error?: string;
        matches?: ParchiMatchedLine[];
      };
      if (!res.ok) throw new Error(json.error || t('parseError'));
      setMatches(Array.isArray(json.matches) ? json.matches : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('parseError'));
    } finally {
      setParsing(false);
    }
  };

  const handleImageUpload = async (file: File) => {
    setParsing(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageForStudioUpload(file, 1200, 0.82);
      const form = new FormData();
      form.append('storeId', store.id);
      form.append('file', compressed);
      const res = await apiFetch('/api/v1/parchi/parse', {
        method: 'POST',
        body: form,
      });
      const json = (await res.json()) as {
        error?: string;
        aiUnavailable?: boolean;
        matches?: ParchiMatchedLine[];
      };
      if (json.aiUnavailable) {
        setErrorMsg(t('imageAiUnavailable'));
        return;
      }
      if (!res.ok) throw new Error(json.error || t('parseError'));
      setMatches(Array.isArray(json.matches) ? json.matches : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('parseError'));
    } finally {
      setParsing(false);
    }
  };

  const handleAudioUpload = async (file: File) => {
    setParsing(true);
    setErrorMsg(null);
    setAudioUnavailable(false);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch('/api/v1/vendor/whatsapp-inbox/transcribe', {
        method: 'POST',
        body: form,
      });
      const json = (await res.json()) as {
        aiUnavailable?: boolean;
        transcript?: string;
      };
      if (json.aiUnavailable || !json.transcript) {
        setAudioUnavailable(true);
        return;
      }
      setRawText(json.transcript);
      setInputTab('text');
      await parseTextMessage(json.transcript);
    } catch {
      setAudioUnavailable(true);
    } finally {
      setParsing(false);
    }
  };

  const handleCreateDraft = async () => {
    if (matchedRows.length === 0) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/whatsapp-inbox/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerLabel: customerLabel.trim(),
          fulfillmentMode,
          locale,
          items: matchedRows.map((row) => ({
            storeItemId: row.selectedItem!.id,
            qty: row.qty,
          })),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        draft?: DraftSummary;
      };
      if (!res.ok || !json.draft) {
        throw new Error(json.error || t('createDraftError'));
      }
      setDrafts((prev) => [json.draft!, ...prev]);
      setMatches([]);
      setRawText('');
      setCustomerLabel('');
      setView('inbox');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('createDraftError'));
    } finally {
      setCreating(false);
    }
  };

  const handleDraftAction = async (draftId: string, action: 'accept' | 'cancel') => {
    setBusyDraftId(draftId);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/whatsapp-inbox/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draftId, action }),
      });
      const json = (await res.json()) as {
        error?: string;
        status?: DraftSummary['status'];
      };
      if (!res.ok || !json.status) {
        throw new Error(json.error || t('updateDraftError'));
      }
      setDrafts((prev) =>
        prev.map((d) => (d.id === draftId ? { ...d, status: json.status! } : d))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('updateDraftError'));
    } finally {
      setBusyDraftId(null);
    }
  };

  const copyWhatsAppReply = async (draft: DraftSummary) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const fullUrl = `${origin}${draft.confirmPath}`;
    const storeName = (isKn ? store.name?.kn : store.name?.en) || store.name?.en || 'Store';
    const message = isKn
      ? `${storeName} - ನಿಮ್ಮ ಆರ್ಡರ್ ${draft.orderNumber} (${formatInr(draft.grandTotal)}) ಸಿದ್ಧವಾಗಿದೆ. ಪರಿಶೀಲಿಸಿ ದೃಢೀಕರಿಸಲು ಇಲ್ಲಿ ಕ್ಲಿಕ್ ಮಾಡಿ:\n${fullUrl}`
      : `${storeName} - Your draft order ${draft.orderNumber} (${formatInr(draft.grandTotal)}) is ready. Review and confirm here (no app needed):\n${fullUrl}`;
    try {
      await navigator.clipboard.writeText(message);
      setCopiedId(draft.id);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      setErrorMsg(t('clipboardError'));
    }
  };

  const statusLabel = (status: DraftSummary['status']) => {
    if (status === 'SELLER_ACCEPTED') return t('statusAccepted');
    if (status === 'BUYER_CONFIRMED') return t('statusConfirmed');
    if (status === 'CANCELLED') return t('statusCancelled');
    return t('statusAwaiting');
  };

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
              <MessageSquareText className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <h2 className="truncate text-sm font-bold [&:lang(kn)]:leading-[1.4]">
                {t('modalTitle')}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-white/85 [&:lang(kn)]:leading-[1.4]">
              {t('modalSubtitle')}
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

        {/* Toggle */}
        <div className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-line bg-surface-subtle px-4 py-2.5">
          <button
            type="button"
            onClick={() => setView('inbox')}
            className={`min-h-[44px] rounded-xl text-xs font-semibold tabular-nums ${
              view === 'inbox'
                ? 'bg-brand text-white'
                : 'border border-line bg-surface text-ink'
            }`}
          >
            {t('inboxTab', { count: drafts.length })}
          </button>
          <button
            type="button"
            onClick={() => setView('new')}
            className={`min-h-[44px] rounded-xl text-xs font-semibold ${
              view === 'new'
                ? 'bg-brand text-white'
                : 'border border-line bg-surface text-ink'
            }`}
          >
            {t('newDraftTab')}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 pb-8">
          {!isAllowed && (
            <div className="rounded-2xl border border-accent/50 bg-accent-soft p-3 text-xs text-ink [&:lang(kn)]:leading-[1.4]">
              {t('starterUpgradeHint')}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <span className="min-w-0 flex-1 [&:lang(kn)]:leading-[1.4]">{errorMsg}</span>
              <button
                type="button"
                onClick={() => void loadDrafts()}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-300 px-3 font-semibold dark:border-rose-700"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('retryBtn')}</span>
              </button>
            </div>
          )}

          {view === 'inbox' ? (
            loadingDrafts ? (
              <div className="space-y-2">
                <div className="h-20 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
                <div className="h-20 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
              </div>
            ) : drafts.length === 0 ? (
              <div className="rounded-2xl border border-line bg-surface-subtle p-6 text-center text-xs text-muted [&:lang(kn)]:leading-[1.4]">
                {t('emptyInboxState')}
              </div>
            ) : (
              <div className="space-y-2.5">
                {drafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="space-y-2 rounded-2xl border border-line bg-surface-subtle p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink tabular-nums">
                          {draft.orderNumber}
                          {draft.customerLabel ? ` · ${draft.customerLabel}` : ''}
                        </p>
                        <p className="text-[11px] text-muted tabular-nums">
                          {draft.items.length} {t('itemsLabel')} · {formatInr(draft.grandTotal)} ·{' '}
                          {draft.fulfillmentMode === 'STORE_DELIVERY'
                            ? t('deliveryMode')
                            : t('pickupMode')}
                        </p>
                      </div>
                      <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[10px] font-bold text-ink">
                        {statusLabel(draft.status)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void copyWhatsAppReply(draft)}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white"
                      >
                        {copiedId === draft.id ? (
                          <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                        ) : (
                          <Copy className="h-4 w-4 text-accent" aria-hidden="true" />
                        )}
                        <span>
                          {copiedId === draft.id ? t('replyCopiedBtn') : t('copyReplyBtn')}
                        </span>
                      </button>
                      {draft.status !== 'SELLER_ACCEPTED' && draft.status !== 'CANCELLED' && (
                        <button
                          type="button"
                          disabled={busyDraftId === draft.id}
                          onClick={() => void handleDraftAction(draft.id, 'accept')}
                          className="min-h-[44px] rounded-xl border border-emerald-400/70 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                        >
                          {t('acceptOrderBtn')}
                        </button>
                      )}
                      {draft.status !== 'CANCELLED' && (
                        <button
                          type="button"
                          disabled={busyDraftId === draft.id}
                          onClick={() => void handleDraftAction(draft.id, 'cancel')}
                          className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-muted"
                        >
                          {t('cancelDraftBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-3">
              {/* Input Source Tabs */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setInputTab('text')}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                    inputTab === 'text'
                      ? 'border-brand bg-brand/10 text-brand dark:border-accent dark:text-accent'
                      : 'border-line bg-surface text-muted'
                  }`}
                >
                  {t('tabText')}
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('image')}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                    inputTab === 'image'
                      ? 'border-brand bg-brand/10 text-brand dark:border-accent dark:text-accent'
                      : 'border-line bg-surface text-muted'
                  }`}
                >
                  {t('tabImage')}
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('voice')}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                    inputTab === 'voice'
                      ? 'border-brand bg-brand/10 text-brand dark:border-accent dark:text-accent'
                      : 'border-line bg-surface text-muted'
                  }`}
                >
                  {t('tabVoice')}
                </button>
              </div>

              {inputTab === 'text' && (
                <div className="space-y-2">
                  <textarea
                    rows={4}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder={t('textPlaceholder')}
                    className="hd-field w-full rounded-2xl p-3 text-sm"
                  />
                  <button
                    type="button"
                    disabled={parsing || !rawText.trim()}
                    onClick={() => void parseTextMessage(rawText)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {parsing ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                    )}
                    <span>{t('parseBtn')}</span>
                  </button>
                </div>
              )}

              {inputTab === 'image' && (
                <div>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImageUpload(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => imageInputRef.current?.click()}
                    className="flex min-h-[84px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-brand/35 bg-surface-subtle p-4 text-xs font-semibold text-ink dark:border-accent/40"
                  >
                    <Camera className="h-5 w-5 text-brand dark:text-accent" aria-hidden="true" />
                    <span>{t('uploadImageBtn')}</span>
                  </button>
                </div>
              )}

              {inputTab === 'voice' && (
                <div className="space-y-2">
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.ogg,.m4a,.mp3"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAudioUpload(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => audioInputRef.current?.click()}
                    className="flex min-h-[84px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-brand/35 bg-surface-subtle p-4 text-xs font-semibold text-ink dark:border-accent/40"
                  >
                    <Mic className="h-5 w-5 text-brand dark:text-accent" aria-hidden="true" />
                    <span>{t('uploadAudioBtn')}</span>
                  </button>
                  {audioUnavailable && (
                    <div className="rounded-xl border border-accent/50 bg-accent-soft px-3 py-2 text-xs text-ink [&:lang(kn)]:leading-[1.4]">
                      {t('audioUnavailableHint')}
                    </div>
                  )}
                </div>
              )}

              {parsing && (
                <div className="space-y-2">
                  <div className="h-12 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
                  <div className="h-12 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
                </div>
              )}

              {matches.length > 0 && !parsing && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={customerLabel}
                      onChange={(e) => setCustomerLabel(e.target.value)}
                      placeholder={t('customerLabelPlaceholder')}
                      className="hd-field min-h-[44px] px-3 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setFulfillmentMode('SELF_PICKUP')}
                        className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                          fulfillmentMode === 'SELF_PICKUP'
                            ? 'border-brand bg-brand text-white'
                            : 'border-line bg-surface text-ink'
                        }`}
                      >
                        {t('pickupMode')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFulfillmentMode('STORE_DELIVERY')}
                        className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                          fulfillmentMode === 'STORE_DELIVERY'
                            ? 'border-brand bg-brand text-white'
                            : 'border-line bg-surface text-ink'
                        }`}
                      >
                        {t('deliveryMode')}
                      </button>
                    </div>
                  </div>

                  {matches.map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink [&:lang(kn)]:leading-[1.4]">
                          {row.selectedItem
                            ? (isKn ? row.selectedItem.nameKn : row.selectedItem.nameEn) ||
                              row.selectedItem.nameEn
                            : row.normalizedName}
                        </p>
                        <p className="text-[11px] text-muted tabular-nums">
                          {row.selectedItem
                            ? formatInr(row.selectedItem.sellingPrice * row.qty)
                            : tParchi('notFoundLabel')}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          row.confidence === 'green'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                            : row.confidence === 'yellow'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                        }`}
                      >
                        {row.confidence === 'green'
                          ? tParchi('badgeGreen')
                          : row.confidence === 'yellow'
                            ? tParchi('badgeYellow')
                            : tParchi('badgeRed')}
                      </span>
                      {row.selectedItem && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setMatches((prev) =>
                                prev.map((m) =>
                                  m.id === row.id ? { ...m, qty: Math.max(1, m.qty - 1) } : m
                                )
                              )
                            }
                            aria-label={tParchi('decreaseQtyLabel')}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="w-6 text-center font-bold tabular-nums">{row.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setMatches((prev) =>
                                prev.map((m) =>
                                  m.id === row.id ? { ...m, qty: Math.min(99, m.qty + 1) } : m
                                )
                              )
                            }
                            aria-label={tParchi('increaseQtyLabel')}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  <button
                    type="button"
                    disabled={!isAllowed || creating || matchedRows.length === 0}
                    onClick={() => void handleCreateDraft()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white tabular-nums disabled:opacity-45"
                  >
                    {creating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>
                      {t('createDraftBtn', {
                        count: matchedRows.length,
                        total: formatInr(draftTotal),
                      })}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
