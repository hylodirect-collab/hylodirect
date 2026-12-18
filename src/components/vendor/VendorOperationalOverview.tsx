'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Boxes,
  Clock,
  PackagePlus,
  PlusCircle,
  RefreshCw,
  Settings2,
  ShoppingBag,
  AlertTriangle,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useLocale } from 'next-intl';
import type { StoreProfile } from '@/types/catalog';
import type { OrderRecord } from '@/types/order';
import { StoreOnboardingProgressCard } from '@/components/vendor/StoreOnboardingProgressCard';
import { GlowCard } from '@/components/common/GlowSystem';
import { DashboardCardSkeleton } from '@/components/common/HyloSkeletons';

interface VendorOperationalOverviewProps {
  store: StoreProfile;
  refreshSignal: number;
  onNavigateTab: (
    tab: 'overview' | 'orders' | 'inventory' | 'plan' | 'settings',
    inventorySubTab?: 'shelf' | 'master' | 'create_sku'
  ) => void;
  onRefreshAll: () => Promise<void>;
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
  onRefreshAll,
}: VendorOperationalOverviewProps) {
  const isKn = useLocale() === 'kn';
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [progressStats, setProgressStats] = useState<ProgressSummary | null>(null);

  const loadOrders = useCallback(async () => {
    setOrdersError(null);
    try {
      const res = await apiFetch(`/api/v1/vendor/orders?storeId=${encodeURIComponent(store.id)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load store metrics.');
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Failed to load orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, [store.id]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoadingOrders(true);
      void loadOrders();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadOrders, refreshSignal]);

  const activeOrders = orders.filter(
    (o) => !['DELIVERED', 'AUTO_CANCELLED', 'REJECTED', 'CANCELLED'].includes(o.status)
  );
  const pendingAcceptCount = orders.filter((o) => o.status === 'PENDING_ACCEPTANCE').length;
  const deliveredOrders = orders.filter((o) => o.status === 'DELIVERED');
  const totalSalesInr = deliveredOrders.reduce((acc, o) => acc + Number(o.grandTotal || 0), 0);

  return (
    <div className="space-y-5">
      {/* Guided Store Onboarding & Approval Lifecycle */}
      <StoreOnboardingProgressCard
        refreshSignal={refreshSignal}
        onGoToProducts={() => onNavigateTab('inventory', 'master')}
        onGoToSettings={() => onNavigateTab('settings')}
        onSubmitted={onRefreshAll}
        onProgressLoaded={(p) =>
          setProgressStats({
            productsCount: p.productsCount,
            approvedCount: p.approvedCount,
            draftCount: p.draftCount,
            pendingCount: p.pendingCount,
            changesRequestedCount: p.changesRequestedCount,
            outOfStockCount: p.outOfStockCount,
          })
        }
      />

      {/* Quick Operational Actions */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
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
              {pendingAcceptCount > 0 ? `${pendingAcceptCount} awaiting response` : `${activeOrders.length} active`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('settings')}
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
      {loadingOrders || !progressStats ? (
        <DashboardCardSkeleton count={4} />
      ) : ordersError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          <span>{ordersError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadingOrders(true);
              void loadOrders();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 font-bold text-red-700 shadow-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <GlowCard variant="subtle" className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {isKn ? 'ಒಟ್ಟು ಉತ್ಪನ್ನಗಳು' : 'Catalogue'}
              </span>
              <Boxes className="h-4 w-4 text-[#1E3A8A]" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">
              {progressStats.productsCount}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {progressStats.approvedCount} active · {progressStats.draftCount} draft
            </p>
          </GlowCard>

          <GlowCard
            variant={
              progressStats.pendingCount + progressStats.changesRequestedCount + progressStats.outOfStockCount > 0
                ? 'prominent'
                : 'subtle'
            }
            tone={
              progressStats.pendingCount + progressStats.changesRequestedCount + progressStats.outOfStockCount > 0
                ? 'amber'
                : 'emerald'
            }
            className="p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {isKn ? 'ಪರಿಶೀಲನೆ / ಎಚ್ಚರಿಕೆ' : 'Attention Needed'}
              </span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  progressStats.outOfStockCount > 0 || progressStats.changesRequestedCount > 0
                    ? 'text-amber-600'
                    : 'text-[#10B981]'
                }`}
              />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">
              {progressStats.pendingCount + progressStats.changesRequestedCount}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Pending review · {progressStats.outOfStockCount} out of stock
            </p>
          </GlowCard>

          <GlowCard
            variant={pendingAcceptCount > 0 ? 'prominent' : 'subtle'}
            tone="amber"
            className="p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {isKn ? 'ಸಕ್ರಿಯ ಆರ್ಡರ್' : 'Active Orders'}
              </span>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">{activeOrders.length}</p>
            <p className="mt-1 text-[11px] text-slate-500">
              {pendingAcceptCount > 0
                ? `${pendingAcceptCount} pending acceptance`
                : 'No unaccepted orders'}
            </p>
          </GlowCard>

          <GlowCard variant="subtle" tone="emerald" className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {isKn ? 'ಪೂರ್ಣ ಮಾರಾಟ' : 'Delivered Sales'}
              </span>
              <TrendingUp className="h-4 w-4 text-[#10B981]" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">
              ₹{totalSalesInr.toLocaleString('en-IN')}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Across {deliveredOrders.length} completed orders
            </p>
          </GlowCard>
        </div>
      )}
    </div>
  );
}
