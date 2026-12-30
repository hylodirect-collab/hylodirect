'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CloudOff,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Undo2,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';
import { resolveEffectivePlan } from '@/lib/plans/entitlements';
import {
  parseVoiceCommand,
  type ParsedVoiceCommand,
  type VoiceLangCode,
  type VoiceShelfItem,
} from '@/lib/voice/command-parser';
import {
  enqueueOfflineStockUpdate,
  listOfflineStockUpdates,
  removeOfflineStockUpdate,
  type OfflineStockPatch,
} from '@/lib/voice/offline-queue';
import type { StoreProfile } from '@/types/catalog';
import type { StoreItem } from '@/types/inventory';

interface SpeechRecognitionAlt {
  transcript?: string;
}
interface SpeechRecognitionRes {
  0?: SpeechRecognitionAlt;
}
interface SpeechRecognitionEv {
  results?: ArrayLike<SpeechRecognitionRes>;
}
interface SpeechRecognitionErr {
  error?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEv) => void) | null;
  onerror: ((e: SpeechRecognitionErr) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface UndoState {
  storeItemId: string;
  label: string;
  diffText: string;
  prevPatch: OfflineStockPatch;
  secondsLeft: number;
}

interface VoiceInventoryBarProps {
  store: StoreProfile;
  items: StoreItem[];
  onSearchQuery: (query: string) => void;
  onItemPatched: (storeItemId: string, patch: OfflineStockPatch) => void;
  onItemDeleted?: (storeItemId: string) => void;
}

const LANG_OPTIONS: ReadonlyArray<{ code: VoiceLangCode; label: string }> = [
  { code: 'kn-IN', label: 'KN' },
  { code: 'en-IN', label: 'EN' },
  { code: 'hi-IN', label: 'HI' },
];

export function VoiceInventoryBar({
  store,
  items,
  onSearchQuery,
  onItemPatched,
  onItemDeleted,
}: VoiceInventoryBarProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const t = useTranslations('voiceInventory');

  const planTier = useMemo(() => resolveEffectivePlan(store), [store]);
  const canMutateByVoice = planTier === 'GROWTH' || planTier === 'POWER';

  const [panelOpen, setPanelOpen] = useState(false);
  const [speechSupported, setSpeechSupported] = useState<boolean>(true);
  const [lang, setLang] = useState<VoiceLangCode>(isKn ? 'kn-IN' : 'en-IN');
  const [listening, setListening] = useState(false);
  const [commandText, setCommandText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [preview, setPreview] = useState<ParsedVoiceCommand | null>(null);
  const [extraConfirmed, setExtraConfirmed] = useState(false);
  const [noMatchMsg, setNoMatchMsg] = useState<string | null>(null);
  const [upgradeHint, setUpgradeHint] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offlineCount, setOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [undoState, setUndoState] = useState<UndoState | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const shelfItems = useMemo<VoiceShelfItem[]>(
    () =>
      items
        .filter((i) => i.isDeleted !== true)
        .map((i) => ({
          id: i.id,
          nameEn: i.name?.en || '',
          nameKn: i.name?.kn || i.name?.en || '',
          brand: i.brand || '',
          unit: i.unit || '',
          sellingPrice: Number(i.sellingPrice) || 0,
          mrp: Number(i.mrp) || Number(i.sellingPrice) || 0,
          stockQty: typeof i.stockQty === 'number' ? i.stockQty : i.isAvailable ? 25 : 0,
          isAvailable: i.isAvailable !== false,
        })),
    [items]
  );

  const refreshOfflineCount = useCallback(async () => {
    const queued = await listOfflineStockUpdates(store.id);
    setOfflineCount(queued.length);
  }, [store.id]);

  const flushOfflineQueue = useCallback(async () => {
    const queued = await listOfflineStockUpdates(store.id);
    if (queued.length === 0) {
      setOfflineCount(0);
      return;
    }
    setSyncingOffline(true);
    try {
      for (const entry of queued) {
        try {
          const res = await apiFetch('/api/v1/vendor/inventory', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              storeItemId: entry.storeItemId,
              ...entry.patch,
            }),
          });
          if (res.ok || res.status === 404) {
            await removeOfflineStockUpdate(entry.id);
            if (res.ok) onItemPatched(entry.storeItemId, entry.patch);
          } else {
            break;
          }
        } catch {
          break;
        }
      }
    } finally {
      setSyncingOffline(false);
      await refreshOfflineCount();
    }
  }, [onItemPatched, refreshOfflineCount, store.id]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setSpeechSupported(Boolean(getSpeechCtor()));
    });
    void listOfflineStockUpdates(store.id).then((queued) => {
      if (active) setOfflineCount(queued.length);
    });

    const onOnline = () => {
      void flushOfflineQueue();
    };
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (undoTimerRef.current) window.clearInterval(undoTimerRef.current);
    };
  }, [flushOfflineQueue, store.id]);

  const startUndoCountdown = useCallback((next: Omit<UndoState, 'secondsLeft'>) => {
    if (undoTimerRef.current) window.clearInterval(undoTimerRef.current);
    setUndoState({ ...next, secondsLeft: 5 });
    undoTimerRef.current = window.setInterval(() => {
      setUndoState((prev) => {
        if (!prev) {
          if (undoTimerRef.current) window.clearInterval(undoTimerRef.current);
          return null;
        }
        if (prev.secondsLeft <= 1) {
          if (undoTimerRef.current) window.clearInterval(undoTimerRef.current);
          return null;
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
  }, []);

  const evaluateTranscript = useCallback(
    async (transcript: string) => {
      const clean = transcript.trim();
      if (!clean) return;
      setCommandText(clean);
      setPreview(null);
      setExtraConfirmed(false);
      setNoMatchMsg(null);
      setUpgradeHint(false);
      setErrorMsg(null);
      setParsing(true);

      try {
        let parsed = parseVoiceCommand(clean, shelfItems);

        // Optional AI fallback strictly when deterministic parse is ambiguous for mutation intents
        if (parsed.intent !== 'search' && parsed.ambiguous && canMutateByVoice) {
          try {
            const res = await apiFetch('/api/v1/vendor/ai/parse-voice', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ transcript: clean }),
            });
            if (res.ok) {
              const json = (await res.json()) as {
                aiUnavailable?: boolean;
                parsed?: {
                  intent?: 'search' | 'set_stock' | 'set_price' | 'delete';
                  productQuery?: string;
                  newIsAvailable?: boolean;
                  newPrice?: number;
                } | null;
              };
              if (!json.aiUnavailable && json.parsed?.productQuery) {
                const reParsed = parseVoiceCommand(
                  `${json.parsed.productQuery} ${
                    json.parsed.intent === 'set_stock'
                      ? json.parsed.newIsAvailable
                        ? 'in stock'
                        : 'out of stock'
                      : json.parsed.intent === 'set_price' && json.parsed.newPrice
                        ? `price ${json.parsed.newPrice}`
                        : json.parsed.intent === 'delete'
                          ? 'delete'
                          : ''
                  }`,
                  shelfItems
                );
                if (reParsed.matchedItem) parsed = { ...reParsed, rawTranscript: clean };
              }
            }
          } catch {
            // fail soft to deterministic parse
          }
        }

        if (parsed.intent === 'search') {
          onSearchQuery(parsed.normalizedQuery || clean);
          return;
        }

        if (!canMutateByVoice) {
          setUpgradeHint(true);
          return;
        }

        if (!parsed.matchedItem) {
          setNoMatchMsg(t('noMatchMessage', { query: parsed.normalizedQuery || clean }));
          return;
        }

        setPreview(parsed);
      } finally {
        setParsing(false);
      }
    },
    [canMutateByVoice, onSearchQuery, shelfItems, t]
  );

  const toggleListening = () => {
    setPanelOpen(true);
    setErrorMsg(null);
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setSpeechSupported(false);
      return;
    }

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        setListening(false);
        if (transcript.trim()) {
          void evaluateTranscript(transcript);
        }
      };
      rec.onerror = () => {
        setListening(false);
        setErrorMsg(t('micError'));
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setSpeechSupported(false);
    }
  };

  const applyConfirmedCommand = async () => {
    if (!preview || !preview.matchedItem) return;
    if (preview.requiresExtraConfirm && !extraConfirmed) return;

    const item = preview.matchedItem;
    setApplying(true);
    setErrorMsg(null);

    try {
      if (preview.intent === 'delete') {
        const res = await apiFetch(
          `/api/v1/vendor/inventory?storeItemId=${encodeURIComponent(item.id)}`,
          { method: 'DELETE' }
        );
        if (!res.ok) {
          const json = (await res.json()) as { error?: string };
          throw new Error(json.error || t('applyError'));
        }
        onItemDeleted?.(item.id);
        setPreview(null);
        setCommandText('');
        return;
      }

      const patch: OfflineStockPatch =
        preview.intent === 'set_stock'
          ? {
              isAvailable: preview.newIsAvailable,
              stockQty: preview.newIsAvailable ? Math.max(10, item.stockQty) : 0,
            }
          : {
              sellingPrice: preview.newPrice,
              mrp: Math.max(item.mrp, preview.newPrice || item.sellingPrice),
            };

      const prevPatch: OfflineStockPatch =
        preview.intent === 'set_stock'
          ? { isAvailable: item.isAvailable, stockQty: item.stockQty }
          : { sellingPrice: item.sellingPrice, mrp: item.mrp };

      const diffText =
        preview.intent === 'set_stock'
          ? `${item.isAvailable ? t('inStockLabel') : t('outOfStockLabel')} -> ${
              preview.newIsAvailable ? t('inStockLabel') : t('outOfStockLabel')
            }`
          : `${formatInr(item.sellingPrice)} -> ${formatInr(preview.newPrice || item.sellingPrice)}`;

      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOffline) {
        await enqueueOfflineStockUpdate({
          storeId: store.id,
          storeItemId: item.id,
          itemNameEn: item.nameEn,
          itemNameKn: item.nameKn,
          patch,
          summary: diffText,
        });
        onItemPatched(item.id, patch);
        await refreshOfflineCount();
        setPreview(null);
        setCommandText('');
        return;
      }

      try {
        const res = await apiFetch('/api/v1/vendor/inventory', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storeItemId: item.id, ...patch }),
        });
        if (!res.ok) {
          const json = (await res.json()) as { error?: string };
          throw new Error(json.error || t('applyError'));
        }
        onItemPatched(item.id, patch);
        startUndoCountdown({
          storeItemId: item.id,
          label: (isKn ? item.nameKn : item.nameEn) || item.nameEn,
          diffText,
          prevPatch,
        });
        setPreview(null);
        setCommandText('');
      } catch (err) {
        // Queue cleanly on network failure
        if (err instanceof TypeError) {
          await enqueueOfflineStockUpdate({
            storeId: store.id,
            storeItemId: item.id,
            itemNameEn: item.nameEn,
            itemNameKn: item.nameKn,
            patch,
            summary: diffText,
          });
          onItemPatched(item.id, patch);
          await refreshOfflineCount();
          setPreview(null);
          setCommandText('');
        } else {
          setErrorMsg(err instanceof Error ? err.message : t('applyError'));
        }
      }
    } finally {
      setApplying(false);
    }
  };

  const handleUndo = async () => {
    if (!undoState) return;
    if (undoTimerRef.current) window.clearInterval(undoTimerRef.current);
    const snapshot = undoState;
    setUndoState(null);
    try {
      const res = await apiFetch('/api/v1/vendor/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeItemId: snapshot.storeItemId,
          ...snapshot.prevPatch,
        }),
      });
      if (res.ok) {
        onItemPatched(snapshot.storeItemId, snapshot.prevPatch);
      } else {
        setErrorMsg(t('undoError'));
      }
    } catch {
      setErrorMsg(t('undoError'));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={toggleListening}
          aria-pressed={listening}
          aria-label={listening ? t('stopListeningLabel') : t('micButtonLabel')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:min-h-9 ${
            listening
              ? 'border-rose-500 bg-rose-600 text-white'
              : 'border-line bg-surface text-brand hover:bg-surface-subtle dark:text-accent'
          }`}
        >
          {listening ? (
            <MicOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="[&:lang(kn)]:leading-[1.4]">
            {listening ? t('listeningLabel') : t('micShortLabel')}
          </span>
        </button>

        {offlineCount > 0 && (
          <div className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-2.5 text-[11px] font-semibold text-ink sm:min-h-9">
            <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-accent" aria-hidden="true" />
            <span className="tabular-nums [&:lang(kn)]:leading-[1.4]">
              {t('offlineQueuedBadge', { count: offlineCount })}
            </span>
            <button
              type="button"
              disabled={syncingOffline}
              onClick={() => void flushOfflineQueue()}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-brand px-2 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${syncingOffline ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{t('syncNowBtn')}</span>
            </button>
          </div>
        )}
      </div>

      {panelOpen && (
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  className={`min-h-[44px] min-w-[44px] rounded-xl border px-2 text-xs font-bold transition ${
                    lang === opt.code
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-surface-subtle text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setPanelOpen(false);
                setPreview(null);
                setNoMatchMsg(null);
                setUpgradeHint(false);
              }}
              aria-label={t('closePanelLabel')}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line text-muted"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!speechSupported && (
            <p className="text-[11px] text-muted [&:lang(kn)]:leading-[1.4]">
              {t('unsupportedBrowserHint')}
            </p>
          )}

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={commandText}
              onChange={(e) => setCommandText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void evaluateTranscript(commandText);
                }
              }}
              placeholder={t('commandPlaceholder')}
              className="hd-field min-h-[44px] min-w-0 flex-1 px-3 text-xs"
            />
            <button
              type="button"
              disabled={parsing || !commandText.trim()}
              onClick={() => void evaluateTranscript(commandText)}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50"
            >
              {parsing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <span>{t('parseBtn')}</span>
              )}
            </button>
          </div>

          {upgradeHint && (
            <div className="rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-xs text-ink [&:lang(kn)]:leading-[1.4]">
              {t('starterUpgradeHint')}
            </div>
          )}

          {noMatchMsg && (
            <div className="rounded-xl border border-line bg-surface-subtle px-3 py-2 text-xs text-muted [&:lang(kn)]:leading-[1.4]">
              {noMatchMsg}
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
                onClick={() => setErrorMsg(null)}
                className="min-h-[44px] rounded-lg border border-rose-300 px-2.5 text-xs font-semibold dark:border-rose-700"
              >
                {t('dismissBtn')}
              </button>
            </div>
          )}

          {/* Explicit EN + KN Preview Diff Card */}
          {preview && preview.matchedItem && (
            <div className="space-y-2 rounded-2xl border border-brand/30 bg-surface-subtle p-3 dark:border-accent/40">
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-brand dark:text-accent">
                  {t('previewTitle')}
                </p>
                <p className="text-xs font-bold text-ink">{preview.matchedItem.nameEn}</p>
                <p className="text-xs text-muted [&:lang(kn)]:leading-[1.4]">
                  {preview.matchedItem.nameKn}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink tabular-nums">
                {preview.intent === 'set_stock' && (
                  <span>
                    {preview.matchedItem.isAvailable ? t('inStockLabel') : t('outOfStockLabel')}{' '}
                    {'->'}{' '}
                    {preview.newIsAvailable ? t('inStockLabel') : t('outOfStockLabel')}
                  </span>
                )}
                {preview.intent === 'set_price' && (
                  <span>
                    {formatInr(preview.matchedItem.sellingPrice)} {'->'}{' '}
                    {formatInr(preview.newPrice || preview.matchedItem.sellingPrice)}
                    {preview.priceSwingPercent !== undefined && (
                      <span className="ml-2 text-muted">
                        ({preview.priceSwingPercent > 0 ? '+' : ''}
                        {preview.priceSwingPercent}%)
                      </span>
                    )}
                  </span>
                )}
                {preview.intent === 'delete' && (
                  <span className="text-rose-700 dark:text-rose-300">{t('deleteDiffLabel')}</span>
                )}
              </div>

              {preview.requiresExtraConfirm && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="font-semibold [&:lang(kn)]:leading-[1.4]">
                      {preview.intent === 'delete'
                        ? t('deleteConfirmWarning')
                        : t('swingConfirmWarning', {
                            pct: Math.abs(preview.priceSwingPercent || 0),
                          })}
                    </p>
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={extraConfirmed}
                        onChange={(e) => setExtraConfirmed(e.target.checked)}
                        className="h-4 w-4 accent-rose-600"
                      />
                      <span className="[&:lang(kn)]:leading-[1.4]">{t('extraConfirmCheckbox')}</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setExtraConfirmed(false);
                  }}
                  className="min-h-[44px] rounded-xl border border-line bg-surface text-xs font-semibold text-ink"
                >
                  {t('cancelBtn')}
                </button>
                <button
                  type="button"
                  disabled={applying || (preview.requiresExtraConfirm && !extraConfirmed)}
                  onClick={() => void applyConfirmedCommand()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand text-xs font-semibold text-white disabled:opacity-45"
                >
                  <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>{applying ? t('applyingBtn') : t('confirmBtn')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5-second Undo Toast */}
      {undoState && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl border border-line bg-brand px-3.5 py-2.5 text-xs text-white shadow-md"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold [&:lang(kn)]:leading-[1.4]">{undoState.label}</p>
            <p className="text-[11px] text-white/85 tabular-nums">{undoState.diffText}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleUndo()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-xs font-bold text-white tabular-nums transition hover:bg-white/25"
          >
            <Undo2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>{t('undoBtn', { seconds: undoState.secondsLeft })}</span>
          </button>
        </div>
      )}
    </div>
  );
}
