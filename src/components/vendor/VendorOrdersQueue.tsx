'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  Check,
  X,
  PackageCheck,
  Truck,
  KeyRound,
  AlertTriangle,
  Wallet,
  RefreshCw,
} from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { StoreProfile } from '@/types/catalog';
import { OrderRecord } from '@/types/order';

interface Props {
  store: StoreProfile;
  onStoreRefresh: () => Promise<void>;
}

export function VendorOrdersQueue({ store, onStoreRefresh }: Props) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrders = async (runSweeper = true) => {
    setLoading(true);
    setErrorMsg(null);
    try {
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

      const list = Array.from(mergedMap.values()).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      setOrders(list);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load store orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders(true);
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
    } finally {
      setBusyOrderId(null);
    }
  };

  const duesBalance = Number(store.duesBalance || 0);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E3A8A]">Platform Dues Ledger</h2>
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
          <h2 className="text-base font-bold text-[#1E3A8A]">Store Orders Queue ({orders.length})</h2>
          <p className="text-[11px] text-slate-500">Store ID: {store.id}</p>
        </div>
        <button
          type="button"
          onClick={() => loadOrders(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync & Sweep Expired
        </button>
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
        <p className="text-sm text-slate-500">Loading orders...</p>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No orders found for Store ID <code className="text-xs">{store.id}</code> yet. Make sure you ordered from this exact store in an Incognito window (so the Customer login does not overwrite your Store Owner session).
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => {
            const busy = busyOrderId === ord.id;
            return (
              <div
                key={ord.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      Order #{ord.id.slice(0, 8)} - {ord.customerName} ({ord.customerPhone})
                    </p>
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
                    <span className="inline-block rounded-full bg-[#1E3A8A]/10 px-3 py-1 text-xs font-bold text-[#1E3A8A]">
                      {ord.status}
                    </span>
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