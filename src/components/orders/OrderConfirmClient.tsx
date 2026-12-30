'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { formatInr } from '@/lib/format/currency';

interface ConfirmOrderItem {
  storeItemId: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

interface ConfirmOrderSnapshot {
  orderNumber: string;
  storeNameEn: string;
  storeNameKn: string;
  fulfillmentMode: 'SELF_PICKUP' | 'STORE_DELIVERY';
  status: 'DRAFT_AWAITING_CONFIRM' | 'BUYER_CONFIRMED' | 'SELLER_ACCEPTED' | 'CANCELLED';
  items: ConfirmOrderItem[];
  subtotal: number;
  grandTotal: number;
}

export function OrderConfirmClient({ token }: { token: string }) {
  const isKn = useLocale() === 'kn';
  const t = useTranslations('orderConfirm');

  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<'ok' | 'expired' | 'not_found' | 'error'>('ok');
  const [order, setOrder] = useState<ConfirmOrderSnapshot | null>(null);
  const [upiDeepLink, setUpiDeepLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrder = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/orders/confirm/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      if (res.status === 410) {
        setState('expired');
        return;
      }
      if (res.status === 404) {
        setState('not_found');
        return;
      }
      const json = (await res.json()) as {
        error?: string;
        order?: ConfirmOrderSnapshot;
        upiDeepLink?: string | null;
      };
      if (!res.ok || !json.order) {
        throw new Error(json.error || t('loadError'));
      }
      setOrder(json.order);
      setUpiDeepLink(json.upiDeepLink || null);
      setState('ok');
    } catch (err) {
      setState('error');
      setErrorMsg(err instanceof Error ? err.message : t('loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void fetch(`/api/v1/orders/confirm/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 410) {
          setState('expired');
          return;
        }
        if (res.status === 404) {
          setState('not_found');
          return;
        }
        const json = (await res.json()) as {
          error?: string;
          order?: ConfirmOrderSnapshot;
          upiDeepLink?: string | null;
        };
        if (!res.ok || !json.order) {
          throw new Error(json.error || t('loadError'));
        }
        setOrder(json.order);
        setUpiDeepLink(json.upiDeepLink || null);
        setState('ok');
      })
      .catch((err) => {
        if (!active) return;
        setState('error');
        setErrorMsg(err instanceof Error ? err.message : t('loadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, t]);

  const handleConfirm = async () => {
    setConfirming(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/orders/confirm/${encodeURIComponent(token)}`, {
        method: 'POST',
      });
      const json = (await res.json()) as {
        error?: string;
        status?: ConfirmOrderSnapshot['status'];
      };
      if (!res.ok || !json.status) {
        throw new Error(json.error || t('confirmError'));
      }
      setOrder((prev) => (prev ? { ...prev, status: json.status! } : prev));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('confirmError'));
    } finally {
      setConfirming(false);
    }
  };

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink">
      <div className="mx-auto max-w-md space-y-4">
        {loading && (
          <div className="space-y-3">
            <div className="h-24 animate-pulse rounded-3xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-44 animate-pulse rounded-3xl bg-slate-200 dark:bg-slate-800" />
          </div>
        )}

        {!loading && state === 'expired' && (
          <div className="space-y-2 rounded-3xl border border-accent/50 bg-accent-soft p-6 text-center">
            <Clock className="mx-auto h-7 w-7 text-amber-700 dark:text-accent" aria-hidden="true" />
            <h1 className="text-base font-bold text-ink [&:lang(kn)]:leading-[1.4]">
              {t('expiredTitle')}
            </h1>
            <p className="text-xs text-muted [&:lang(kn)]:leading-[1.4]">
              {t('expiredBody')}
            </p>
          </div>
        )}

        {!loading && state === 'not_found' && (
          <div className="space-y-2 rounded-3xl border border-line bg-surface p-6 text-center">
            <h1 className="text-base font-bold text-ink [&:lang(kn)]:leading-[1.4]">
              {t('invalidTitle')}
            </h1>
            <p className="text-xs text-muted [&:lang(kn)]:leading-[1.4]">
              {t('invalidBody')}
            </p>
          </div>
        )}

        {!loading && state === 'error' && (
          <div className="space-y-3 rounded-3xl border border-rose-300 bg-rose-50 p-6 text-center dark:border-rose-800/60 dark:bg-rose-950/40">
            <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadOrder()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('retryBtn')}</span>
            </button>
          </div>
        )}

        {!loading && state === 'ok' && order && (
          <div className="overflow-hidden rounded-3xl border border-line bg-surface">
            <div className="space-y-1 bg-brand p-5 text-white">
              <div className="flex items-center gap-2 text-xs text-white/85">
                <Store className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>{(isKn ? order.storeNameKn : order.storeNameEn) || order.storeNameEn}</span>
              </div>
              <h1 className="text-lg font-bold tabular-nums">{order.orderNumber}</h1>
              <p className="text-xs text-white/85 [&:lang(kn)]:leading-[1.4]">
                {order.fulfillmentMode === 'STORE_DELIVERY'
                  ? t('deliveryMode')
                  : t('pickupMode')}
              </p>
            </div>

            <div className="space-y-4 p-5">
              <div className="divide-y divide-line rounded-2xl border border-line bg-surface-subtle">
                {order.items.map((item) => (
                  <div
                    key={item.storeItemId}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink [&:lang(kn)]:leading-[1.4]">
                        {(isKn ? item.nameKn : item.nameEn) || item.nameEn}
                      </p>
                      <p className="text-[11px] text-muted tabular-nums">
                        {item.unit} × {item.qty}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-ink tabular-nums">
                      {formatInr(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-sm font-bold text-ink">
                <span>{t('totalLabel')}</span>
                <span className="tabular-nums">{formatInr(order.grandTotal)}</span>
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {errorMsg}
                </p>
              )}

              {order.status === 'DRAFT_AWAITING_CONFIRM' && (
                <div className="space-y-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] text-muted [&:lang(kn)]:leading-[1.4]">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>{t('payAfterAcceptNote')}</span>
                  </p>
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => void handleConfirm()}
                    className="min-h-[44px] w-full rounded-xl bg-brand text-xs font-bold text-white transition hover:bg-brand-hover disabled:opacity-50"
                  >
                    {confirming ? t('confirmingBtn') : t('confirmOrderBtn')}
                  </button>
                </div>
              )}

              {order.status === 'BUYER_CONFIRMED' && (
                <div className="space-y-1 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-center dark:border-emerald-800/60 dark:bg-emerald-950/35">
                  <CheckCircle2 className="mx-auto h-5 w-5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200 [&:lang(kn)]:leading-[1.4]">
                    {t('confirmedTitle')}
                  </p>
                  <p className="text-[11px] text-emerald-800/85 dark:text-emerald-200/85 [&:lang(kn)]:leading-[1.4]">
                    {t('awaitingAcceptBody')}
                  </p>
                </div>
              )}

              {order.status === 'SELLER_ACCEPTED' && (
                <div className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/35">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200 [&:lang(kn)]:leading-[1.4]">
                    {t('acceptedTitle')}
                  </p>
                  {upiDeepLink ? (
                    <a
                      href={upiDeepLink}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white"
                    >
                      <ExternalLink className="h-4 w-4 text-accent" aria-hidden="true" />
                      <span>{t('payViaUpiBtn', { total: formatInr(order.grandTotal) })}</span>
                    </a>
                  ) : (
                    <p className="text-xs text-muted [&:lang(kn)]:leading-[1.4]">
                      {t('payAtStoreFallback')}
                    </p>
                  )}
                </div>
              )}

              {order.status === 'CANCELLED' && (
                <div className="rounded-2xl border border-line bg-surface-subtle p-3.5 text-center text-xs font-semibold text-muted">
                  {t('cancelledBody')}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
