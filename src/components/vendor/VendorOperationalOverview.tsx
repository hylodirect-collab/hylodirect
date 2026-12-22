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
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useLocale } from 'next-intl';
import type { StoreProfile } from '@/types/catalog';
import type { OrderRecord } from '@/types/order';
import { GlowCard } from '@/components/common/GlowSystem';
import { StatTile } from '@/components/common/BrandUI';
import { ConfirmModal } from '@/components/common/ConfirmModal';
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

function normalizeCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
}

interface DuesLedgerEntry {
  id: string;
  orderId?: string;
  commissionDue?: number;
  platformDeliveryDue?: number;
  totalAddedDues?: number;
  duesBalanceAfter?: number;
  createdAt?: string;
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
  const [duesSheetOpen, setDuesSheetOpen] = useState(false);
  const [duesLoading, setDuesLoading] = useState(false);
  const [duesError, setDuesError] = useState<string | null>(null);
  const [duesEntries, setDuesEntries] = useState<DuesLedgerEntry[]>([]);
  const [duesHasMore, setDuesHasMore] = useState(false);
  const [activeKpiModal, setActiveKpiModal] = useState<
    null | 'catalogue' | 'attention' | 'active_orders' | 'delivered_sales'
  >(null);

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
        productsCount: normalizeCount(result.productsCount),
        approvedCount: normalizeCount(result.approvedCount),
        draftCount: normalizeCount(result.draftCount),
        pendingCount: normalizeCount(result.pendingCount),
        changesRequestedCount: normalizeCount(result.changesRequestedCount),
        outOfStockCount: normalizeCount(result.outOfStockCount),
      });
    } catch (error) {
      setProgressError(
        error instanceof Error ? error.message : 'Could not load catalogue metrics.'
      );
    }
  }, []);

  const loadDuesBreakdown = useCallback(async () => {
    setDuesLoading(true);
    setDuesError(null);
    try {
      const response = await apiFetch(
        `/api/v1/vendor/dues?storeId=${encodeURIComponent(store.id)}`,
        { cache: 'no-store' }
      );
      const result = (await response.json()) as {
        entries?: DuesLedgerEntry[];
        hasMore?: boolean;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || 'Could not load dues breakdown.');
      setDuesEntries(Array.isArray(result.entries) ? result.entries : []);
      setDuesHasMore(Boolean(result.hasMore));
    } catch (error) {
      setDuesError(error instanceof Error ? error.message : 'Could not load dues breakdown.');
    } finally {
      setDuesLoading(false);
    }
  }, [store.id]);

  const openDuesBreakdown = () => {
    setDuesSheetOpen(true);
    void loadDuesBreakdown();
  };

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoadingOrders(true);
      void loadOrders();
      void loadProgress();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadOrders, loadProgress, refreshSignal]);

  const activeOrders = orders.filter((o) =>
    ['PENDING_ACCEPTANCE', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'].includes(
      o.status
    )
  );
  const pendingAcceptCount = pendingAcceptanceCount;
  const pendingActionCount = pendingAcceptanceCount + cancellationRequestCount;
  const deliveredOrders = orders.filter((o) => o.status === 'COMPLETED');
  const totalSalesInr = deliveredOrders.reduce((acc, o) => acc + Number(o.grandTotal || 0), 0);
  const outOfStockCount = progressStats?.outOfStockCount ?? 0;
  const reviewItemCount =
    (progressStats?.pendingCount ?? 0) + (progressStats?.changesRequestedCount ?? 0);
  const attentionCount = outOfStockCount + reviewItemCount;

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
  const currentDues = Number(store.duesBalance || 0);
  const duesWarning = Boolean(store.isPausedForDues) || currentDues >= 400;

  return (
    <div className="space-y-3.5">
      {pendingActionCount > 0 && (
        <button
          type="button"
          onClick={() => onNavigateTab('orders')}
          className="flex min-h-[56px] w-full flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-left shadow-xs"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold text-amber-950">
                {pendingActionLabel}
              </span>
              <span className="block truncate text-xs font-medium text-amber-900">
                {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ' : 'Review pending orders and cancellation requests'}
              </span>
            </span>
          </span>
          <span className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl bg-amber-700 px-3 text-xs font-extrabold text-white">
            {isKn ? 'ತೆರೆಯಿರಿ' : 'Open Orders'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      )}

      {duesWarning ? (
        <GlowCard
          variant="prominent"
          tone="amber"
          className="space-y-2.5 p-3.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                <Wallet className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-slate-950">
                  {isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ ಎಚ್ಚರಿಕೆ' : 'Platform Dues Warning'}
                </h2>
                <p className="text-xs text-slate-600">
                  {isKn ? 'INR 500 ಮಿತಿಯ ಹತ್ತಿರವಿದೆ' : 'Near auto-pause limit of INR 500'}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-extrabold text-amber-950">
              {store.isPausedForDues ? 'Paused' : 'Near limit'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-lg font-extrabold tabular-nums text-slate-950">
              INR {currentDues.toLocaleString('en-IN')} <span className="text-xs font-semibold text-slate-500">/ 500</span>
            </p>
            <button
              type="button"
              onClick={openDuesBreakdown}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 text-xs font-extrabold text-[#1E3A8A] hover:bg-amber-50"
            >
              {isKn ? 'ವಿವರಗಳು' : 'Breakdown'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </GlowCard>
      ) : (
        <button
          type="button"
          onClick={openDuesBreakdown}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border border-emerald-200/90 bg-emerald-50/45 px-3.5 py-2 text-left text-xs transition hover:bg-emerald-50"
        >
          <span className="flex min-w-0 items-center gap-2 font-extrabold text-slate-900">
            <Wallet className="h-4 w-4 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
            <span className="truncate tabular-nums">
              {isKn
                ? `ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ: INR ${currentDues.toLocaleString('en-IN')} · ಮಿತಿ INR 500`
                : `Platform Dues: INR ${currentDues.toLocaleString('en-IN')} · Limit INR 500`}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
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
            <p className="text-xs text-slate-500">1-click catalogue add</p>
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
            <p className="text-xs text-slate-500">Custom product & photos</p>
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
            <p className="text-xs text-slate-500">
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
            <p className="text-xs text-slate-500">Logo, hours & UPI</p>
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
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <StatTile
            label={isKn ? 'ಒಟ್ಟು ಉತ್ಪನ್ನಗಳು' : 'Catalogue'}
            value={progressStats.productsCount}
            subtext={
              isKn
                ? `${progressStats.approvedCount} ಸಕ್ರಿಯ · ${progressStats.draftCount} ಕರಡು`
                : `${progressStats.approvedCount} active · ${progressStats.draftCount} draft`
            }
            icon={<Boxes className="h-4 w-4 text-[#1E3A8A]" />}
            onClick={() => setActiveKpiModal('catalogue')}
          />

          <StatTile
            label={isKn ? 'ಪರಿಶೀಲನೆ' : 'Attention'}
            value={attentionCount}
            tone={attentionCount > 0 ? 'amber' : 'emerald'}
            subtext={
              isKn
                ? `${outOfStockCount} ಸ್ಟಾಕ್ ಇಲ್ಲ · ${reviewItemCount} ಪರಿಶೀಲನೆಗೆ`
                : `${outOfStockCount} out of stock · ${reviewItemCount} review`
            }
            icon={
              <AlertTriangle
                className={`h-4 w-4 ${attentionCount > 0 ? 'text-amber-600' : 'text-[#10B981]'}`}
              />
            }
            onClick={() => setActiveKpiModal('attention')}
          />

          <StatTile
            label={isKn ? 'ಸಕ್ರಿಯ ಆರ್ಡರ್' : 'Active Orders'}
            value={activeOrders.length}
            tone={pendingAcceptCount > 0 ? 'amber' : 'default'}
            subtext={
              pendingAcceptCount > 0
                ? `${pendingAcceptCount} pending accept`
                : 'No unaccepted orders'
            }
            icon={<Clock className="h-4 w-4 text-amber-600" />}
            onClick={() => setActiveKpiModal('active_orders')}
          />

          <StatTile
            label={isKn ? 'ಪೂರ್ಣ ಮಾರಾಟ' : 'Delivered Sales'}
            value={`₹${totalSalesInr.toLocaleString('en-IN')}`}
            tone="emerald"
            subtext={`${deliveredOrders.length} completed orders`}
            icon={<TrendingUp className="h-4 w-4 text-[#10B981]" />}
            onClick={() => setActiveKpiModal('delivered_sales')}
          />
        </div>
      )}

      <ConfirmModal
        open={Boolean(activeKpiModal)}
        onClose={() => setActiveKpiModal(null)}
        onConfirm={() => {
          const target = activeKpiModal;
          setActiveKpiModal(null);
          if (target === 'catalogue') onNavigateTab('inventory', 'shelf');
          else if (target === 'attention')
            onNavigateTab('inventory', outOfStockCount > 0 ? 'restock' : 'shelf');
          else if (target === 'active_orders' || target === 'delivered_sales')
            onNavigateTab('orders');
        }}
        title={
          activeKpiModal === 'catalogue'
            ? isKn
              ? 'ಉತ್ಪನ್ನಗಳ ಸಾರಾಂಶ'
              : 'Catalogue Breakdown'
            : activeKpiModal === 'attention'
              ? isKn
                ? 'ಗಮನ ಹರಿಸಬೇಕಾದವು'
                : 'Attention Items'
              : activeKpiModal === 'active_orders'
                ? isKn
                  ? 'ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳು'
                  : 'Active Orders Breakdown'
                : isKn
                  ? 'ಪೂರ್ಣಗೊಂಡ ಮಾರಾಟ'
                  : 'Delivered Sales Summary'
        }
        confirmLabel={
          activeKpiModal === 'catalogue' || activeKpiModal === 'attention'
            ? isKn
              ? 'ದಾಸ್ತಾನು ತೆರೆಯಿರಿ'
              : 'Open Inventory'
            : isKn
              ? 'ಆರ್ಡರ್‌ಗಳಿಗೆ ಹೋಗಿ'
              : 'Open Orders'
        }
        cancelLabel={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
        description={
          activeKpiModal === 'catalogue' && progressStats ? (
            <div className="space-y-1.5 text-xs">
              <p>Active live items: <strong>{progressStats.approvedCount}</strong></p>
              <p>Draft items: <strong>{progressStats.draftCount}</strong></p>
              <p>Pending review: <strong>{progressStats.pendingCount}</strong></p>
              <p>Out of stock: <strong>{progressStats.outOfStockCount}</strong></p>
            </div>
          ) : activeKpiModal === 'attention' && progressStats ? (
            <div className="space-y-1.5 text-xs">
              <p>Out-of-stock SKUs: <strong>{outOfStockCount}</strong></p>
              <p>Changes requested by Admin: <strong>{progressStats.changesRequestedCount}</strong></p>
              <p>Awaiting approval: <strong>{progressStats.pendingCount}</strong></p>
            </div>
          ) : activeKpiModal === 'active_orders' ? (
            <div className="space-y-1.5 text-xs">
              <p>Total active orders: <strong>{activeOrders.length}</strong></p>
              <p>Pending acceptance: <strong>{pendingAcceptCount}</strong></p>
              <p>Cancellation requests: <strong>{cancellationRequestCount}</strong></p>
              {activeOrders.slice(0, 5).map((ord) => (
                <p key={ord.id} className="truncate text-slate-600">
                  • #{ord.id.slice(0, 8)} · {ord.customerName} (₹{ord.grandTotal})
                </p>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5 text-xs">
              <p>Delivered orders loaded: <strong>{deliveredOrders.length}</strong></p>
              <p>Gross delivered sales: <strong>₹{totalSalesInr.toLocaleString('en-IN')}</strong></p>
              {deliveredOrders.slice(0, 5).map((ord) => (
                <p key={ord.id} className="truncate text-slate-600">
                  • #{ord.id.slice(0, 8)} · {ord.customerName} (₹{ord.grandTotal})
                </p>
              ))}
            </div>
          )
        }
      />

      {duesSheetOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close dues breakdown"
            onClick={() => setDuesSheetOpen(false)}
            className="absolute inset-0 cursor-default"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="vendor-dues-breakdown-title"
            className="relative z-10 flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 id="vendor-dues-breakdown-title" className="text-base font-extrabold text-slate-950">
                  {isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ ವಿವರ' : 'Platform Dues Breakdown'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {isKn ? 'ಇತ್ತೀಚಿನ 10 ಲೆಡ್ಜರ್ ದಾಖಲೆಗಳು' : 'Latest 10 ledger entries'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setDuesSheetOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </header>

            <div className="overflow-y-auto px-5 py-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
              {duesLoading ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  {isKn ? 'ಲೆಡ್ಜರ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ…' : 'Loading ledger…'}
                </div>
              ) : duesError ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  <p>{duesError}</p>
                  <button
                    type="button"
                    onClick={() => void loadDuesBreakdown()}
                    className="mt-3 min-h-11 rounded-xl bg-white px-4 font-bold text-red-700 shadow-xs"
                  >
                    {isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}
                  </button>
                </div>
              ) : duesEntries.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  {isKn ? 'ಇನ್ನೂ ಬಾಕಿ ದಾಖಲೆಗಳಿಲ್ಲ.' : 'No dues ledger entries yet.'}
                </p>
              ) : (
                <ul className="space-y-3">
                  {duesEntries.map((entry) => (
                    <li key={entry.id} className="rounded-2xl border border-slate-200 p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {isKn ? 'ಆರ್ಡರ್' : 'Order'} {entry.orderId || entry.id}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {entry.createdAt
                              ? new Date(entry.createdAt).toLocaleString(isKn ? 'kn-IN' : 'en-IN')
                              : isKn ? 'ದಿನಾಂಕ ಲಭ್ಯವಿಲ್ಲ' : 'Date unavailable'}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold text-slate-900">
                          ₹{Number(entry.totalAddedDues ?? 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span>Fee ₹{Number(entry.commissionDue ?? 0).toLocaleString('en-IN')}</span>
                        <span>
                          Delivery ₹{Number(entry.platformDeliveryDue ?? 0).toLocaleString('en-IN')}
                        </span>
                        {entry.duesBalanceAfter !== undefined && (
                          <span>
                            {isKn ? 'ಉಳಿಕೆ' : 'Balance'} ₹
                            {Number(entry.duesBalanceAfter).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!duesLoading && !duesError && duesHasMore && (
                <p className="mt-4 text-center text-xs text-slate-500">
                  {isKn
                    ? 'ಹಳೆಯ ದಾಖಲೆಗಳನ್ನು ಇಲ್ಲಿ ಲೋಡ್ ಮಾಡಿಲ್ಲ.'
                    : 'Older history is not loaded here.'}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
