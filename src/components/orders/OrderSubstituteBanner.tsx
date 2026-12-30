'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock, Repeat2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  formatCountdownMmSs,
  getSubstituteRemainingSeconds,
} from '@/lib/orders/substitute-ranker';
import { formatInr } from '@/lib/format/currency';
import type { OrderLineItem, OrderRecord, SubstituteProposal } from '@/types/order';

interface OrderSubstituteBannerProps {
  order: OrderRecord;
  onOrderUpdated: (
    orderId: string,
    patch: {
      items: OrderLineItem[];
      substitutions: SubstituteProposal[];
      itemsSubtotal: number;
      grandTotal: number;
    }
  ) => void;
}

function formatDeltaLabel(delta: number, samePriceLabel: string): string {
  if (delta > 0) return `+${formatInr(delta)}`;
  if (delta < 0) return `-${formatInr(Math.abs(delta))}`;
  return samePriceLabel;
}

export function OrderSubstituteBanner({
  order,
  onOrderUpdated,
}: OrderSubstituteBannerProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('substitutes');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const proposals = Array.isArray(order.substitutions) ? order.substitutions : [];
  const hasActivePending = proposals.some(
    (p) => p.status === 'PENDING' && getSubstituteRemainingSeconds(p.expiresAt, nowMs) > 0
  );

  useEffect(() => {
    if (!hasActivePending) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActivePending]);

  if (proposals.length === 0) return null;

  const respond = async (proposalId: string, action: 'ACCEPT' | 'SKIP_BUYER') => {
    if (busyId) return;
    setBusyId(proposalId);
    setErrorText(null);
    try {
      const res = await apiFetch('/api/v1/orders/substitute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, proposalId, action }),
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
      onOrderUpdated(order.id, {
        items: data.items || order.items,
        substitutions: data.substitutions || order.substitutions || [],
        itemsSubtotal: data.itemsSubtotal ?? order.itemsSubtotal,
        grandTotal: data.grandTotal ?? order.grandTotal,
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('actionError'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2">
      {errorText && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium leading-[1.4] text-rose-900 dark:border-rose-700/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{errorText}</span>
        </p>
      )}

      {proposals.map((prop) => {
        const remaining =
          prop.status === 'PENDING'
            ? getSubstituteRemainingSeconds(prop.expiresAt, nowMs)
            : 0;
        const isExpired = prop.status === 'HELD_EXPIRED' || (prop.status === 'PENDING' && remaining <= 0);
        const origLabel =
          (locale === 'kn' ? prop.originalName?.kn : prop.originalName?.en) ||
          prop.originalName?.en ||
          '';
        const subLabel =
          (locale === 'kn' ? prop.substituteName?.kn : prop.substituteName?.en) ||
          prop.substituteName?.en ||
          '';

        if (prop.status === 'ACCEPTED') {
          return (
            <div
              key={prop.id}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-[1.4] text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <p className="font-semibold">
                {t('buyerAcceptedTitle')}: {subLabel}{' '}
                <span className="tabular-nums">
                  ({formatDeltaLabel(prop.priceDeltaInr, t('samePrice'))})
                </span>
              </p>
              {prop.prepaidAdjustmentNote && (
                <p className="mt-1 text-[11px] opacity-90">{t('prepaidAdjustmentHint')}</p>
              )}
            </div>
          );
        }

        if (prop.status === 'SKIPPED' || isExpired) {
          return (
            <div
              key={prop.id}
              className="rounded-xl border border-line bg-surface-subtle px-3 py-2.5 text-xs leading-[1.4] text-ink-secondary"
            >
              <p className="font-semibold text-ink">
                {isExpired ? t('statusExpiredHold') : t('buyerSkippedTitle')}: {origLabel}
              </p>
              {prop.prepaidAdjustmentNote && (
                <p className="mt-1 text-[11px] text-muted">{t('prepaidAdjustmentHint')}</p>
              )}
            </div>
          );
        }

        const isBusy = busyId === prop.id;
        return (
          <section
            key={prop.id}
            aria-label={t('buyerPendingTitle')}
            className="space-y-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs leading-[1.4] text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/45 dark:text-amber-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Repeat2 className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <span>{t('buyerPendingTitle')}</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-900 dark:text-amber-200">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {formatCountdownMmSs(remaining)}
              </span>
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-surface px-3 py-2 dark:border-amber-800/60">
              <p className="text-[11px] text-muted line-through">
                {origLabel} · {prop.originalQty}x {prop.originalUnit}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 flex-1 break-words font-semibold text-ink">
                  {subLabel}
                  {prop.substituteUnit ? ` · ${prop.substituteUnit}` : ''}
                </p>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    prop.priceDeltaInr > 0
                      ? 'bg-amber-100 text-amber-950 dark:bg-amber-900/60 dark:text-amber-100'
                      : prop.priceDeltaInr < 0
                        ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100'
                        : 'bg-surface-subtle text-ink-secondary'
                  }`}
                >
                  {formatDeltaLabel(prop.priceDeltaInr, t('samePrice'))}
                </span>
              </div>
            </div>

            <p className="text-[11px] opacity-90">{t('buyerSafetyHint')}</p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void respond(prop.id, 'SKIP_BUYER')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface-subtle disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('skipItemBtn')}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void respond(prop.id, 'ACCEPT')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>{t('acceptBtn')}</span>
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
