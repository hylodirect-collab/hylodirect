'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  CheckCircle2,
  Clock3,
  ExternalLink,
  Search,
  Sparkles,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import {
  formatMarketplacesBadge,
  getEnabledPriceCompareMarketplaces,
} from '@/lib/priceCompare/marketplaces';
import { buildFallbackQuotes } from '@/lib/priceCompare/provider';
import type { ComparePriceResponse, PlatformQuote } from '@/types/priceComparison';

export interface ComparePriceDrawerProps {
  open: boolean;
  onClose: () => void;
  itemId: string;
  productName: string;
  displayName?: string;
  comparisonQuery?: string;
  localPrice: number;
  localMrp?: number;
  unit?: string;
  storeName?: string;
}

type ComparePricePayload = ComparePriceResponse & { fetchedAt?: string };

const DEFAULT_BADGE_STYLE = {
  abbr: 'MK',
  bg: 'bg-slate-100 dark:bg-slate-800',
  text: 'text-slate-700 dark:text-slate-200',
  border: 'border-slate-200 dark:border-slate-700',
};

const PLATFORM_BADGE_STYLES: Record<
  string,
  { abbr: string; bg: string; text: string; border: string }
> = {
  amazon: {
    abbr: 'AZ',
    bg: 'bg-amber-50 dark:bg-amber-950/40',
    text: 'text-amber-900 dark:text-amber-200',
    border: 'border-amber-200 dark:border-amber-800/60',
  },
  flipkart: {
    abbr: 'FK',
    bg: 'bg-blue-50 dark:bg-blue-950/45',
    text: 'text-[#1E3A8A] dark:text-blue-300',
    border: 'border-blue-200 dark:border-blue-800/60',
  },
  meesho: {
    abbr: 'MS',
    bg: 'bg-fuchsia-50 dark:bg-fuchsia-950/45',
    text: 'text-fuchsia-900 dark:text-fuchsia-200',
    border: 'border-fuchsia-200 dark:border-fuchsia-800/60',
  },
  bigbasket: {
    abbr: 'BB',
    bg: 'bg-emerald-50 dark:bg-emerald-950/45',
    text: 'text-emerald-900 dark:text-emerald-200',
    border: 'border-emerald-200 dark:border-emerald-800/60',
  },
  blinkit: {
    abbr: 'BL',
    bg: 'bg-yellow-50 dark:bg-yellow-950/45',
    text: 'text-yellow-900 dark:text-yellow-200',
    border: 'border-yellow-200 dark:border-yellow-800/60',
  },
  jiomart: {
    abbr: 'JM',
    bg: 'bg-sky-50 dark:bg-sky-950/45',
    text: 'text-sky-900 dark:text-sky-200',
    border: 'border-sky-200 dark:border-sky-800/60',
  },
};

function formatPriceNumber(value: number): string {
  return Number.isInteger(value)
    ? value.toLocaleString('en-IN')
    : value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatCheckedDate(iso: string | undefined, locale: 'en' | 'kn'): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  try {
    return new Intl.DateTimeFormat(locale === 'kn' ? 'kn-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function ComparePriceDrawer({
  open,
  onClose,
  itemId,
  productName,
  displayName,
  comparisonQuery,
  localPrice,
  localMrp,
  unit,
  storeName,
}: ComparePriceDrawerProps) {
  const t = useTranslations('priceComparison');
  const locale = useLocale() as 'en' | 'kn';
  const { config } = usePublicConfig();
  const enabledMarketplaces = useMemo(
    () => getEnabledPriceCompareMarketplaces(config.priceCompareMarketplaces),
    [config.priceCompareMarketplaces]
  );
  const badgeLabel = useMemo(
    () => formatMarketplacesBadge(enabledMarketplaces),
    [enabledMarketplaces]
  );

  const effectiveQuery = useMemo(
    () => (comparisonQuery || productName).trim() || itemId,
    [comparisonQuery, productName, itemId]
  );
  const requestKey = `${itemId}::${effectiveQuery}`;

  // Memoize fetched payloads by (itemId, query) so reopening never triggers duplicate calls
  const [cacheByKey, setCacheByKey] = useState<Record<string, ComparePricePayload>>({});

  const cachedResult = cacheByKey[requestKey] ?? null;
  const isLoading = open && !cachedResult;

  useEffect(() => {
    if (!open || cachedResult) return;

    let cancelled = false;
    const controller = new AbortController();

    const params = new URLSearchParams({
      itemId,
      query: effectiveQuery,
    });

    fetch(`/api/compare-price?${params.toString()}`, {
      method: 'GET',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as ComparePricePayload;
      })
      .then((data) => {
        if (cancelled) return;
        const normalized: ComparePricePayload =
          data && Array.isArray(data.quotes) && data.quotes.length > 0
            ? data
            : {
                itemId,
                query: effectiveQuery,
                quotes: buildFallbackQuotes(effectiveQuery, enabledMarketplaces),
                fallbackOnly: true,
                source: 'fallback',
              };
        setCacheByKey((prev) => ({ ...prev, [requestKey]: normalized }));
      })
      .catch(() => {
        if (cancelled) return;
        // Graceful zero-crash fallback with direct marketplace search links
        setCacheByKey((prev) => ({
          ...prev,
          [requestKey]: {
            itemId,
            query: effectiveQuery,
            quotes: buildFallbackQuotes(effectiveQuery, enabledMarketplaces),
            fallbackOnly: true,
            source: 'fallback',
          },
        }));
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, cachedResult, requestKey, itemId, effectiveQuery, enabledMarketplaces]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const quotes = useMemo(() => {
    const baseFallbacks = buildFallbackQuotes(
      cachedResult?.query || effectiveQuery,
      enabledMarketplaces
    );
    const byPlatform = new Map<string, PlatformQuote>();
    for (const fb of baseFallbacks) {
      byPlatform.set(fb.platform, fb);
    }
    for (const q of cachedResult?.quotes || []) {
      if (byPlatform.has(q.platform)) {
        byPlatform.set(q.platform, { ...q, label: byPlatform.get(q.platform)!.label });
      }
    }
    return enabledMarketplaces.map((m) => byPlatform.get(m.id)!);
  }, [cachedResult, effectiveQuery, enabledMarketplaces]);

  const pricedValues = useMemo(
    () =>
      quotes
        .map((q) => q.price)
        .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0),
    [quotes]
  );

  const lowestOnlinePrice = useMemo(
    () => (pricedValues.length > 0 ? Math.min(...pricedValues) : null),
    [pricedValues]
  );

  const isBetterThanOnline = lowestOnlinePrice !== null && localPrice <= lowestOnlinePrice;
  const hasAnyLivePrice = pricedValues.length > 0 && !cachedResult?.fallbackOnly;
  const hasMissingPlatformQuote = quotes.some(
    (q) => typeof q.price !== 'number' || !Number.isFinite(q.price) || q.price <= 0
  );

  const checkedDateText = useMemo(() => {
    const rawIso =
      cachedResult?.lastCheckedAt ||
      cachedResult?.fetchedAt ||
      quotes.find((q) => q.lastCheckedAt)?.lastCheckedAt;
    return formatCheckedDate(rawIso, locale);
  }, [cachedResult, quotes, locale]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-price-drawer-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Navy & Gold Header */}
        <div className="border-b border-[#14295F]/15 bg-[#1E3A8A] px-5 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/20 px-2.5 py-0.5 text-[11px] font-extrabold text-[#F59E0B]">
                <Sparkles className="h-3 w-3" />
                <span>{badgeLabel}</span>
              </div>
              <h2
                id="compare-price-drawer-title"
                className="mt-1.5 truncate text-base font-extrabold tracking-tight text-white sm:text-lg"
              >
                {t('drawerTitle')}
              </h2>
              <p className="mt-0.5 truncate text-xs text-blue-100">
                {displayName || productName}
                {unit ? ` · ${unit}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[78vh] space-y-4 overflow-y-auto p-5">
          {/* Top HyloDirect Local Card */}
          <div className="rounded-2xl border-2 border-[#1E3A8A]/20 dark:border-blue-700/50 bg-gradient-to-br from-blue-50/70 dark:from-blue-950/50 via-white dark:via-slate-900 to-amber-50/50 dark:to-amber-950/35 p-4 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  <Store className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                  <span>{t('localTitle')}</span>
                  {storeName && (
                    <span className="truncate font-semibold text-slate-600 dark:text-slate-300">· {storeName}</span>
                  )}
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <Clock3 className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('localFulfillment')}</span>
                </p>
              </div>
              <div className="text-right">
                <div className="flex items-baseline justify-end gap-1.5">
                  <span className="text-2xl font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                    ₹{formatPriceNumber(localPrice)}
                  </span>
                  {typeof localMrp === 'number' && localMrp > localPrice && (
                    <span className="text-xs text-slate-400 line-through tabular-nums">
                      ₹{formatPriceNumber(localMrp)}
                    </span>
                  )}
                </div>
                {isBetterThanOnline && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#10B981] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                    <CheckCircle2 className="h-3 w-3" />
                    {localPrice === lowestOnlinePrice
                      ? t('sameAsOnline')
                      : t('betterThanOnline')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Online Marketplaces Comparison Rows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('onlineSectionTitle')}
              </h3>
              {checkedDateText && (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {t('lastChecked', { date: checkedDateText })}
                </span>
              )}
            </div>

            {isLoading ? (
              <div className="space-y-2.5 py-1" aria-busy="true" aria-label={t('loading')}>
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="flex animate-pulse items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-slate-200 dark:bg-slate-700" />
                      <div className="space-y-1.5">
                        <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-700" />
                        <div className="h-2.5 w-20 rounded bg-slate-200 dark:bg-slate-700" />
                      </div>
                    </div>
                    <div className="h-8 w-20 rounded-xl bg-slate-200 dark:bg-slate-700" />
                  </div>
                ))}
                <p className="text-center text-xs font-semibold text-slate-500 dark:text-slate-400">{t('loading')}</p>
              </div>
            ) : (
              <>
                {(!hasAnyLivePrice || cachedResult?.fallbackOnly) && (
                  <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:text-amber-200">
                    {t('fallbackNotice')}
                  </div>
                )}

                {hasAnyLivePrice && hasMissingPlatformQuote && (
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{t('partialNotice')}</p>
                )}

                <div className="space-y-2">
                  {quotes.map((quote) => {
                    const style = PLATFORM_BADGE_STYLES[quote.platform] || {
                      ...DEFAULT_BADGE_STYLE,
                      abbr: quote.label.slice(0, 2).toUpperCase(),
                    };
                    const hasPrice =
                      typeof quote.price === 'number' &&
                      Number.isFinite(quote.price) &&
                      quote.price > 0;
                    const quotePrice = hasPrice ? quote.price! : null;
                    const diff = quotePrice !== null ? Math.round(quotePrice - localPrice) : null;

                    return (
                      <div
                        key={quote.platform}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 transition hover:border-[#1E3A8A]/35 dark:hover:border-blue-700"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold ${style.bg} ${style.text} ${style.border}`}
                          >
                            {style.abbr}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
                              {quote.label}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                              <Truck className="h-3 w-3 shrink-0" />
                              <span>{t('deliveryEstimate')}</span>
                            </p>
                          </div>
                        </div>

                        {quotePrice !== null ? (
                          <div className="flex shrink-0 items-center gap-2.5">
                            <div className="text-right">
                              <p className="text-sm font-extrabold text-slate-950 dark:text-slate-50 tabular-nums">
                                ₹{formatPriceNumber(quotePrice)}
                              </p>
                              {diff !== null && (
                                <span
                                  className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                                    diff > 0
                                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                      : diff < 0
                                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {diff > 0
                                    ? t('moreExpensiveOnline', { amount: formatPriceNumber(diff) })
                                    : diff < 0
                                      ? t('cheaperOnline', {
                                          amount: formatPriceNumber(Math.abs(diff)),
                                        })
                                      : t('samePriceOnline')}
                                </span>
                              )}
                            </div>
                            <a
                              href={quote.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 transition hover:border-[#1E3A8A] dark:hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                            >
                              <span>{t('viewOnPlatform')}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        ) : (
                          <a
                            href={quote.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t('searchOnPlatform', { platform: quote.label })}
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-[#1E3A8A]/5 dark:bg-blue-500/10 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 transition hover:bg-[#1E3A8A] hover:text-[#F59E0B]"
                          >
                            <Search className="h-3.5 w-3.5" />
                            <span>{t('searchAction')}</span>
                            <ExternalLink className="h-3 w-3 opacity-75" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="space-y-1 border-t border-slate-100 dark:border-slate-800 pt-3 text-[11px] text-slate-500 dark:text-slate-400">
            <p className="truncate font-medium text-slate-600 dark:text-slate-300">
              {t('queryLabel', { query: cachedResult?.query || effectiveQuery })}
            </p>
            <p>{t('disclaimer')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
