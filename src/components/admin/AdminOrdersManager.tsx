'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardList,
  RefreshCw,
  Search,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { apiFetch } from '@/lib/api/client';
import type { OrderRecord } from '@/types/order';

interface Props {
  onDataChanged?: () => void;
  canResolveOrders?: boolean;
}

export function AdminOrdersManager({ onDataChanged, canResolveOrders = true }: Props) {
  const [orders, setOrders] = useState<Array<OrderRecord & { adminDisputeNote?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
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
      if (!cursor) setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ limit: '15', status: statusFilter });
        if (cursor) qs.set('cursor', cursor);
        const res = await apiFetch(`/api/v1/admin/orders?${qs.toString()}`);
        const data = (await res.json()) as {
          orders?: Array<OrderRecord & { adminDisputeNote?: string }>;
          nextCursor?: string | null;
          hasMore?: boolean;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Failed to load orders.');
        setOrders((prev) => (cursor ? [...prev, ...(data.orders || [])] : data.orders || []));
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load orders.');
      } finally {
        setLoading(false);
      }
    },
    [statusFilter]
  );

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const filtered = useMemo(() => {
    if (!debouncedQuery) return orders;
    return orders.filter(
      (o) =>
        o.id.toLowerCase().includes(debouncedQuery) ||
        (o.storeName?.en || '').toLowerCase().includes(debouncedQuery) ||
        (o.customerName || '').toLowerCase().includes(debouncedQuery) ||
        (o.customerPhone || '').includes(debouncedQuery)
    );
  }, [orders, debouncedQuery]);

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
      setToast(`Order #HD-${cancelTarget.id.slice(0, 8).toUpperCase()} cancelled & stock restored.`);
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search order ID, store, customer phone..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-10 pl-9 text-xs text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by order status"
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800"
        >
          <option value="all">All Statuses</option>
          <option value="PENDING_ACCEPTANCE">Pending Acceptance</option>
          <option value="ACCEPTED">Accepted (UPI Requested)</option>
          <option value="PREPARING">Preparing</option>
          <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
          <option value="DELIVERED">Delivered</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="AUTO_CANCELLED">Auto-Cancelled</option>
          <option value="REJECTED">Rejected</option>
        </select>

        <button
          type="button"
          onClick={() => void loadOrders()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
          {toast}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <ClipboardList className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-bold text-slate-700">No matching orders</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => {
            const isFinal = ['DELIVERED', 'CANCELLED', 'REJECTED', 'AUTO_CANCELLED'].includes(ord.status);
            const isStuck =
              ord.status === 'PENDING_ACCEPTANCE' &&
              ord.acceptDeadlineAt &&
              ord.acceptDeadlineAt <= new Date().toISOString();
            return (
              <div
                key={ord.id}
                className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#1E3A8A]">
                        #HD-{ord.id.slice(0, 8).toUpperCase()}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          ord.status === 'DELIVERED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : ord.status === 'PENDING_ACCEPTANCE' || ord.status === 'ACCEPTED'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {ord.status}
                      </span>
                      {isStuck && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-800">
                          <AlertTriangle className="h-3 w-3" /> Past Deadline
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-slate-950">
                      <Store className="h-3.5 w-3.5 text-[#1E3A8A]" />
                      {ord.storeName?.en || ord.storeId}
                    </p>
                    <p className="text-xs text-slate-600">
                      {ord.customerName} ({ord.customerPhone}) · {ord.fulfillmentMode.replace(/_/g, ' ')}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-base font-extrabold text-[#1E3A8A] tabular-nums">
                      ₹{ord.grandTotal}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {ord.paymentStatus}
                    </p>
                  </div>
                </div>

                {ord.adminDisputeNote && (
                  <p className="rounded-xl bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
                    Admin Note: {ord.adminDisputeNote}
                  </p>
                )}

                {!isFinal && canResolveOrders && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCancelTarget(ord);
                        setCancelNote('');
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Cancel & Restore Stock
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {hasMore && nextCursor && (
            <button
              type="button"
              onClick={() => void loadOrders(nextCursor)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-[#1E3A8A] hover:bg-slate-50"
            >
              Load More Orders
            </button>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        busy={busy}
        severity="danger"
        title={`Cancel order #HD-${cancelTarget?.id.slice(0, 8).toUpperCase() || ''}?`}
        entityName={cancelTarget?.storeName?.en}
        description="Cancels the order, atomically restores any deducted item/bundle stock, and notifies both customer and store owner."
        confirmLabel="Cancel Order & Restore Stock"
        onConfirm={handleCancelAndRestore}
      >
        <input
          value={cancelNote}
          onChange={(e) => setCancelNote(e.target.value)}
          placeholder="Optional escalation/resolution note..."
          className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
        />
      </ConfirmModal>
    </div>
  );
}
