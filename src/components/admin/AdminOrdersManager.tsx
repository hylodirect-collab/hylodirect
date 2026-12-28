'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloActionLoader } from '@/components/common/HyloLoaders';
import { BrandedSelectField, type BrandedSelectOption } from '@/components/common/BrandedSelectionSheet';
import { AdminListPaginator, type AdminPageSize } from '@/components/admin/AdminListPaginator';
import { apiFetch } from '@/lib/api/client';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { buildGoogleMapsPinUrl } from '@/lib/location/delivery-pin';
import { compareOrdersNewestFirst, getOrderDisplayNumber } from '@/lib/orders/order-queue';
import type { OrderRecord } from '@/types/order';

interface Props {
  onDataChanged?: () => void;
  onPendingOrdersCountChange?: (count: number) => void;
  canResolveOrders?: boolean;
}

type OrderWithMeta = OrderRecord & {
  adminDisputeNote?: string;
  cancellationReason?: string;
  cancellationCode?: string;
};

type AdminOrderView = 'action_needed' | 'active' | 'exceptions' | 'all';
interface AdminOrderCounts {
  actionNeeded: number;
  active: number;
  exceptions: number;
  all: number;
  pendingAcceptance?: number;
}

function resolveOrderCancellationInfo(ord: OrderWithMeta): {
  code: string;
  label: string;
  detail: string;
} | null {
  if (!['AUTO_CANCELLED', 'CANCELLED', 'REJECTED'].includes(ord.status)) return null;

  if (ord.cancellationReason && ord.cancellationReason.trim()) {
    const code = ord.cancellationCode || ord.status;
    return {
      code,
      label:
        code === 'SLA_TIMEOUT'
          ? 'Auto-cancelled · SLA timeout'
          : code === 'STORE_CLOSED'
            ? 'Auto-cancelled · Store closed'
            : code === 'PAYMENT_FAILED'
              ? 'Auto-cancelled · Payment failed'
              : code === 'OUT_OF_STOCK'
                ? 'Auto-cancelled · Out of stock'
                : ord.status === 'AUTO_CANCELLED'
                  ? 'Auto-cancelled'
                  : ord.status === 'REJECTED'
                    ? 'Rejected by store'
                    : 'Cancelled',
      detail: ord.cancellationReason.trim(),
    };
  }

  if (ord.status === 'AUTO_CANCELLED') {
    if (ord.acceptDeadlineAt && ord.updatedAt && ord.acceptDeadlineAt <= ord.updatedAt) {
      return {
        code: 'SLA_TIMEOUT',
        label: 'Auto-cancelled · SLA timeout',
        detail: `Store did not respond within ${ord.autoCancelMinutes || 20}m acceptance deadline.`,
      };
    }
    return {
      code: 'UNAVAILABLE',
      label: 'Auto-cancelled · Reason unavailable',
      detail: 'Reason unavailable (legacy auto-cancel record).',
    };
  }

  if (ord.status === 'REJECTED') {
    return {
      code: 'STORE_REJECTED',
      label: 'Rejected by store',
      detail: ord.adminDisputeNote || 'Store could not fulfill the order before acceptance.',
    };
  }

  return {
    code: 'CANCELLED',
    label: 'Cancelled',
    detail: ord.adminDisputeNote || 'Reason unavailable.',
  };
}

export function AdminOrdersManager({
  onDataChanged,
  onPendingOrdersCountChange,
  canResolveOrders = true,
}: Props) {
  const [orders, setOrders] = useState<OrderWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<AdminOrderView>('action_needed');
  const [counts, setCounts] = useState<AdminOrderCounts | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageSize, setPageSize] = useState<AdminPageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderRecord | null>(null);
  const [cancelNote, setCancelNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchInput.trim().toLowerCase()), 260);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadOrders = useCallback(
    async (cursor?: string | null) => {
      if (cursor) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ limit: '20', view });
        if (cursor) qs.set('cursor', cursor);
        const res = await apiFetch(`/api/v1/admin/orders?${qs.toString()}`);
        const data = (await res.json()) as {
          orders?: OrderWithMeta[];
          nextCursor?: string | null;
          hasMore?: boolean;
          counts?: AdminOrderCounts;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Failed to load orders.');
        setOrders((prev) => (cursor ? [...prev, ...(data.orders || [])] : data.orders || []));
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
        if (data.counts) {
          setCounts(data.counts);
          if (typeof data.counts.pendingAcceptance === 'number') {
            onPendingOrdersCountChange?.(data.counts.pendingAcceptance);
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load orders.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [view, onPendingOrdersCountChange]
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadOrders();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadOrders]);

  const filtered = useMemo(() => {
    return orders
      .filter((o) => {
        if (!debouncedQuery) return true;
        return (
          o.id.toLowerCase().includes(debouncedQuery) ||
          getOrderDisplayNumber(o).toLowerCase().includes(debouncedQuery) ||
          (o.storeName?.en || '').toLowerCase().includes(debouncedQuery) ||
          (o.customerName || '').toLowerCase().includes(debouncedQuery) ||
          (o.customerPhone || '').includes(debouncedQuery)
        );
      })
      .sort(compareOrdersNewestFirst);
  }, [orders, debouncedQuery]);

  const viewOptions = useMemo<BrandedSelectOption[]>(
    () => [
      {
        value: 'action_needed',
        label: `Action Needed (Default)${counts ? ` (${counts.actionNeeded})` : ''}`,
      },
      {
        value: 'active',
        label: `Active / Unfulfilled${counts ? ` (${counts.active})` : ''}`,
      },
      {
        value: 'exceptions',
        label: `Auto-Cancelled / Exceptions${counts ? ` (${counts.exceptions})` : ''}`,
      },
      { value: 'all', label: `All Orders${counts ? ` (${counts.all})` : ''}` },
    ],
    [counts]
  );

  const handleCancelAndRestore = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    setError(null);
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/admin/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: cancelTarget.id,
          action: 'CANCEL_AND_RESTORE',
          note: cancelNote.trim() || 'Cancelled by Admin Support',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not cancel order.');
      setToast(`Order #${getOrderDisplayNumber(cancelTarget)} cancelled & stock restored.`);
      setCancelTarget(null);
      setCancelNote('');
      await loadOrders();
      onDataChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Order resolution failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => {
              setCurrentPage(1);
              setSearchInput(e.target.value);
            }}
            placeholder="Search ID, store, or phone..."
            className="min-h-[42px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 pr-10 pl-9 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <BrandedSelectField
          title="Filter Admin Orders"
          ariaLabel="Filter by order group"
          value={view}
          options={viewOptions}
          onChange={(nextView) => {
            setCurrentPage(1);
            setView(nextView as AdminOrderView);
          }}
          className="min-w-[220px] flex-1 sm:flex-initial"
        />

        <button
          type="button"
          onClick={() => void loadOrders()}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-bold text-rose-800 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
          <ClipboardList className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
            {view === 'action_needed'
              ? 'No orders need action right now'
              : 'No matching orders'}
          </p>
          {view === 'action_needed' && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCurrentPage(1);
                  setView('exceptions');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-medium text-amber-900 transition hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
              >
                Auto-Cancelled / Exceptions ({counts?.exceptions ?? 0})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCurrentPage(1);
                  setView('all');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-[#1E3A8A] transition hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300"
              >
                All Orders ({counts?.all ?? 0})
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="min-h-[220px] max-h-[calc(100dvh-19rem)] flex-1 space-y-2.5 overflow-y-auto touch-pan-y pr-0.5">
            {(() => {
              const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
              const safePage = Math.min(currentPage, totalPages);
              const startIdx = (safePage - 1) * pageSize;
              return filtered.slice(startIdx, startIdx + pageSize);
            })().map((ord) => {
            const isFinal = ['DELIVERED', 'CANCELLED', 'REJECTED', 'AUTO_CANCELLED'].includes(ord.status);
            const isStuck =
              ord.status === 'PENDING_ACCEPTANCE' &&
              ord.acceptDeadlineAt &&
              ord.acceptDeadlineAt <= new Date().toISOString();
            const cancelInfo = resolveOrderCancellationInfo(ord);
            const expanded = expandedOrderId === ord.id;

            return (
              <div
                key={ord.id}
                className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                        #{getOrderDisplayNumber(ord)}
                      </span>
                      {isStuck && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-900/45 px-2 py-0.5 text-[11px] font-extrabold text-rose-800 dark:text-rose-300">
                          <AlertTriangle className="h-3 w-3" /> Past Deadline
                        </span>
                      )}
                    </div>
                    <p className="flex items-center gap-1.5 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                      <Store className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                      <span className="truncate">{ord.storeName?.en || ord.storeId}</span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {ord.customerName} ({ord.customerPhone}) · {ord.fulfillmentMode.replace(/_/g, ' ')}
                    </p>
                    {ord.deliveryAddress && ord.fulfillmentMode !== 'SELF_PICKUP' && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ord.deliveryAddress} ({ord.pincode})
                      </p>
                    )}
                    {ord.deliveryLocation && ord.fulfillmentMode !== 'SELF_PICKUP' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 px-2.5 py-1.5 text-xs">
                        <span className="inline-flex min-w-0 items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                          <span className="truncate">
                            {ord.deliveryLocation.label ||
                              ord.deliveryAddress ||
                              `Delivery pin (${ord.pincode || '581205'})`}
                          </span>
                        </span>
                        <a
                          href={buildGoogleMapsPinUrl(ord.deliveryLocation)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-[11px] font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
                        >
                          <span>Open in Google Maps</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
                    <p className="whitespace-nowrap text-base font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                      {formatInr(ord.grandTotal)}
                    </p>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        ord.status === 'DELIVERED' || ord.status === 'COMPLETED'
                          ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                          : ord.status === 'PENDING_ACCEPTANCE' || ord.status === 'ACCEPTED' || ord.status === 'PREPARING'
                            ? 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                            : ord.status === 'AUTO_CANCELLED' || ord.status === 'REJECTED' || ord.status === 'CANCELLED'
                              ? 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cancelInfo
                        ? cancelInfo.label
                        : ord.status === 'PREPARING'
                          ? 'ACCEPTED'
                          : ord.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>

                {cancelInfo && (
                  <p className="rounded-xl border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/55 px-3 py-1.5 text-xs font-semibold text-rose-900 dark:text-rose-200">
                    Cancellation Reason: {cancelInfo.detail}
                  </p>
                )}

                {ord.status === 'NO_SHOW_DISPUTED' && (
                  <p className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-950 dark:text-amber-200">
                    No-Show / Disputed · {ord.noShowType === 'PICKUP_NO_SHOW' ? 'Pickup no-show' : 'Customer unreachable'}
                    {ord.noShowAttemptNote ? ` · Attempt: ${ord.noShowAttemptNote}` : ''}
                    {ord.noShowReportedAt
                      ? ` · Reported ${new Date(ord.noShowReportedAt).toLocaleString('en-IN')}`
                      : ''}
                  </p>
                )}

                {ord.adminDisputeNote && (
                  <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Admin Note: {ord.adminDisputeNote}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                  <button
                    type="button"
                    onClick={() => setExpandedOrderId(expanded ? null : ord.id)}
                    className="inline-flex min-h-[36px] items-center gap-1 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:underline"
                  >
                    {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    {expanded ? 'Hide Order Details' : `View Details (${formatItemCount(ord.items?.length || 0, 'en')})`}
                  </button>

                  {!isFinal && canResolveOrders && (
                    <button
                      type="button"
                      onClick={() => {
                        setCancelTarget(ord);
                        setCancelNote('');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 text-xs font-extrabold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Cancel &amp; Restore Stock
                    </button>
                  )}
                </div>

                {expanded && (
                  <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3 text-xs">
                    <div className="grid gap-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                      <span>
                        Placed: <strong className="text-slate-800 dark:text-slate-200">{ord.createdAt ? new Date(ord.createdAt).toLocaleString('en-IN') : '—'}</strong>
                      </span>
                      <span>
                        Accept Deadline: <strong className="text-slate-800 dark:text-slate-200">{ord.acceptDeadlineAt ? new Date(ord.acceptDeadlineAt).toLocaleString('en-IN') : '—'}</strong>
                      </span>
                      {cancelInfo && (
                        <span className="sm:col-span-2 text-rose-800 dark:text-rose-300">
                          Cancellation Detail: <strong>{cancelInfo.label}</strong> — {cancelInfo.detail}
                        </span>
                      )}
                    </div>
                    <ul className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5">
                      {(ord.items || []).map((it, idx) => (
                        <li key={`${it.storeItemId}_${idx}`} className="flex items-center justify-between py-1.5 text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {it.qty} × {it.name?.en || it.storeItemId} ({it.unit})
                          </span>
                          <span className="whitespace-nowrap font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatInr(it.lineTotal)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}

          </div>

          <AdminListPaginator
            totalFiltered={filtered.length}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setCurrentPage(1);
              setPageSize(size);
            }}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            itemLabel="orders"
            hasMoreServer={hasMore && Boolean(nextCursor)}
            loadingMore={loadingMore}
            onLoadMoreServer={() => {
              if (nextCursor) void loadOrders(nextCursor);
            }}
          />
        </div>
      )}

      <HyloActionLoader
        open={busy}
        message="Cancelling order & restoring stock..."
        submessage="Please wait while inventory is updated."
      />
      <ConfirmModal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        busy={busy}
        severity="danger"
        title={`Cancel order #${cancelTarget ? getOrderDisplayNumber(cancelTarget) : ''}?`}
        entityName={cancelTarget?.storeName?.en}
        description="Cancels the order, atomically restores any deducted item/bundle stock, and notifies both customer and store owner."
        confirmLabel="Cancel Order & Restore Stock"
        onConfirm={handleCancelAndRestore}
      >
        <input
          value={cancelNote}
          onChange={(e) => setCancelNote(e.target.value)}
          placeholder="Optional escalation/resolution note..."
          className="mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        />
      </ConfirmModal>
    </div>
  );
}
