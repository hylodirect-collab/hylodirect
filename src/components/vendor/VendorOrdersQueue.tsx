'use client';

import { HyloOrderSkeleton } from '@/components/common/HyloSkeletons';

import { useEffect, useState } from 'react';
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
  Download,
  Printer,
  Search,
  MapPin,
  ExternalLink,
  MessageCircle,
} from 'lucide-react';
import {
  StickyBar,
  StickyBulkActionBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';
import { StatusPill } from '@/components/common/BrandUI';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { apiFetch } from '@/lib/api/client';
import { StoreProfile } from '@/types/catalog';
import { OrderRecord } from '@/types/order';
import { buildGoogleMapsPinUrl, formatCoordinates } from '@/lib/location/delivery-pin';
import { OrderChatSheet } from '@/components/common/OrderChatSheet';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';

interface Props {
  store: StoreProfile;
  onStoreRefresh: () => Promise<void>;
  onPendingActionsCount?: (count: number) => void;
}

export function VendorOrdersQueue({ store, onStoreRefresh, onPendingActionsCount }: Props) {
  const isKn = useLocale() === 'kn';
  const { user } = useAuthSession();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orderFilter, setOrderFilter] = useState<'active' | 'all' | 'completed'>('active');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d'>('all');
  const [cutoffMs, setCutoffMs] = useState(0);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkAccepting, setBulkAccepting] = useState(false);
  const [chatOrderTarget, setChatOrderTarget] = useState<OrderRecord | null>(null);

  const fetchOrders = async (
    runSweeper = true,
    cursor?: string
  ): Promise<{
    orders: OrderRecord[];
    nextCursor: string | null;
    hasMore: boolean;
    pendingActionsCount: number;
  }> => {
    if (runSweeper) {
      const sweepResponse = await apiFetch('/api/v1/orders/sweep-expired', { method: 'POST' });
      if (!sweepResponse.ok) {
        const result = (await sweepResponse.json()) as { error?: string };
        throw new Error(result.error || 'Could not refresh expired orders.');
      }
    }

    const params = new URLSearchParams({ storeId: store.id });
    if (cursor) params.set('cursor', cursor);
    const response = await apiFetch(`/api/v1/vendor/orders?${params.toString()}`);
    const result = (await response.json()) as {
      orders?: OrderRecord[];
      nextCursor?: string | null;
      hasMore?: boolean;
      pendingAcceptanceCount?: number;
      cancellationRequestCount?: number;
      error?: string;
    };
    if (!response.ok) throw new Error(result.error || 'Failed to load store orders.');
    return {
      orders: result.orders || [],
      nextCursor: result.nextCursor || null,
      hasMore: Boolean(result.hasMore),
      pendingActionsCount:
        Number(result.pendingAcceptanceCount || 0) +
        Number(result.cancellationRequestCount || 0),
    };
  };

  const loadOrders = async (runSweeper = true, cursor?: string, append = false) => {
    if (append) setLoadingMoreOrders(true);
    try {
      const page = await fetchOrders(runSweeper, cursor);
      setErrorMsg(null);
      setOrders((previous) => {
        if (!append) return page.orders;
        const seen = new Set(previous.map((order) => order.id));
        return [
          ...previous,
          ...page.orders.filter((order) => !seen.has(order.id)),
        ];
      });
      setNextCursor(page.nextCursor);
      setHasMoreOrders(page.hasMore);
      setPendingActionsCount(page.pendingActionsCount);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to load store orders.');
    } finally {
      if (append) setLoadingMoreOrders(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void fetchOrders(true)
      .then((page) => {
        if (!active) return;
        setOrders(page.orders);
        setNextCursor(page.nextCursor);
        setHasMoreOrders(page.hasMore);
        setPendingActionsCount(page.pendingActionsCount);
        setErrorMsg(null);
      })
      .catch((error: unknown) => {
        if (active) setErrorMsg(error instanceof Error ? error.message : 'Failed to load store orders.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchOrders(false)
          .then((page) => {
            if (active) {
              setOrders(page.orders);
              setNextCursor(page.nextCursor);
              setHasMoreOrders(page.hasMore);
              setPendingActionsCount(page.pendingActionsCount);
              setErrorMsg(null);
            }
          })
          .catch((error: unknown) => {
            if (active) {
              setErrorMsg(
                error instanceof Error ? error.message : 'Failed to refresh store orders.'
              );
            }
          });
      }
    }, 20000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.id]);

  useEffect(() => {
    onPendingActionsCount?.(pendingActionsCount);
  }, [onPendingActionsCount, pendingActionsCount]);

  const runTransition = async (
    orderId: string,
    action:
      | 'ACCEPT'
      | 'REJECT'
      | 'ACCEPT_CANCELLATION'
      | 'DECLINE_CANCELLATION'
      | 'MARK_READY'
      | 'OUT_FOR_DELIVERY'
      | 'COMPLETE'
  ) => {
    setBusyOrderId(orderId);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/orders/transition', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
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

  const handleShareOrder = async (order: OrderRecord) => {
    const address =
      order.fulfillmentMode === 'SELF_PICKUP'
        ? order.storePickupAddress || 'Pickup at store'
        : order.deliveryAddress || 'Address unavailable';
    const mapsUrl =
      order.deliveryLocation && order.fulfillmentMode !== 'SELF_PICKUP'
        ? buildGoogleMapsPinUrl(order.deliveryLocation)
        : '';
    const details = [
      `Order #${order.id.slice(0, 8)}`,
      `Store: ${store.name?.en || store.id}`,
      `Customer: ${order.customerName} · ${order.customerPhone}`,
      `Mode: ${order.fulfillmentMode.replace(/_/g, ' ')}`,
      `Items: ${order.items.map((item) => `${item.qty}x ${item.name?.en} (${item.unit})`).join(', ')}`,
      `Total: INR ${order.grandTotal}`,
      `Address: ${address}${mapsUrl ? ` · ${mapsUrl}` : ''}`,
    ].join('\n');

    try {
      if (navigator.share) {
        await navigator.share({ title: `Order #${order.id.slice(0, 8)}`, text: details });
      } else {
        await navigator.clipboard.writeText(details);
        setFeedback('Order details copied to clipboard.');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setErrorMsg(error instanceof Error ? error.message : 'Could not share order details.');
    }
  };

  const duesBalance = Number(store.duesBalance || 0);
  const activeOrders = orders.filter(
    (order) => !['DELIVERED', 'AUTO_CANCELLED', 'REJECTED', 'CANCELLED'].includes(order.status)
  );
  const completedOrders = orders.filter((order) => order.status === 'DELIVERED');
  const qLower = searchTerm.trim().toLowerCase();

  const visibleOrders = (
    orderFilter === 'all'
      ? orders
      : orderFilter === 'completed'
        ? completedOrders
        : activeOrders
  ).filter((ord) => {
    if (cutoffMs > 0 && ord.createdAt) {
      const ts = Date.parse(ord.createdAt);
      if (!Number.isNaN(ts) && ts < cutoffMs) return false;
    }
    if (!qLower) return true;
    return (
      ord.id.toLowerCase().includes(qLower) ||
      String(ord.customerName || '').toLowerCase().includes(qLower) ||
      String(ord.customerPhone || '').toLowerCase().includes(qLower)
    );
  });

  const exportOrdersCsv = (subset?: OrderRecord[]) => {
    const src = subset && subset.length > 0 ? subset : visibleOrders;
    const rows = [
      ['orderId', 'customerName', 'customerPhone', 'mode', 'status', 'grandTotal', 'createdAt'],
      ...src.map((o) => [
        o.id,
        o.customerName || '',
        o.customerPhone || '',
        o.fulfillmentMode,
        o.status,
        String(o.grandTotal),
        o.createdAt || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${store.id}-orders.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkAccept = async () => {
    const pendingTargets = orders.filter(
      (o) => selectedOrderIds.includes(o.id) && o.status === 'PENDING_ACCEPTANCE'
    );
    if (pendingTargets.length === 0) return;
    setBulkAccepting(true);
    setErrorMsg(null);
    try {
      await Promise.all(
        pendingTargets.map((o) =>
          apiFetch('/api/v1/orders/transition', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: o.id, action: 'ACCEPT', pickupOtp: '' }),
          })
        )
      );
      setFeedback(`Accepted ${pendingTargets.length} pending order(s).`);
      setSelectedOrderIds([]);
      await loadOrders(false);
      await onStoreRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk accept failed.');
    } finally {
      setBulkAccepting(false);
    }
  };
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
    <StickyContainer hasBottomBar={selectedOrderIds.length > 0} className="space-y-5">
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

      <StickyBar position="inline-top" ariaLabel="Order filters and export" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1E3A8A]">{isKn ? `ಆರ್ಡರ್‌ಗಳು (${orders.length})` : `Store orders (${orders.length})`}</h2>
            <p className="text-[11px] text-slate-500">
              {isKn ? `${activeOrders.length} ಸಕ್ರಿಯ · ${completedOrders.length} ಪೂರ್ಣ` : `${activeOrders.length} active · ${completedOrders.length} completed`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={visibleOrders.length === 0}
              onClick={() => exportOrdersCsv()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadOrders(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {isKn ? 'ರಿಫ್ರೆಶ್' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={isKn ? 'ಆರ್ಡರ್ ಫಿಲ್ಟರ್' : 'Order filter'} className="flex flex-wrap gap-1.5">
            {([
              ['active', isKn ? 'ಸಕ್ರಿಯ' : 'Active', activeOrders.length],
              ['all', isKn ? 'ಎಲ್ಲಾ' : 'All', orders.length],
              ['completed', isKn ? 'ಪೂರ್ಣಗೊಂಡ' : 'Completed', completedOrders.length],
            ] as const).map(([filter, label, count]) => (
              <button
                key={filter}
                type="button"
                aria-pressed={orderFilter === filter}
                onClick={() => setOrderFilter(filter)}
                className={`min-h-9 rounded-xl px-3 text-xs font-bold ${
                  orderFilter === filter
                    ? 'bg-[#1E3A8A] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {label} <span className="ml-1 opacity-75">{count}</span>
              </button>
            ))}
          </div>
          <div className="relative min-w-44 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer, phone, order ID..."
              className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs"
            />
          </div>
          <select
            value={dateRange}
            onChange={(e) => {
              const next = e.target.value as 'all' | 'today' | '7d';
              setDateRange(next);
              setCutoffMs(
                next === 'today'
                  ? Date.now() - 86400000
                  : next === '7d'
                    ? Date.now() - 7 * 86400000
                    : 0
              );
            }}
            aria-label="Filter orders by date"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
          >
            <option value="all">All dates</option>
            <option value="today">Last 24h</option>
            <option value="7d">Last 7 days</option>
          </select>
        </div>
      </StickyBar>

      {feedback && (
        <p className="rounded-xl bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
          {feedback}
        </p>
      )}
      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadOrders(true);
            }}
            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 shadow-xs"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <HyloOrderSkeleton count={3} />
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
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select order ${ord.id.slice(0, 8)}`}
                      checked={selectedOrderIds.includes(ord.id)}
                      onChange={(e) =>
                        setSelectedOrderIds((prev) =>
                          e.target.checked
                            ? [...prev, ord.id]
                            : prev.filter((id) => id !== ord.id)
                        )
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#1E3A8A]"
                    />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {isKn ? 'ಆರ್ಡರ್' : 'Order'} #{ord.id.slice(0, 8)} - {ord.customerName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <a href={`tel:${ord.customerPhone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-[#1E3A8A]">
                          <Phone className="h-3.5 w-3.5" />
                          {ord.customerPhone}
                        </a>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print Invoice
                        </button>
                        {['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(
                          ord.status
                        ) && (
                          <button
                            type="button"
                            onClick={() => setChatOrderTarget(ord)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-[#1E3A8A]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Chat
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleShareOrder(ord)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Share
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Mode: <strong>{ord.fulfillmentMode.replace('_', ' ')}</strong> - Payment:{' '}
                        <strong>{ord.paymentStatus}</strong>
                      </p>
                      {ord.deliveryAddress && (
                        <p className="mt-0.5 text-xs text-slate-600">
                          Address: {ord.deliveryAddress} ({ord.pincode})
                        </p>
                      )}
                      {ord.deliveryLocation && ord.fulfillmentMode === 'STORE_DELIVERY' && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-2.5 py-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-[#1E3A8A]">
                            <MapPin className="h-3.5 w-3.5 text-[#F59E0B]" />
                            {formatCoordinates(ord.deliveryLocation)}
                          </span>
                          {ord.deliveryLocation.label && (
                            <span className="text-slate-600">· {ord.deliveryLocation.label}</span>
                          )}
                          <a
                            href={buildGoogleMapsPinUrl(ord.deliveryLocation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#1E3A8A] px-2.5 py-1 font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
                          >
                            <span>{isKn ? 'Google Maps ನಲ್ಲಿ ತೆರೆಯಿರಿ' : 'Open in Google Maps'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                      {ord.deliveryLocation && ord.fulfillmentMode === 'SYSTEM_DELIVERY' && (
                        <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                          <MapPin className="mr-1 inline h-3 w-3" />
                          {isKn
                            ? 'ಗ್ರಾಹಕರ ನಕ್ಷೆ ಪಿನ್ ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್‌ಗೆ ಹಂಚಲಾಗಿದೆ.'
                            : 'Customer map pin shared with HyloDirect Runner dispatch.'}
                        </p>
                      )}
                    </div>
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

                {ord.cancellationRequested && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
                  <p className="text-sm font-extrabold text-amber-950">
                    Cancellation request · awaiting store decision
                  </p>
                  {ord.cancellationRequestReason && (
                    <p className="mt-1 text-xs text-amber-900">
                      Customer reason: {ord.cancellationRequestReason}
                    </p>
                  )}
                </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                {ord.cancellationRequested ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runTransition(ord.id, 'ACCEPT_CANCELLATION')}
                      className="min-h-11 rounded-xl bg-rose-700 px-4 text-xs font-extrabold text-white disabled:opacity-50"
                    >
                      Accept Cancellation
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runTransition(ord.id, 'DECLINE_CANCELLATION')}
                      className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-extrabold text-slate-800 disabled:opacity-50"
                    >
                      Decline Request
                    </button>
                  </>
                ) : (
                  <>
                  {ord.status === 'PENDING_ACCEPTANCE' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'ACCEPT')}
                        className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#10B981] px-4 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept & Lock Order
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'REJECT')}
                        className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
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
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#1E3A8A] px-4 text-xs font-bold text-white hover:bg-[#1E3A8A]/90 disabled:opacity-50"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      {ord.fulfillmentMode === 'SELF_PICKUP' ? 'Mark Ready for Pickup' : 'Start Packing'}
                    </button>
                  )}

                  {ord.status === 'PREPARING' &&
                    ord.fulfillmentMode !== 'SELF_PICKUP' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'OUT_FOR_DELIVERY')}
                        className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#F59E0B] px-4 text-xs font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Out for Delivery
                      </button>
                    )}

                  {((ord.status === 'READY_FOR_PICKUP' && ord.fulfillmentMode === 'SELF_PICKUP') ||
                    (ord.status === 'OUT_FOR_DELIVERY' && ord.fulfillmentMode !== 'SELF_PICKUP')) && (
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
                            className="min-h-11 w-24 bg-transparent text-xs font-bold focus:outline-none"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runTransition(ord.id, 'COMPLETE')}
                        className="min-h-11 rounded-xl bg-[#10B981] px-4 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
                      >
                        Verify & Complete Order
                      </button>
                    </div>
                  )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMoreOrders && nextCursor && (
        <button
          type="button"
          disabled={loadingMoreOrders}
          onClick={() => void loadOrders(false, nextCursor, true)}
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-[#1E3A8A] disabled:opacity-50"
        >
          {loadingMoreOrders
            ? (isKn ? 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...' : 'Loading older orders...')
            : (isKn ? 'ಹಳೆಯ ಆರ್ಡರ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಿ' : 'Load Older Orders')}
        </button>
      )}

      <StickyBulkActionBar
        selectedCount={selectedOrderIds.length}
        itemLabel="orders selected"
        onClear={() => setSelectedOrderIds([])}
      >
        {orders.some((o) => selectedOrderIds.includes(o.id) && o.status === 'PENDING_ACCEPTANCE') && (
          <StickyButton
            variant="success"
            loading={bulkAccepting}
            loadingLabel="Accepting..."
            onClick={() => void handleBulkAccept()}
            className="min-h-9 px-3 py-1.5 text-[11px]"
          >
            Accept Pending
          </StickyButton>
        )}
        <StickyButton
          variant="secondary"
          onClick={() => exportOrdersCsv(orders.filter((o) => selectedOrderIds.includes(o.id)))}
          className="min-h-9 px-3 py-1.5 text-[11px]"
        >
          Export Selected
        </StickyButton>
      </StickyBulkActionBar>
      {chatOrderTarget && user && (
        <OrderChatSheet
          order={chatOrderTarget}
          viewerUid={user.uid}
          locale={isKn ? 'kn' : 'en'}
          onClose={() => setChatOrderTarget(null)}
        />
      )}
    </StickyContainer>
  );
}