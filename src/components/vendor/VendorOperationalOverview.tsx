'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Circle,
  Clock,
  PackagePlus,
  PlusCircle,
  RefreshCw,
  Settings2,
  ShoppingBag,
  Sparkles,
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
    inventorySubTab?: 'shelf' | 'master' | 'create_sku' | 'bundles'
  ) => void;
  onOpenStoreSubView?: (subView: 'profile' | 'availability' | 'banners' | 'theme' | 'account') => void;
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
  onOpenStoreSubView,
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

  const optionalChecklistItems = [
    {
      id: 'branding',
      done: Boolean(store.logoUrl && store.bannerUrl),
      labelEn: 'Add Store Logo & Cover Banner',
      labelKn: 'ಅಂಗಡಿ ಲೋಗೋ & ಬ್ಯಾನರ್ ಸೇರಿಸಿ',
      onClick: () =>
        onOpenStoreSubView ? onOpenStoreSubView('profile') : onNavigateTab('settings'),
    },
    {
      id: 'location',
      done: Boolean(store.place?.landmark || store.place?.googleMapsUrl),
      labelEn: 'Add Landmark & Google Maps Pin',
      labelKn: 'ಗುರುತು & Google Maps ಲಿಂಕ್ ಸೇರಿಸಿ',
      onClick: () =>
        onOpenStoreSubView ? onOpenStoreSubView('profile') : onNavigateTab('settings'),
    },
    {
      id: 'schedule',
      done: Boolean(store.schedule?.enabled || store.place?.openingHours),
      labelEn: 'Confirm Hours & Auto Open/Close Schedule',
      labelKn: 'ತೆರೆಯುವ ಸಮಯ & ಸ್ವಯಂ ವೇಳಾಪಟ್ಟಿ ಹೊಂದಿಸಿ',
      onClick: () =>
        onOpenStoreSubView ? onOpenStoreSubView('availability') : onNavigateTab('settings'),
    },
    {
      id: 'bank',
      done: Boolean(store.bankDetails?.accountNumberMasked),
      labelEn: 'Add Bank Settlement Details (Optional)',
      labelKn: 'ಬ್ಯಾಂಕ್ ವಿವರಗಳನ್ನು ಸೇರಿಸಿ (ಐಚ್ಛಿಕ)',
      onClick: () =>
        onOpenStoreSubView ? onOpenStoreSubView('profile') : onNavigateTab('settings'),
    },
    {
      id: 'theme',
      done: Boolean(store.theme?.accentHex),
      labelEn: 'Customize Storefront Theme & Alerts',
      labelKn: 'ಅಂಗಡಿ ಥೀಮ್ & ಎಚ್ಚರಿಕೆಗಳನ್ನು ಹೊಂದಿಸಿ',
      onClick: () =>
        onOpenStoreSubView ? onOpenStoreSubView('theme') : onNavigateTab('settings'),
    },
  ];
  const checklistDoneCount = optionalChecklistItems.filter((item) => item.done).length;

  const nextBestAction = (() => {
    if (pendingAcceptCount > 0) {
      return {
        tone: 'amber' as const,
        badge: isKn ? 'ತಕ್ಷಣದ ಕ್ರಮ' : 'Action Required',
        title: isKn
          ? `${pendingAcceptCount} ಹೊಸ ಆರ್ಡರ್‌ಗಳು ನಿಮ್ಮ ಒಪ್ಪಿಗೆಗಾಗಿ ಕಾಯುತ್ತಿವೆ`
          : `${pendingAcceptCount} incoming ${pendingAcceptCount === 1 ? 'order needs' : 'orders need'} your confirmation`,
        cta: isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ' : 'Review Orders',
        onClick: () => onNavigateTab('orders'),
      };
    }
    if (progressStats && progressStats.changesRequestedCount > 0) {
      return {
        tone: 'amber' as const,
        badge: isKn ? 'ತಿದ್ದುಪಡಿ ಅಗತ್ಯ' : 'Moderation Feedback',
        title: isKn
          ? `${progressStats.changesRequestedCount} ಉತ್ಪನ್ನಗಳಿಗೆ ತಿದ್ದುಪಡಿ ಬೇಕಾಗಿದೆ`
          : `${progressStats.changesRequestedCount} product(s) need updates before going live`,
        cta: isKn ? 'ದಾಸ್ತಾನು ಸರಿಪಡಿಸಿ' : 'Fix Products',
        onClick: () => onNavigateTab('inventory', 'shelf'),
      };
    }
    if (progressStats && progressStats.outOfStockCount > 0) {
      return {
        tone: 'amber' as const,
        badge: isKn ? 'ಸ್ಟಾಕ್ ಎಚ್ಚರಿಕೆ' : 'Stock Alert',
        title: isKn
          ? `${progressStats.outOfStockCount} ಉತ್ಪನ್ನಗಳು ಸ್ಟಾಕ್ ಮುಗಿದಿವೆ`
          : `${progressStats.outOfStockCount} shelf item(s) are out of stock`,
        cta: isKn ? 'ಸ್ಟಾಕ್ ನವೀಕರಿಸಿ' : 'Restock Shelf',
        onClick: () => onNavigateTab('inventory', 'shelf'),
      };
    }
    if (!store.isApproved) {
      return {
        tone: 'brand' as const,
        badge: isKn ? 'ಆನ್‌ಬೋರ್ಡಿಂಗ್' : 'Next Step',
        title: isKn
          ? 'ಅನುಮೋದನೆಗಾಗಿ ಕನಿಷ್ಠ ಉತ್ಪನ್ನಗಳು ಮತ್ತು ಅಂಗಡಿ ವಿವರಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ'
          : 'Add products and complete your store profile to go live',
        cta: isKn ? 'ಮಾಸ್ಟರ್‌ನಿಂದ ಸೇರಿಸಿ' : 'Add from Master',
        onClick: () => onNavigateTab('inventory', 'master'),
      };
    }
    return {
      tone: 'emerald' as const,
      badge: isKn ? 'ಮಾರಾಟ ಬೆಳವಣಿಗೆ' : 'Grow Sales',
      title: isKn
        ? 'ಹೆಚ್ಚು ಗ್ರಾಹಕರನ್ನು ತಲುಪಲು ನಿಮ್ಮ ಅಂಗಡಿಗೆ ಜನಪ್ರಿಯ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ'
        : 'Add more popular staples from Master Catalogue to increase daily orders',
      cta: isKn ? 'ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ' : 'Add Products',
      onClick: () => onNavigateTab('inventory', 'master'),
    };
  })();

  return (
    <div className="space-y-5">
      {/* Concise Next Best Action Strip */}
      <GlowCard
        variant="prominent"
        tone={nextBestAction.tone}
        className="flex flex-wrap items-center justify-between gap-3 p-4"
      >
        <div className="min-w-0 space-y-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#1E3A8A]/8 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A]">
            <Sparkles className="h-3 w-3 text-[#F59E0B]" aria-hidden="true" />
            {nextBestAction.badge}
          </span>
          <p className="text-sm font-extrabold text-slate-950">{nextBestAction.title}</p>
        </div>
        <button
          type="button"
          onClick={nextBestAction.onClick}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] shadow-2xs transition hover:bg-[#14295F]"
        >
          <span>{nextBestAction.cta}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </GlowCard>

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

      {/* Post-Onboarding Optional Store Setup Checklist */}
      {checklistDoneCount < optionalChecklistItems.length && (
        <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs font-extrabold text-slate-900">
            <span>
              {isKn
                ? `ಅಂಗಡಿ ಪೂರ್ಣಗೊಳಿಸುವ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ (${checklistDoneCount}/${optionalChecklistItems.length})`
                : `Post-Onboarding Store Checklist (${checklistDoneCount}/${optionalChecklistItems.length} optional items completed)`}
            </span>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[#1E3A8A]">
              {isKn ? 'ಐಚ್ಛಿಕ' : 'Optional'}
            </span>
          </summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {optionalChecklistItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs transition hover:border-[#1E3A8A]/40 hover:bg-white"
              >
                <span className="flex items-center gap-2 font-semibold text-slate-800">
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <span className={item.done ? 'line-through text-slate-500' : ''}>
                    {isKn ? item.labelKn : item.labelEn}
                  </span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" />
              </button>
            ))}
          </div>
        </details>
      )}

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
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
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
            className="flex min-h-[116px] flex-col justify-between p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                {isKn ? 'ಪರಿಶೀಲನೆ / ಎಚ್ಚರಿಕೆ' : 'Attention'}
              </span>
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  progressStats.outOfStockCount > 0 || progressStats.changesRequestedCount > 0
                    ? 'text-amber-600'
                    : 'text-[#10B981]'
                }`}
              />
            </div>
            <div>
              <p className="mt-2 text-2xl font-extrabold leading-none text-slate-950 tabular-nums">
                {progressStats.pendingCount + progressStats.changesRequestedCount}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                {progressStats.outOfStockCount} out of stock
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
