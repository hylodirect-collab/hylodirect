'use client';

import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  KeyRound,
  PackageCheck,
  ShoppingBag,
  Square,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { getOrderDisplayNumber } from '@/lib/orders/order-queue';
import type { OrderRecord } from '@/types/order';

interface PickupCounterModeViewProps {
  orders: OrderRecord[];
  otpInputs: Record<string, string>;
  setOtpInputs: Dispatch<SetStateAction<Record<string, string>>>;
  packedItemsByOrder: Record<string, Record<number, boolean>>;
  setPackedItemsByOrder: Dispatch<SetStateAction<Record<string, Record<number, boolean>>>>;
  busyOrderId: string | null;
  onTransition: (orderId: string, action: 'ACCEPT' | 'MARK_READY' | 'COMPLETE') => Promise<void>;
}

const ACTIVE_PICKUP_STATUSES = new Set([
  'PENDING_ACCEPTANCE',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
]);

function firstNameOnly(fullName: string | undefined): string {
  const clean = String(fullName || '').trim();
  if (!clean) return 'Customer';
  return clean.split(/\s+/)[0] || clean;
}

export function PickupCounterModeView({
  orders,
  otpInputs,
  setOtpInputs,
  packedItemsByOrder,
  setPackedItemsByOrder,
  busyOrderId,
  onTransition,
}: PickupCounterModeViewProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('counterMode');
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});

  const pickupQueue = orders
    .filter(
      (ord) =>
        ord.fulfillmentMode === 'SELF_PICKUP' && ACTIVE_PICKUP_STATUSES.has(ord.status)
    )
    .sort((a, b) => {
      const rank = (s: string) =>
        s === 'READY_FOR_PICKUP' ? 0 : s === 'ACCEPTED' || s === 'PREPARING' ? 1 : 2;
      return rank(a.status) - rank(b.status);
    });

  if (pickupQueue.length === 0) {
    return (
      <section className="rounded-2xl border border-line bg-surface px-4 py-10 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-subtle text-muted">
          <ShoppingBag className="h-6 w-6" aria-hidden="true" />
        </span>
        <h3 className="mt-3 text-sm font-semibold leading-[1.4] text-ink">
          {t('emptyTitle')}
        </h3>
        <p className="mx-auto mt-1 max-w-xs text-xs leading-[1.4] text-muted">
          {t('emptySubtitle')}
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-3" aria-label={t('queueAriaLabel')}>
      {pickupQueue.map((ord) => {
        const shortNo = getOrderDisplayNumber(ord);
        const itemCount = Array.isArray(ord.items)
          ? ord.items.reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0)
          : 0;
        const isPaid =
          ord.paymentStatus === 'PAID_CONFIRMED' || ord.paymentVerification === 'VERIFIED';
        const isExpanded = Boolean(expandedOrderIds[ord.id]);
        const isBusy = busyOrderId === ord.id;
        const otpVal = otpInputs[ord.id] || '';
        const packedMap = packedItemsByOrder[ord.id] || {};
        const statusTone =
          ord.status === 'READY_FOR_PICKUP'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
            : ord.status === 'PENDING_ACCEPTANCE'
              ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200'
              : 'border-blue-200 bg-blue-50 text-brand dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-200';
        const statusText =
          ord.status === 'READY_FOR_PICKUP'
            ? t('statusReady')
            : ord.status === 'PENDING_ACCEPTANCE'
              ? t('statusPending')
              : t('statusPacking');

        return (
          <article
            key={ord.id}
            className="overflow-hidden rounded-2xl border border-line bg-surface shadow-2xs"
          >
            {/* Header Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="rounded-lg bg-brand px-2 py-0.5 text-sm font-bold tabular-nums text-white">
                  #{shortNo}
                </span>
                <span className="truncate text-sm font-semibold leading-[1.4] text-ink">
                  {firstNameOnly(ord.customerName)}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold tabular-nums leading-[1.4] text-ink-secondary">
                  {t('itemCount', { count: itemCount })}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-[1.4] ${
                    isPaid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200'
                  }`}
                >
                  {isPaid ? t('paidPill') : t('payAtCounterPill')}
                </span>
              </div>
            </div>

            <div className="space-y-3 p-3.5">
              {/* Status + Expandable Items Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-[1.4] ${statusTone}`}
                >
                  {statusText}
                </span>

                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedOrderIds((prev) => ({ ...prev, [ord.id]: !prev[ord.id] }))
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold leading-[1.4] text-ink transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span>{isExpanded ? t('hideItems') : t('showItems')}</span>
                  {isExpanded ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Expandable Item Checklist */}
              {isExpanded && (
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface-subtle">
                  {(ord.items || []).map((line, idx) => {
                    const checked = Boolean(packedMap[idx]);
                    const label =
                      locale === 'kn'
                        ? line.name?.kn || line.name?.en || 'Item'
                        : line.name?.en || line.name?.kn || 'Item';
                    return (
                      <li key={`${ord.id}-item-${idx}`}>
                        <button
                          type="button"
                          aria-pressed={checked}
                          onClick={() =>
                            setPackedItemsByOrder((prev) => ({
                              ...prev,
                              [ord.id]: { ...(prev[ord.id] || {}), [idx]: !checked },
                            }))
                          }
                          className="flex min-h-[44px] w-full items-center gap-2.5 px-3 py-2 text-left text-xs leading-[1.4] text-ink transition hover:bg-surface"
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                          ) : (
                            <Square className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                          )}
                          <span
                            className={`min-w-0 flex-1 break-words font-medium ${
                              checked ? 'line-through text-muted' : 'text-ink'
                            }`}
                          >
                            {label}
                          </span>
                          <span className="shrink-0 font-bold tabular-nums text-ink-secondary">
                            x{line.qty}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Primary Counter Actions (reusing exact server-side OTP & transition API) */}
              {ord.status === 'PENDING_ACCEPTANCE' && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onTransition(ord.id, 'ACCEPT')}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                >
                  <PackageCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{t('acceptAction')}</span>
                </button>
              )}

              {(ord.status === 'ACCEPTED' || ord.status === 'PREPARING') && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onTransition(ord.id, 'MARK_READY')}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                >
                  <PackageCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{t('markReadyAction')}</span>
                </button>
              )}

              {ord.status === 'READY_FOR_PICKUP' && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                  <div className="flex min-h-12 items-center gap-2 rounded-xl border-2 border-line-strong bg-surface px-3 focus-within:border-brand dark:focus-within:border-accent sm:w-40">
                    <KeyRound
                      className="h-4 w-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={4}
                      aria-label={t('otpAriaLabel')}
                      placeholder={t('otpPlaceholder')}
                      value={otpVal}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
                        setOtpInputs((prev) => ({ ...prev, [ord.id]: clean }));
                      }}
                      className="min-h-11 w-full bg-transparent text-center text-lg font-bold tracking-[0.2em] tabular-nums text-ink placeholder:text-xs placeholder:font-medium placeholder:tracking-normal placeholder:text-muted focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onTransition(ord.id, 'COMPLETE')}
                    className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold leading-[1.4] text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                  >
                    <PackageCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{t('verifyHandoverAction')}</span>
                  </button>
                </div>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
