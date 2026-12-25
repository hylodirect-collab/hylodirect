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
  RefreshCw,
  Phone,
  Download,
  Printer,
  Search,
  MapPin,
  ExternalLink,
  Share2,
  ChevronDown,
  ChevronUp,
  Calendar,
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
import {
  compareOrdersNewestFirst,
  isActiveActionableOrder,
} from '@/lib/orders/order-queue';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { CodeText } from '@/components/common/CodeText';
import { StoreProfile } from '@/types/catalog';
import { OrderRecord } from '@/types/order';
import { buildGoogleMapsPinUrl } from '@/lib/location/delivery-pin';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { ConfirmModal } from '@/components/common/ConfirmModal';

interface Props {
  store: StoreProfile;
  onStoreRefresh: () => Promise<void>;
  onPendingActionsCount?: (count: number) => void;
}

type SellerDateRange = 'all' | 'today' | '24h' | '7d' | '30d';
const SELLER_ACTIVE_ORDER_STATUSES = new Set([
  'PENDING_ACCEPTANCE',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'READY_FOR_PICKUP',
]);

function getDateRangeCutoff(range: SellerDateRange): number {
  const now = Date.now();
  if (range === 'today') {
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    return startOfDay.getTime();
  }
  if (range === '24h') return now - 24 * 60 * 60_000;
  if (range === '7d') return now - 7 * 24 * 60 * 60_000;
  if (range === '30d') return now - 30 * 24 * 60 * 60_000;
  return 0;
}

export function VendorOrdersQueue({ store, onStoreRefresh, onPendingActionsCount }: Props) {
  const isKn = useLocale() === 'kn';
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
  const [orderFilter, setOrderFilter] = useState<'active' | 'all' | 'completed' | 'disputed'>('active');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<SellerDateRange>('all');
  const [cutoffMs, setCutoffMs] = useState(0);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkAccepting, setBulkAccepting] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<OrderRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [noShowTarget, setNoShowTarget] = useState<{
    order: OrderRecord;
    action: 'MARK_CUSTOMER_UNREACHABLE' | 'MARK_PICKUP_NO_SHOW';
  } | null>(null);
  const [noShowAttemptNote, setNoShowAttemptNote] = useState('');
  const [expandedItemsIds, setExpandedItemsIds] = useState<Record<string, boolean>>({});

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
      | 'MARK_DELIVERED'
      | 'COMPLETE'
      | 'MARK_CUSTOMER_UNREACHABLE'
      | 'MARK_PICKUP_NO_SHOW',
    attemptNote?: string,
    reason?: string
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
          ...(attemptNote ? { attemptNote } : {}),
          ...(reason ? { rejectionReason: reason } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not update order.');
        return;
      }
      setFeedback(`Order ${orderId.slice(0, 8)} updated -> ${data.result?.status || action}`);
      if (action === 'MARK_CUSTOMER_UNREACHABLE' || action === 'MARK_PICKUP_NO_SHOW') {
        setNoShowTarget(null);
        setNoShowAttemptNote('');
      }
      if (action === 'REJECT') {
        setRejectTarget(null);
        setRejectionReason('');
      }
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
      `Total: ${formatInr(order.grandTotal)}`,
      `Address: ${address}${mapsUrl ? ` · ${mapsUrl}` : ''}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: `Order #${order.id.slice(0, 8)}`, text: details });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(details);
      setFeedback('Order details copied to clipboard.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not share or copy order details.');
    }
  };

  const activeOrders = orders.filter((order) =>
    isActiveActionableOrder(order) || SELLER_ACTIVE_ORDER_STATUSES.has(order.status) && order.status !== 'PENDING_ACCEPTANCE'
  );
  const completedOrders = orders.filter(
    (order) => order.status === 'DELIVERED' || order.status === 'COMPLETED'
  );
  const disputedOrders = orders.filter((order) => order.status === 'NO_SHOW_DISPUTED');
  const qLower = searchTerm.trim().toLowerCase();

  const visibleOrders = (
    orderFilter === 'all'
      ? orders
      : orderFilter === 'completed'
        ? completedOrders
        : orderFilter === 'disputed'
          ? disputedOrders
          : activeOrders
  )
    .filter((ord) => {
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
    })
    .sort(compareOrdersNewestFirst);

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
    if (status === 'DELIVERED' || status === 'COMPLETED' || status === 'READY_FOR_PICKUP') return 'success';
    if (status === 'PENDING_ACCEPTANCE') return 'warning';
    if (status === 'NO_SHOW_DISPUTED') return 'danger';
    if (['REJECTED', 'CANCELLED', 'AUTO_CANCELLED'].includes(status)) return 'danger';
    return 'brand';
  };
  const getStatusLabel = (status: string) => {
    const labels: Record<string, { en: string; kn: string }> = {
      PENDING_ACCEPTANCE: { en: 'Needs your response', kn: 'ನಿಮ್ಮ ಉತ್ತರ ಬೇಕು' },
      ACCEPTED: { en: 'Accepted · UPI due', kn: 'ಒಪ್ಪಲಾಗಿದೆ · UPI ಬಾಕಿ' },
      PREPARING: { en: 'Accepted · UPI due', kn: 'ಒಪ್ಪಲಾಗಿದೆ · UPI ಬಾಕಿ' },
      READY_FOR_PICKUP: { en: 'Ready for pickup', kn: 'ಪಿಕಪ್‌ಗೆ ಸಿದ್ಧ' },
      OUT_FOR_DELIVERY: { en: 'Out for delivery', kn: 'ಡೆಲಿವರಿಗೆ ಹೊರಟಿದೆ' },
      DELIVERED: { en: 'Delivered', kn: 'ತಲುಪಿಸಲಾಗಿದೆ' },
      COMPLETED: { en: 'Completed', kn: 'ಪೂರ್ಣಗೊಂಡಿದೆ' },
      AUTO_CANCELLED: { en: 'Auto-cancelled', kn: 'ಸ್ವಯಂ ರದ್ದು' },
      NO_SHOW_DISPUTED: { en: 'No-Show / Disputed', kn: 'ಬರದಿರುವಿಕೆ / ವಿವಾದ' },
      REJECTED: { en: 'Rejected', kn: 'ನಿರಾಕರಿಸಲಾಗಿದೆ' },
      CANCELLED: { en: 'Cancelled', kn: 'ರದ್ದಾಗಿದೆ' },
    };
    return labels[status]?.[isKn ? 'kn' : 'en'] || status;
  };

  return (
    <StickyContainer hasBottomBar={selectedOrderIds.length > 0} className="space-y-3.5">
      <StickyBar
        position="inline-top"
        ariaLabel="Order filters and export"
        className="space-y-2 !top-[3.375rem] !bg-white sm:!top-[3.75rem]"
      >
        {/* Row 1: Title + Refresh & Export buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-[#1E3A8A]">
              {isKn ? `ಆರ್ಡರ್‌ಗಳು (${orders.length})` : `Store orders (${orders.length})`}
            </h2>
            <p className="truncate text-xs text-slate-500">
              {isKn
                ? `${activeOrders.length} ಸಕ್ರಿಯ · ${completedOrders.length} ಪೂರ್ಣ`
                : `${activeOrders.length} active · ${completedOrders.length} completed`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={visibleOrders.length === 0}
              onClick={() => exportOrdersCsv()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Export CSV</span>
              <span className="sm:hidden">CSV</span>
            </button>
            <button
              type="button"
              aria-label={isKn ? 'ರಿಫ್ರೆಶ್' : 'Refresh orders'}
              onClick={() => {
                setLoading(true);
                void loadOrders(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold whitespace-nowrap text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{isKn ? 'ರಿಫ್ರೆಶ್' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Distinct Non-Overlapping Search + Date Filter & Padded Scrollable Tab Rail */}
        <div className="space-y-2">
          <div className="flex w-full items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={isKn ? 'ಗ್ರಾಹಕ, ಫೋನ್, ಆರ್ಡರ್ ID...' : 'Search customer, phone, ID...'}
                aria-label={isKn ? 'ಆರ್ಡರ್ ಹುಡುಕಿ' : 'Search orders'}
                className="min-h-[44px] w-full rounded-xl border border-slate-200/90 bg-slate-100/90 py-2 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#1E3A8A]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/10 sm:text-xs"
              />
            </div>
            <div className="shrink-0">
              <BrandedSelectField
                value={dateRange}
                onChange={(value) => {
                  const next = value as SellerDateRange;
                  setDateRange(next);
                  setCutoffMs(getDateRangeCutoff(next));
                }}
                aria-label={isKn ? 'ದಿನಾಂಕದ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ' : 'Filter orders by date'}
                title={isKn ? 'ದಿನಾಂಕ ಫಿಲ್ಟರ್' : 'Filter orders by date'}
                leading={<Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                options={[
                  { value: 'all', label: isKn ? 'ಎಲ್ಲಾ ದಿನಗಳು' : 'All dates' },
                  { value: 'today', label: isKn ? 'ಇಂದು' : 'Today' },
                  { value: '24h', label: isKn ? 'ಕಳೆದ 24ಗಂ' : 'Last 24h' },
                  { value: '7d', label: isKn ? '7 ದಿನಗಳು' : 'Last 7 days' },
                  { value: '30d', label: isKn ? '30 ದಿನಗಳು' : 'Last 30 days' },
                ]}
                className="!w-auto min-h-[44px] whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700"
              />
            </div>
          </div>

          <div className="relative -mx-1">
            <div
              role="group"
              aria-label={isKn ? 'ಆರ್ಡರ್ ಫಿಲ್ಟರ್' : 'Order filter'}
              className="flex items-center gap-1.5 overflow-x-auto px-1 pb-1 pr-8 whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {([
                ['active', isKn ? 'ಸಕ್ರಿಯ' : 'Active', activeOrders.length],
                ['completed', isKn ? 'ಪೂರ್ಣಗೊಂಡ' : 'Completed', completedOrders.length],
                ['all', isKn ? 'ಎಲ್ಲಾ' : 'All', orders.length],
                ['disputed', isKn ? 'ವಿವಾದಗಳು' : 'Disputed / No-Show', disputedOrders.length],
              ] as const).map(([filter, label, count]) => (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={orderFilter === filter}
                  onClick={() => setOrderFilter(filter)}
                  className={`hd-hit-expand inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-xs font-bold transition ${
                    orderFilter === filter
                      ? 'bg-[#1E3A8A] text-[#F59E0B] shadow-2xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{label}</span>
                  <span className="ml-1 opacity-80 tabular-nums">({count})</span>
                </button>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-white to-transparent"
            />
          </div>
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
            className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-700 shadow-xs"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <HyloOrderSkeleton count={3} />
      ) : visibleOrders.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
          <p className="text-sm font-semibold text-slate-600">
            {orderFilter === 'active'
              ? isKn
                ? 'ಈಗ ಯಾವುದೇ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ.'
                : 'No active orders right now.'
              : orderFilter === 'completed'
                ? isKn
                  ? 'ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್‌ಗಳು ಇನ್ನೂ ಇಲ್ಲ.'
                  : 'No completed orders yet.'
                : orderFilter === 'disputed'
                  ? isKn
                    ? 'ಯಾವುದೇ ವಿವಾದಿತ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ.'
                    : 'No disputed or no-show orders.'
                  : isKn
                    ? 'ಇನ್ನೂ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ.'
                    : 'No orders found yet.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadOrders(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-extrabold text-[#1E3A8A] hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isKn ? 'ರಿಫ್ರೆಶ್' : 'Refresh'}</span>
            </button>
            {orderFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setOrderFilter('all')}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
              >
                {isKn ? `ಎಲ್ಲವನ್ನೂ ನೋಡಿ (${orders.length})` : `View All (${orders.length})`}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleOrders.map((ord) => {
            const busy = busyOrderId === ord.id;
            const itemCount = ord.items?.length ?? 0;
            const itemsExpanded = expandedItemsIds[ord.id] ?? itemCount <= 2;
            const fulfillmentAddress =
              ord.fulfillmentMode === 'SELF_PICKUP'
                ? ord.storePickupAddress || 'Pickup at store'
                : ord.deliveryAddress || 'Address unavailable';
            return (
              <div
                key={ord.id}
                className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
              >
                {busy && (
                  <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs font-semibold text-[#1E3A8A]">
                    <HyloSpinner size="sm" label={null} />
                    <span>{isKn ? 'ಆರ್ಡರ್ ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...' : 'Updating order...'}</span>
                  </div>
                )}
                {/* Top Hierarchy Row: Checkbox + Order #ID · Customer | Status + Total */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-1.5">
                    <label className="flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center">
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
                        className="h-4.5 w-4.5 rounded border-slate-300 accent-[#1E3A8A]"
                      />
                    </label>
                    <div className="min-w-0 pt-1">
                      <p className="truncate text-sm font-extrabold text-slate-950">
                        #<CodeText>{ord.id.slice(0, 8)}</CodeText> · {ord.customerName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {ord.fulfillmentMode.replace('_', ' ')} · {ord.paymentStatus}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <StatusPill tone={getStatusTone(ord.status)}>{getStatusLabel(ord.status)}</StatusPill>
                    <p className="mt-1 whitespace-nowrap text-sm font-extrabold text-slate-950 tabular-nums">
                      {formatInr(ord.grandTotal)}
                    </p>
                  </div>
                </div>

                {/* Compact Address + Map Link + Grouped Utility Icon Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-2.5 py-2 text-xs text-slate-700">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words">
                      {fulfillmentAddress}
                      {ord.fulfillmentMode !== 'SELF_PICKUP' && ord.pincode
                        ? ` · ${ord.pincode}`
                        : ''}
                    </span>
                    {ord.deliveryLocation && ord.fulfillmentMode !== 'SELF_PICKUP' && (
                      <a
                        href={buildGoogleMapsPinUrl(ord.deliveryLocation)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={isKn ? 'ಗ್ರಾಹಕರ ಸ್ಥಳವನ್ನು ನಕ್ಷೆಯಲ್ಲಿ ತೆರೆಯಿರಿ' : 'Open customer location in Google Maps'}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 font-bold text-[#1E3A8A] hover:bg-blue-100"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        <span>{isKn ? 'ನಕ್ಷೆ' : 'Map'}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <a
                      href={`tel:${ord.customerPhone.replace(/[^\d+]/g, '')}`}
                      aria-label={isKn ? `${ord.customerName} ಗೆ ಕರೆ ಮಾಡಿ` : `Call ${ord.customerName}`}
                      title={isKn ? 'ಗ್ರಾಹಕರಿಗೆ ಕರೆ ಮಾಡಿ' : 'Call customer'}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#1E3A8A] hover:bg-slate-100"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      aria-label={isKn ? 'ಇನ್ವಾಯ್ಸ್ ಮುದ್ರಿಸಿ' : 'Print invoice'}
                      title={isKn ? 'ಇನ್ವಾಯ್ಸ್ ಮುದ್ರಿಸಿ' : 'Print invoice'}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    >
                      <Printer className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareOrder(ord)}
                      aria-label={isKn ? 'ಆರ್ಡರ್ ವಿವರಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ' : 'Share order details'}
                      title={isKn ? 'ಆರ್ಡರ್ ವಿವರಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ' : 'Share order details'}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Expandable Items Summary */}
                <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {itemCount > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedItemsIds((prev) => ({ ...prev, [ord.id]: !itemsExpanded }))
                      }
                      className="flex min-h-[36px] w-full items-center justify-between font-bold text-[#1E3A8A]"
                    >
                      <span>
                        {formatItemCount(itemCount, isKn ? 'kn' : 'en')}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {itemsExpanded ? (isKn ? 'ಮುಚ್ಚಿ' : 'Hide') : (isKn ? 'ನೋಡಿ' : 'Show')}
                        {itemsExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </span>
                    </button>
                  )}
                  {itemsExpanded && (
                    <div className={itemCount > 2 ? 'mt-1.5 border-t border-slate-200/70 pt-1.5' : ''}>
                      {ord.items?.map((i, idx) => (
                        <div key={`${i.storeItemId}-${idx}`} className="flex justify-between gap-2 py-0.5">
                          <span className="min-w-0 truncate">
                            {i.qty}× {i.name?.en} ({i.unit})
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums">₹{i.lineTotal}</span>
                        </div>
                      ))}
                    </div>
                  )}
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
                        onClick={() => {
                          setRejectionReason('');
                          setRejectTarget(ord);
                        }}
                        className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject Order
                      </button>
                    </>
                  )}

                  {ord.status === 'ACCEPTED' && ord.fulfillmentMode === 'SELF_PICKUP' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runTransition(ord.id, 'MARK_READY')}
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#1E3A8A] px-4 text-xs font-bold text-white hover:bg-[#1E3A8A]/90 disabled:opacity-50"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      Mark Ready for Pickup
                    </button>
                  )}

                  {(ord.status === 'ACCEPTED' || ord.status === 'PREPARING') &&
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
                            inputMode="numeric"
                            maxLength={4}
                            aria-label="4-digit pickup OTP"
                            placeholder="4-digit OTP"
                            value={otpInputs[ord.id] || ''}
                            onChange={(e) =>
                              setOtpInputs((prev) => ({ ...prev, [ord.id]: e.target.value }))
                            }
                            className="min-h-11 w-24 bg-transparent text-xs font-bold focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runTransition(
                            ord.id,
                            ord.fulfillmentMode === 'SELF_PICKUP' ? 'COMPLETE' : 'MARK_DELIVERED'
                          )
                        }
                        className="min-h-11 rounded-xl bg-[#10B981] px-4 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
                      >
                        {ord.fulfillmentMode === 'SELF_PICKUP'
                          ? 'Verify & Complete Order'
                          : 'Mark Delivered'}
                      </button>
                    </div>
                  )}
                  {!ord.cancellationRequested &&
                    ((ord.status === 'READY_FOR_PICKUP' && ord.fulfillmentMode === 'SELF_PICKUP') ||
                      (ord.status === 'OUT_FOR_DELIVERY' && ord.fulfillmentMode !== 'SELF_PICKUP')) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setNoShowAttemptNote('');
                          setNoShowTarget({
                            order: ord,
                            action:
                              ord.fulfillmentMode === 'SELF_PICKUP'
                                ? 'MARK_PICKUP_NO_SHOW'
                                : 'MARK_CUSTOMER_UNREACHABLE',
                          });
                        }}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {ord.fulfillmentMode === 'SELF_PICKUP'
                          ? isKn
                            ? 'ಪಿಕಪ್‌ಗೆ ಬರದಿರುವುದನ್ನು ಗುರುತಿಸಿ'
                            : 'Mark Pickup No-Show'
                          : isKn
                            ? 'ತಲುಪಲಾಗದ / ನಿರಾಕರಿಸಿದಂತೆ ಗುರುತಿಸಿ'
                            : 'Mark Unreachable / Rejected'}
                      </button>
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
        aboveDock
        itemLabel="orders selected"
        onClear={() => setSelectedOrderIds([])}
      >
        {orders.some((o) => selectedOrderIds.includes(o.id) && o.status === 'PENDING_ACCEPTANCE') && (
          <StickyButton
            variant="success"
            loading={bulkAccepting}
            loadingLabel="Accepting..."
            onClick={() => void handleBulkAccept()}
            className="min-h-11 px-3 py-1.5 text-xs"
          >
            Accept Pending
          </StickyButton>
        )}
        <StickyButton
          variant="secondary"
          onClick={() => exportOrdersCsv(orders.filter((o) => selectedOrderIds.includes(o.id)))}
          className="min-h-11 px-3 py-1.5 text-xs"
        >
          Export Selected
        </StickyButton>
      </StickyBulkActionBar>
      {noShowTarget && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/55 p-3 sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && busyOrderId !== noShowTarget.order.id) {
              setNoShowTarget(null);
              setNoShowAttemptNote('');
            }
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="no-show-dialog-title"
            onSubmit={(event) => {
              event.preventDefault();
              void runTransition(noShowTarget.order.id, noShowTarget.action, noShowAttemptNote);
            }}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div>
              <h2 id="no-show-dialog-title" className="text-base font-extrabold text-slate-950">
                {noShowTarget.action === 'MARK_PICKUP_NO_SHOW'
                  ? isKn
                    ? 'ಪಿಕಪ್‌ಗೆ ಬರದಿರುವುದನ್ನು ವರದಿ ಮಾಡಿ'
                    : 'Report pickup no-show'
                  : isKn
                    ? 'ಗ್ರಾಹಕರನ್ನು ಸಂಪರ್ಕಿಸಲಾಗದಿರುವುದನ್ನು ವರದಿ ಮಾಡಿ'
                    : 'Report customer unreachable'}
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                {isKn
                  ? `ಆರ್ಡರ್ #${noShowTarget.order.id.slice(0, 8)} ಅನ್ನು ಬರದಿರುವಿಕೆ / ವಿವಾದ ಎಂದು ಗುರುತಿಸಲಾಗುತ್ತದೆ. ಸಂಪರ್ಕ ಅಥವಾ ವಿತರಣೆಯ ಪ್ರಯತ್ನದ ವಿವರವನ್ನು ದಾಖಲಿಸಿ.`
                  : `Order #${noShowTarget.order.id.slice(0, 8)} will be marked No-Show / Disputed. Record an attempted contact or delivery detail.`}
              </p>
            </div>
            <label className="block text-xs font-bold text-slate-800">
              {isKn ? 'ಪ್ರಯತ್ನದ ಟಿಪ್ಪಣಿ (ಅಗತ್ಯ)' : 'Attempt note (required)'}
              <textarea
                autoFocus
                required
                minLength={3}
                maxLength={500}
                rows={4}
                value={noShowAttemptNote}
                onChange={(event) => setNoShowAttemptNote(event.target.value)}
                placeholder={
                  isKn
                    ? 'ಉದಾ: ಎರಡು ಬಾರಿ ಕರೆ ಮಾಡಿದೆ; ವಿತರಣಾ ವಿಳಾಸದಲ್ಲಿ ಉತ್ತರಿಸಲಿಲ್ಲ.'
                    : 'For example: Called twice; no answer at the delivery address.'
                }
                className="mt-1.5 w-full resize-y rounded-xl border border-slate-300 p-3 text-sm font-normal text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
              />
            </label>
            {errorMsg && (
              <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                {errorMsg}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyOrderId === noShowTarget.order.id}
                onClick={() => {
                  setNoShowTarget(null);
                  setNoShowAttemptNote('');
                }}
                className="min-h-11 rounded-xl border border-slate-300 px-4 text-xs font-bold text-slate-700 disabled:opacity-50"
              >
                {isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={
                  busyOrderId === noShowTarget.order.id || noShowAttemptNote.trim().length < 3
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-700 px-4 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {busyOrderId === noShowTarget.order.id && (
                  <HyloSpinner size="sm" label={null} />
                )}
                {isKn ? 'ವರದಿ ಸಲ್ಲಿಸಿ' : 'Submit report'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmModal
        open={Boolean(rejectTarget)}
        onClose={() => {
          setRejectTarget(null);
          setRejectionReason('');
        }}
        onConfirm={async () => {
          if (rejectTarget) {
            await runTransition(rejectTarget.id, 'REJECT', undefined, rejectionReason);
          }
        }}
        busy={Boolean(rejectTarget && busyOrderId === rejectTarget.id)}
        severity="danger"
        title="Reject Order"
        entityName={rejectTarget ? `#${rejectTarget.id.slice(0, 8)}` : undefined}
        description={
          <div className="space-y-2">
            <p>No advance payment has been charged. Add an optional reason for the customer.</p>
            <textarea
              maxLength={300}
              rows={3}
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
              placeholder="Rejection reason (optional)"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
          </div>
        }
        confirmLabel="Reject Order"
        cancelLabel="Keep Order"
      />
    </StickyContainer>
  );
}