'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useLocale } from 'next-intl';
import {
  Check,
  X,
  PackageCheck,
  Truck,
  KeyRound,
  AlertTriangle,
  Wallet,
  RefreshCw,
  Phone,
} from 'lucide-react';
import { StatusPill } from '@/components/common/BrandUI';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { StoreProfile } from '@/types/catalog';
import { OrderRecord } from '@/types/order';

interface Props {
  store: StoreProfile;
  onStoreRefresh: () => Promise<void>;
}

export function VendorOrdersQueue({ store, onStoreRefresh }: Props) {
  const isKn = useLocale() === 'kn';
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orderFilter, setOrderFilter] = useState<'active' | 'all' | 'completed'>('active');

  const fetchOrders = async (runSweeper = true): Promise<OrderRecord[]> => {
    if (runSweeper) {
      await fetch('/api/v1/orders/sweep-expired', { method: 'POST' }).catch(() => {});
    }

    const uid = clientAuth.currentUser?.uid || store.ownerUid;
    const queries = [
      getDocs(query(collection(clientDb, 'orders'), where('storeId', '==', store.id))),
    ];
    if (uid) {
      queries.push(
        getDocs(query(collection(clientDb, 'orders'), where('storeOwnerUid', '==', uid)))
      );
    }

    const snapshots = await Promise.all(queries);
    const mergedMap = new Map<string, OrderRecord>();
    for (const snap of snapshots) {
      for (const d of snap.docs) {
        mergedMap.set(d.id, { id: d.id, ...d.data() } as OrderRecord);
      }
    }
    return Array.from(mergedMap.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  };

  const loadOrders = async (runSweeper = true) => {
    try {
      const list = await fetchOrders(runSweeper);
      setErrorMsg(null);
      setOrders(list);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to load store orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void fetchOrders(true)
      .then((list) => {
        if (!active) return;
        setOrders(list);
        setErrorMsg(null);
      })
      .catch((error: unknown) => {
        if (active) setErrorMsg(error instanceof Error ? error.message : 'Failed to load store orders.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.id]);

  const runTransition = async (
    orderId: string,
    action: 'ACCEPT' | 'REJECT' | 'MARK_READY' | 'OUT_FOR_DELIVERY' | 'COMPLETE'
  ) => {
    setBusyOrderId(orderId);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const token = await clientAuth.currentUser?.getIdToken();
      const res = await fetch('/api/v1/orders/transition', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId,
          action,
          pickupOtp: otpInputs[orderId] || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not update order.');
        return;
      }
      setFeedback(`Order ${orderId.slice(0, 8)} updated -> ${data.result?.status || action}`);
      await loadOrders(false);
      await onStoreRefresh();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update order.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const duesBalance = Number(store.duesBalance || 0);
  const activeOrders = orders.filter(
    (order) => !['DELIVERED', 'AUTO_CANCELLED', 'REJECTED', 'CANCELLED'].includes(order.status)
  );
  const completedOrders = orders.filter((order) => order.status === 'DELIVERED');
  const visibleOrders =
    orderFilter === 'all'
      ? orders
      : orderFilter === 'completed'
        ? completedOrders
        : activeOrders;
  const getStatusTone = (status: string) => {
    if (status === 'DELIVERED' || status === 'READY_FOR_PICKUP') return 'success';
    if (status === 'PENDING_ACCEPTANCE') return 'warning';
    if (['REJECTED', 'CANCELLED', 'AUTO_CANCELLED'].includes(status)) return 'danger';
    return 'brand';
  };
  const getStatusLabel = (status: string) => {
    const labels: Record<string, { en: string; kn: string }> = {
      PENDING_ACCEPTANCE: { en: 'Needs your response', kn: 'ನಿಮ್ಮ ಉತ್ತರ ಬೇಕು' },
      ACCEPTED: { en: 'Accepted · UPI due', kn: 'ಒಪ್ಪಲಾಗಿದೆ · UPI ಬಾಕಿ' },
      PREPARING: { en: 'Preparing', kn: 'ಸಿದ್ಧವಾಗುತ್ತಿದೆ' },
      READY_FOR_PICKUP: { en: 'Ready for pickup', kn: 'ಪಿಕಪ್‌ಗೆ ಸಿದ್ಧ' },
      OUT_FOR_DELIVERY: { en: 'Out for delivery', kn: 'ಡೆಲಿವರಿಗೆ ಹೊರಟಿದೆ' },
      DELIVERED: { en: 'Delivered', kn: 'ತಲುಪಿಸಲಾಗಿದೆ' },
      AUTO_CANCELLED: { en: 'Auto-cancelled', kn: 'ಸ್ವಯಂ ರದ್ದು' },
      REJECTED: { en: 'Rejected', kn: 'ನಿರಾಕರಿಸಲಾಗಿದೆ' },
      CANCELLED: { en: 'Cancelled', kn: 'ರದ್ದಾಗಿದೆ' },
    };
    return labels[status]?.[isKn ? 'kn' : 'en'] || status;
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E3A8A]">{isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ' : 'Platform dues'}</h2>
              <p className="text-xs text-slate-600">
                Stores auto-pause at <strong>INR 500</strong> pending dues until settled.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Current Dues</p>
              <p className="text-base font-extrabold text-slate-900">INR {duesBalance}</p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                store.isPausedForDues
                  ? 'bg-red-100 text-red-700'
                  : 'bg-[#10B981]/15 text-[#10B981]'
              }`}
            >
              {store.isPausedForDues ? 'PAUSED (>= INR 500)' : 'ACTIVE (< INR 500)'}
            </span>
          </div>
        </div>

        {store.isPausedForDues && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Your storefront is auto-paused because pending dues reached INR 500. Settle dues with Admin to resume new orders.
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <div>
          <div>
            <h2 className="text-base font-bold text-[#1E3A8A]">{isKn ? `ಆರ್ಡರ್‌ಗಳು (${orders.length})` : `Store orders (${orders.length})`}</h2>
            <p className="text-[11px] text-slate-500">
              {isKn ? `${activeOrders.length} ಸಕ್ರಿಯ · ${completedOrders.length} ಪೂರ್ಣ` : `${activeOrders.length} active · ${completedOrders.length} completed`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadOrders(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ' : 'Refresh orders'}
        </button>
      </div>

      <div role="group" aria-label={isKn ? 'ಆರ್ಡರ್ ಫಿಲ್ಟರ್' : 'Order filter'} className="flex flex-wrap gap-2">
        {([
          ['active', isKn ? 'ಸಕ್ರಿಯ' : 'Active', activeOrders.length],
          ['all', isKn ? 'ಎಲ್ಲಾ' : 'All orders', orders.length],
          ['completed', isKn ? 'ಪೂರ್ಣಗೊಂಡ' : 'Completed', completedOrders.length],
        ] as const).map(([filter, label, count]) => (
          <button
            key={filter}
            type="button"
            aria-pressed={orderFilter === filter}
            onClick={() => setOrderFilter(filter)}
            className={`min-h-10 rounded-xl px-3.5 text-xs font-bold ${
              orderFilter === filter
                ? 'bg-[#1E3A8A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label} <span className="ml-1 opacity-75">{count}</span>
          </button>
        ))}
      </div>

      {feedback && (
        <p className="rounded-xl bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
          {feedback}
        </p>
      )}
      {errorMsg && (
        <p className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">{errorMsg}</p>
      )}

      {loading ? (
        <div role="status" aria-live="polite" aria-busy="true" className="flex items-center gap-2 text-sm text-slate-600">
          <HyloSpinner size="sm" label={null} />
          <span>{isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ...' : 'Finding your orders...'}</span>
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {orderFilter === 'active'
            ? isKn ? 'ಈಗ ಯಾವುದೇ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ.' : 'No active orders right now.'
            : orderFilter === 'completed'
              ? isKn ? 'ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್‌ಗಳು ಇನ್ನೂ ಇಲ್ಲ.' : 'No completed orders yet.'
              : isKn ? 'ಇನ್ನೂ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ.' : 'No orders found yet.'}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleOrders.map((ord) => {
            const busy = busyOrderId === ord.id;
            return (
              <div
                key={ord.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
              >
                {busy && (
                  <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs font-semibold text-[#1E3A8A]">
                    <HyloSpinner size="sm" label={null} />
                    <span>{isKn ? 'ಆರ್ಡರ್ ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...' : 'Updating order...'}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {isKn ? 'ಆರ್ಡರ್' : 'Order'} #{ord.id.slice(0, 8)} - {ord.customerName}
                    </p>
                    <a href={`tel:${encodeURIComponent(ord.customerPhone)}`} className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-[#1E3A8A]">
                      <Phone className="h-3.5 w-3.5" />
                      {ord.customerPhone}
                    </a>
                    <p className="text-xs text-slate-500">
                      Mode: <strong>{ord.fulfillmentMode.replace('_', ' ')}</strong> - Payment:{' '}
                      <strong>{ord.paymentStatus}</strong>
                    </p>
                    {ord.deliveryAddress && (
                      <p className="mt-0.5 text-xs text-slate-600">
                        Address: {ord.deliveryAddress} ({ord.pincode})
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <StatusPill tone={getStatusTone(ord.status)}>{getStatusLabel(ord.status)}</StatusPill>
                    <p className="mt-1 text-sm font-extrabold text-slate-900">
                      Total: INR {ord.grandTotal}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                  {ord.items?.map((i, idx) => (
                    <div key={`${i.storeItemId}-${idx}`} className="flex justify-between py-0.5">
                      <span>
                        {i.qty}x {i.name?.en} ({i.unit})
                      </span>
                      <span className="font-semibold">INR {i.lineTotal}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {ord.status === 'PENDING_ACCEPTANCE' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'ACCEPT')}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept & Lock Order
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'REJECT')}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </>
                  )}

                  {ord.status === 'ACCEPTED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runTransition(ord.id, 'MARK_READY')}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A]/90 disabled:opacity-50"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      {ord.fulfillmentMode === 'SELF_PICKUP' ? 'Mark Ready for Pickup' : 'Start Packing'}
                    </button>
                  )}

                  {['ACCEPTED', 'PREPARING'].includes(ord.status) &&
                    ord.fulfillmentMode !== 'SELF_PICKUP' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'OUT_FOR_DELIVERY')}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#F59E0B] px-4 py-2 text-xs font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Out for Delivery
                      </button>
                    )}

                  {['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(
                    ord.status
                  ) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {ord.fulfillmentMode === 'SELF_PICKUP' && (
                        <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5">
                          <KeyRound className="h-3.5 w-3.5 text-[#10B981]" />
                          <input
                            maxLength={4}
                            placeholder="4-digit OTP"
                            value={otpInputs[ord.id] || ''}
                            onChange={(e) =>
                              setOtpInputs((prev) => ({ ...prev, [ord.id]: e.target.value }))
                            }
                            className="w-24 bg-transparent text-xs font-bold focus:outline-none"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'COMPLETE')}
                        className="rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
                      >
                        Verify & Complete Order
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}