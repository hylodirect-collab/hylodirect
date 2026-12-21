'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Clock,
  PackagePlus,
  PlusCircle,
  RefreshCw,
  Settings2,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useLocale } from 'next-intl';
import type { StoreProfile } from '@/types/catalog';
import type { OrderRecord } from '@/types/order';
import { GlowCard } from '@/components/common/GlowSystem';
import { DashboardCardSkeleton } from '@/components/common/HyloSkeletons';

interface VendorOperationalOverviewProps {
  store: StoreProfile;
  refreshSignal: number;
  onNavigateTab: (
    tab: 'overview' | 'orders' | 'inventory' | 'plan' | 'settings',
    inventorySubTab?: 'shelf' | 'master' | 'create_sku' | 'bundles' | 'restock'
  ) => void;
  onOpenStoreSubView?: (subView: 'profile' | 'availability' | 'banners' | 'theme' | 'account') => void;
  onPendingActionsCount?: (count: number) => void;
}

interface ProgressSummary {
  productsCount: number;
  approvedCount: number;
  draftCount: number;
  pendingCount: number;
  changesRequestedCount: number;
  outOfStockCount: number;
}

export function VendorOperationalOverview({
  store,
  refreshSignal,
  onNavigateTab,
  onOpenStoreSubView,
  onPendingActionsCount,
}: VendorOperationalOverviewProps) {
  const isKn = useLocale() === 'kn';
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [pendingAcceptanceCount, setPendingAcceptanceCount] = useState(0);
  const [cancellationRequestCount, setCancellationRequestCount] = useState(0);
  const [progressStats, setProgressStats] = useState<ProgressSummary | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setOrdersError(null);
    try {
      const res = await apiFetch(`/api/v1/vendor/orders?storeId=${encodeURIComponent(store.id)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        orders?: OrderRecord[];
        pendingAcceptanceCount?: number;
        cancellationRequestCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load store metrics.');
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setPendingAcceptanceCount(Number(data.pendingAcceptanceCount || 0));
      setCancellationRequestCount(Number(data.cancellationRequestCount || 0));
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Failed to load orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, [store.id]);

  const loadProgress = useCallback(async () => {
    setProgressError(null);
    try {
      const response = await apiFetch('/api/v1/vendor/onboarding/progress', {
        cache: 'no-store',
      });
      const result = (await response.json()) as ProgressSummary & { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not load catalogue metrics.');
      setProgressStats({
        productsCount: result.productsCount,
        approvedCount: result.approvedCount,
        draftCount: result.draftCount,
        pendingCount: result.pendingCount,
        changesRequestedCount: result.changesRequestedCount,
        outOfStockCount: result.outOfStockCount,
      });
    } catch (error) {
      setProgressError(
        error instanceof Error ? error.message : 'Could not load catalogue metrics.'
      );
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoadingOrders(true);
      void loadOrders();
      void loadProgress();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadOrders, loadProgress, refreshSignal]);

  const activeOrders = orders.filter(
    (o) => !['DELIVERED', 'AUTO_CANCELLED', 'REJECTED', 'CANCELLED'].includes(o.status)
  );
  const pendingAcceptCount = pendingAcceptanceCount;
  const pendingActionCount = pendingAcceptanceCount + cancellationRequestCount;
  const deliveredOrders = orders.filter((o) => o.status === 'DELIVERED');
  const totalSalesInr = deliveredOrders.reduce((acc, o) => acc + Number(o.grandTotal || 0), 0);
  const attentionCount =
    (progressStats?.outOfStockCount || 0) +
    (progressStats?.pendingCount || 0) +
    (progressStats?.changesRequestedCount || 0);

  useEffect(() => {
    onPendingActionsCount?.(pendingActionCount);
  }, [onPendingActionsCount, pendingActionCount]);

  const pendingCancellationCount = cancellationRequestCount;
  const pendingActionLabel = [
    pendingAcceptCount > 0
      ? `${pendingAcceptCount} ${pendingAcceptCount === 1 ? 'order needs' : 'orders need'} your action`
      : '',
    pendingCancellationCount > 0
      ? `${pendingCancellationCount} cancellation ${pendingCancellationCount === 1 ? 'request' : 'requests'}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-5">
      {store.isApproved && (
        <p className="text-[11px] font-semibold text-slate-500">
          {isKn ? 'ಅನುಮೋದಿತ ಮತ್ತು ಲೈವ್' : 'Approved & Live'} · {store.id}
        </p>
      )}
      {pendingActionCount > 0 && (
        <button
          type="button"
          onClick={() => onNavigateTab('orders')}
          className="motion-safe:animate-pulse flex min-h-20 w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-left shadow-xs motion-reduce:animate-none"
        >
          <span className="flex min-w-0 items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              <span className="block text-sm font-extrabold text-amber-950">
                {pendingActionLabel}
              </span>
              <span className="mt-1 block text-xs font-semibold text-amber-900">
                {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ' : 'Review pending orders and cancellation requests'}
              </span>
            </span>
          </span>
          <span className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-amber-700 px-4 text-xs font-extrabold text-white">
            {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ' : 'Open Orders'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      )}

      {progressStats && progressStats.outOfStockCount > 0 && (
        <button
          type="button"
          onClick={() => onNavigateTab('inventory', 'restock')}
          className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-left"
        >
          <span className="text-xs font-bold text-rose-900">
            {progressStats.outOfStockCount} {isKn ? 'ಶೆಲ್ಫ್ ಐಟಂಗಳು ಸ್ಟಾಕ್ ಇಲ್ಲ' : `shelf ${progressStats.outOfStockCount === 1 ? 'item' : 'items'} out of stock`}
          </span>
          <span className="text-xs font-extrabold text-rose-800">
            {isKn ? 'ಸ್ಟಾಕ್ ತುಂಬಿಸಿ' : 'Restock Shelf →'}
          </span>
        </button>
      )}

      {/* Quick Operational Actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigateTab('inventory', 'master')}
          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
            <PackagePlus className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900">
              {isKn ? 'ಮಾಸ್ಟರ್‌ನಿಂದ ಸೇರಿಸಿ' : 'Add from Master'}
            </p>
            <p className="text-[11px] text-slate-500">1-click catalogue add</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('inventory', 'create_sku')}
          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-[#10B981]/50 hover:shadow-sm"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#10B981]/10 text-[#10B981]">
            <PlusCircle className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900">
              {isKn ? 'ಹೊಸ SKU ರಚಿಸಿ' : 'Create New SKU'}
            </p>
            <p className="text-[11px] text-slate-500">Custom product & photos</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('orders')}
          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-[#F59E0B] hover:shadow-sm"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/15 text-amber-700">
            <ShoppingBag className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900">
              {isKn ? 'ಆರ್ಡರ್‌ಗಳು' : 'Manage Orders'}
            </p>
            <p className="text-[11px] text-slate-500">
              {pendingActionCount > 0
                ? `${pendingActionCount} need action`
                : `${activeOrders.length} active`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenStoreSubView
              ? onOpenStoreSubView('profile')
              : onNavigateTab('settings')
          }
          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-slate-300 hover:shadow-sm"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Settings2 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900">
              {isKn ? 'ಅಂಗಡಿ ಸೆಟ್ಟಿಂಗ್' : 'Store & Bank'}
            </p>
            <p className="text-[11px] text-slate-500">Logo, hours & UPI</p>
          </div>
        </button>
      </div>

      {/* Live Executive KPIs */}
      {ordersError || progressError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          <span>{ordersError || progressError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadingOrders(true);
              void loadOrders();
              void loadProgress();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 font-bold text-red-700 shadow-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : loadingOrders || !progressStats ? (
        <DashboardCardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-3.5">
          <GlowCard variant="subtle" className="flex min-h-[116px] flex-col justify-between p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                {isKn ? 'ಒಟ್ಟು ಉತ್ಪನ್ನಗಳು' : 'Catalogue'}
              </span>
              <Boxes className="h-4 w-4 shrink-0 text-[#1E3A8A]" />
            </div>
            <div>
              <p className="mt-2 text-2xl font-extrabold leading-none text-slate-950 tabular-nums">
                {progressStats.productsCount}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                {progressStats.approvedCount} active · {progressStats.draftCount} draft
              </p>
            </div>
          </GlowCard>

          <GlowCard
            variant={attentionCount > 0 ? 'prominent' : 'subtle'}
            tone={attentionCount > 0 ? 'amber' : 'emerald'}
            className="flex min-h-[116px] flex-col justify-between p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                {isKn ? 'ಪರಿಶೀಲನೆ / ಎಚ್ಚರಿಕೆ' : 'Attention'}
              </span>
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  attentionCount > 0 ? 'text-amber-600' : 'text-[#10B981]'
                }`}
              />
            </div>
            <div>
              <p className="mt-2 text-2xl font-extrabold leading-none text-slate-950 tabular-nums">
                {attentionCount}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                {progressStats.outOfStockCount} out of stock ·{' '}
                {progressStats.pendingCount + progressStats.changesRequestedCount} review items
              </p>
            </div>
          </GlowCard>

          <GlowCard
            variant={pendingAcceptCount > 0 ? 'prominent' : 'subtle'}
            tone="amber"
            className="flex min-h-[116px] flex-col justify-between p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                {isKn ? 'ಸಕ್ರಿಯ ಆರ್ಡರ್' : 'Active Orders'}
              </span>
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
            </div>
            <div>
              <p className="mt-2 text-2xl font-extrabold leading-none text-slate-950 tabular-nums">
                {activeOrders.length}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                {pendingAcceptCount > 0
                  ? `${pendingAcceptCount} pending accept`
                  : 'No unaccepted orders'}
              </p>
            </div>
          </GlowCard>

          <GlowCard variant="subtle" tone="emerald" className="flex min-h-[116px] flex-col justify-between p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                {isKn ? 'ಪೂರ್ಣ ಮಾರಾಟ' : 'Delivered Sales'}
              </span>
              <TrendingUp className="h-4 w-4 shrink-0 text-[#10B981]" />
            </div>
            <div>
              <p className="mt-2 text-2xl font-extrabold leading-none text-slate-950 tabular-nums">
                ₹{totalSalesInr.toLocaleString('en-IN')}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                {deliveredOrders.length} completed orders
              </p>
            </div>
          </GlowCard>
        </div>
      )}
    </div>
  );
}
