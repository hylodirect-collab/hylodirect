'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Clock,
  Phone,
  RefreshCw,
  Repeat2,
  Trash2,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  formatCountdownMmSs,
  getSubstituteRemainingSeconds,
  type CanonicalSubstitutePlanId,
  type RankedSubstituteSuggestion,
} from '@/lib/orders/substitute-ranker';
import { formatInr } from '@/lib/format/currency';
import type { OrderLineItem, OrderRecord, SubstituteProposal } from '@/types/order';

interface SubstituteSuggestModalProps {
  open: boolean;
  onClose: () => void;
  order: OrderRecord;
  itemIndex: number;
  item: OrderLineItem;
  onOrderUpdated: (patch: {
    items: OrderLineItem[];
    substitutions: SubstituteProposal[];
    itemsSubtotal: number;
    grandTotal: number;
  }) => void;
}

function formatPriceDelta(delta: number, samePriceLabel: string): string {
  if (delta > 0) return `+${formatInr(delta)}`;
  if (delta < 0) return `-${formatInr(Math.abs(delta))}`;
  return samePriceLabel;
}

export function SubstituteSuggestModal({
  open,
  onClose,
  order,
  itemIndex,
  item,
  onOrderUpdated,
}: SubstituteSuggestModalProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('substitutes');

  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<RankedSubstituteSuggestion[]>([]);
  const [planId, setPlanId] = useState<CanonicalSubstitutePlanId>('starter');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeProposal = (order.substitutions || []).find(
    (p) => p.originalStoreItemId === item.storeItemId
  );
  const isPendingProposal = activeProposal?.status === 'PENDING';
  const remainingSecs =
    isPendingProposal && activeProposal
      ? getSubstituteRemainingSeconds(activeProposal.expiresAt, nowMs)
      : 0;
  const expiredPending = isPendingProposal && remainingSecs <= 0;

  // Local countdown strictly while a pending proposal is open inside this modal
  useEffect(() => {
    if (!open || !isPendingProposal || expiredPending) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [expiredPending, isPendingProposal, open]);

  const fetchSuggestions = useCallback(async () => {
    setLoading(true);
    setErrorText(null);
    try {
      const res = await apiFetch(
        `/api/v1/orders/substitute?orderId=${encodeURIComponent(order.id)}&itemIndex=${itemIndex}`
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        planId?: CanonicalSubstitutePlanId;
        suggestions?: RankedSubstituteSuggestion[];
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || t('loadError'));
      }
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      if (data.planId) setPlanId(data.planId);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('loadError'));
    } finally {
      setLoading(false);
    }
  }, [itemIndex, order.id, t]);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      void fetchSuggestions();
    });
  }, [fetchSuggestions, open]);

  if (!open) return null;

  const mutateSubstitute = async (payload: Record<string, unknown>, key: string) => {
    if (busyKey) return;
    setBusyKey(key);
    setErrorText(null);
    try {
      const res = await apiFetch('/api/v1/orders/substitute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, ...payload }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: OrderLineItem[];
        substitutions?: SubstituteProposal[];
        itemsSubtotal?: number;
        grandTotal?: number;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || t('actionError'));
      }
      onOrderUpdated({
        items: data.items || order.items,
        substitutions: data.substitutions || order.substitutions || [],
        itemsSubtotal: data.itemsSubtotal ?? order.itemsSubtotal,
        grandTotal: data.grandTotal ?? order.grandTotal,
      });
      if (payload.action === 'SKIP_ITEM') {
        onClose();
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('actionError'));
    } finally {
      setBusyKey(null);
    }
  };

  const origName =
    (locale === 'kn' ? item.name?.kn : item.name?.en) || item.name?.en || item.name?.kn || '';
  const buyerPhone = order.deliveryContactPhone || order.customerPhone || '';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busyKey) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="substitute-modal-title"
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line bg-surface sm:rounded-3xl"
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-brand px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <Repeat2 className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="substitute-modal-title"
                className="truncate text-sm font-semibold leading-[1.4]"
              >
                {t('sellerTitle')}
              </h2>
              <p className="truncate text-[11px] leading-[1.3] text-blue-100">
                {origName} · {item.qty}x {item.unit} · {formatInr(item.unitPrice)}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t('closeAria')}
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-white/90 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {/* Canonical pilot plan note */}
          <p className="text-[11px] font-medium leading-[1.4] text-muted">
            {planId === 'power'
              ? t('planNotePower')
              : planId === 'growth'
                ? t('planNoteGrowth')
                : t('planNoteStarter')}
          </p>

          {/* Active Pending / Expired Hold State */}
          {activeProposal && (
            <div
              className={`space-y-2 rounded-2xl border p-3 text-xs leading-[1.4] ${
                activeProposal.status === 'ACCEPTED'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : expiredPending || activeProposal.status === 'HELD_EXPIRED' || activeProposal.status === 'SKIPPED'
                    ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-100'
                    : 'border-blue-200 bg-info-surface text-brand dark:border-blue-800/70 dark:text-info'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {activeProposal.status === 'ACCEPTED'
                    ? t('statusAccepted')
                    : activeProposal.status === 'SKIPPED'
                      ? t('statusSkipped')
                      : expiredPending || activeProposal.status === 'HELD_EXPIRED'
                        ? t('statusExpiredHold')
                        : t('statusPendingApproval')}
                </span>
                {isPendingProposal && !expiredPending && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-brand dark:text-info">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {formatCountdownMmSs(remainingSecs)}
                  </span>
                )}
              </div>
              {activeProposal.substituteName && (
                <p className="font-medium">
                  {(locale === 'kn'
                    ? activeProposal.substituteName.kn
                    : activeProposal.substituteName.en) ||
                    activeProposal.substituteName.en}{' '}
                  ·{' '}
                  <span className="font-bold tabular-nums">
                    {formatPriceDelta(activeProposal.priceDeltaInr, t('samePrice'))}
                  </span>
                </p>
              )}
              {(expiredPending || activeProposal.status === 'HELD_EXPIRED' || activeProposal.status === 'SKIPPED') && (
                <p className="text-[11px] opacity-90">{t('holdSkipHint')}</p>
              )}
            </div>
          )}

          {/* Error Banner with Retry */}
          {errorText && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-medium leading-[1.4] text-rose-900 dark:border-rose-700/70 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <span className="flex min-w-0 flex-1 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{errorText}</span>
              </span>
              <button
                type="button"
                onClick={() => void fetchSuggestions()}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-rose-300 bg-surface px-3 text-xs font-semibold text-rose-800 dark:border-rose-700 dark:text-rose-200"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('retryBtn')}</span>
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading ? (
            <div className="space-y-2.5" aria-busy="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-2xl border border-line bg-surface-subtle p-3"
                >
                  <div className="h-12 w-12 shrink-0 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                    <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-800" />
                  </div>
                  <div className="h-10 w-24 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-700" />
                </div>
              ))}
            </div>
          ) : suggestions.length === 0 ? (
            /* Empty State */
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface-subtle px-4 py-6 text-center">
              <p className="text-xs font-semibold leading-[1.4] text-ink">
                {t('emptyTitle')}
              </p>
              <p className="mt-1 text-[11px] leading-[1.4] text-muted">
                {t('emptySubtitle')}
              </p>
              {buyerPhone && (
                <a
                  href={`tel:${buyerPhone}`}
                  className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-brand dark:text-info"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('callBuyerBtn')}</span>
                </a>
              )}
            </div>
          ) : (
            /* Up to 3 Deterministic Suggestions */
            <div className="space-y-2.5">
              {suggestions.map((sug) => {
                const sugName =
                  (locale === 'kn' ? sug.name?.kn : sug.name?.en) ||
                  sug.name?.en ||
                  sug.name?.kn ||
                  'Item';
                const reasonLabel =
                  sug.matchReason === 'preferred'
                    ? t('reasonPreferred')
                    : sug.matchReason === 'brand_variant'
                      ? t('reasonBrandVariant')
                      : t('reasonCategoryPrice');
                const deltaTone =
                  sug.priceDeltaInr > 0
                    ? 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/70'
                    : sug.priceDeltaInr < 0
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/70'
                      : 'bg-surface-subtle text-ink-secondary border-line';
                const sending = busyKey === `propose_${sug.storeItemId}`;

                return (
                  <div
                    key={sug.storeItemId}
                    className="space-y-2.5 rounded-2xl border border-line bg-surface-subtle p-3"
                  >
                    <div className="flex items-start gap-2.5">
                      {sug.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={sug.imageUrl}
                          alt={sugName}
                          className="h-12 w-12 shrink-0 rounded-xl border border-line bg-surface object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-xs font-bold text-muted">
                          {sugName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-xs font-semibold leading-[1.4] text-ink">
                          {sugName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] leading-[1.3]">
                          {sug.unit && <span className="text-muted">{sug.unit}</span>}
                          <span className="font-semibold tabular-nums text-ink">
                            {formatInr(sug.unitPrice)}
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 font-semibold tabular-nums ${deltaTone}`}>
                            {formatPriceDelta(sug.priceDeltaInr, t('samePrice'))}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-muted">
                          <span>{reasonLabel}</span>
                          {sug.hasVerifiedImage && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-300">
                              <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                              {t('verifiedPhoto')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void mutateSubstitute(
                          {
                            action: 'PROPOSE',
                            itemIndex,
                            substituteStoreItemId: sug.storeItemId,
                          },
                          `propose_${sug.storeItemId}`
                        )
                      }
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                    >
                      <Repeat2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      <span>{sending ? t('sendingBtn') : t('sendProposalBtn')}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Skip only the OOS item without cancelling the whole order */}
        <footer className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={Boolean(busyKey) || (order.items?.length || 0) <= 1}
            onClick={() => void mutateSubstitute({ action: 'SKIP_ITEM', itemIndex }, 'skip_item')}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-semibold leading-[1.4] text-rose-800 transition hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>
              {(order.items?.length || 0) <= 1 ? t('cannotSkipLastItem') : t('skipItemBtn')}
            </span>
          </button>
        </footer>
      </section>
    </div>
  );
}
