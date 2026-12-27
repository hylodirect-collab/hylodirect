'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Download,
  RefreshCw,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';
import type { CityConfig } from '@/types/admin';
import { ChartSkeleton, DashboardCardSkeleton, PageSectionSkeleton } from '@/components/common/HyloSkeletons';
import { GlowCard, GlowSection } from '@/components/common/GlowSystem';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';

export type AdminWorkspaceId =
  | 'overview'
  | 'stores'
  | 'stores_changes'
  | 'moderation'
  | 'master'
  | 'settings'
  | 'cities'
  | 'users'
  | 'offers'
  | 'reviews'
  | 'categories'
  | 'growth'
  | 'merch';

interface OverviewMetrics {
  totalCities: number;
  activeCities: number;
  seededCities: number;
  totalStores: number;
  pendingStores: number;
  pendingStoreChangesCount?: number;
  approvedStores: number;
  rejectedStores: number;
  suspendedStores: number;
  onboardingStores?: number;
  vendorAccountsCount?: number;
  totalCustomers: number;
  totalSOs: number;
  flaggedUsers: number;
  masterItemsCount: number;
  activeStoreProducts: number;
  productsPendingApproval: number;
  pendingSkuSync: number;
  pendingReviewsCount: number;
  categoriesCount: number;
  plansCount: number;
  totalOffers: number;
  liveOffers: number;
  totalOrdersInRange: number;
  totalRevenueInr: number;
  minProductsBeforeSubmission: number;
}

interface ChartPoint {
  date: string;
  orders: number;
  revenue: number;
}

interface ActivityItem {
  id: string;
  kind: string;
  title: string;
  subtitle: string;
  at: string;
}

interface AdminOverviewPanelProps {
  onSelectWorkspace: (ws: AdminWorkspaceId) => void;
  refreshSignal?: number;
}

export function AdminOverviewPanel({
  onSelectWorkspace,
  refreshSignal = 0,
}: AdminOverviewPanelProps) {
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [cityId, setCityId] = useState('all');
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [chartSeries, setChartSeries] = useState<ChartPoint[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [overviewNowMs, setOverviewNowMs] = useState(0);
  const [chartMetric, setChartMetric] = useState<'orders' | 'revenue'>('orders');

  const loadCities = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/admin/data?resource=cities');
      const data = await res.json();
      if (res.ok && Array.isArray(data.items)) {
        setCities(data.items as CityConfig[]);
      }
    } catch {
      // Optional city filter list
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({ range, cityId });
      const res = await apiFetch(`/api/v1/admin/overview?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load executive dashboard.');
      }
      setMetrics(data.metrics || null);
      setChartSeries(Array.isArray(data.chartSeries) ? data.chartSeries : []);
      setActivities(Array.isArray(data.recentActivities) ? data.recentActivities : []);
      setOverviewNowMs(Date.now());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, [range, cityId]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadCities();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadCities]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoading(true);
      void loadOverview();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadOverview, refreshSignal]);

  const maxOrders = Math.max(1, ...chartSeries.map((c) => c.orders));
  const maxRevenue = Math.max(1, ...chartSeries.map((c) => c.revenue));

  const formatEventTime = (iso: string) => {
    const ts = Date.parse(iso);
    if (!iso || Number.isNaN(ts) || overviewNowMs <= 0) return '';
    const diffMs = overviewNowMs - ts;
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins >= 0 && diffMins < 1) return 'Just now';
    if (diffMins >= 1 && diffMins < 60) return `${diffMins}m ago`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs >= 1 && diffHrs < 24) return `${diffHrs}h ago`;
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays === 1) return 'Yesterday';
    if (diffDays > 1 && diffDays < 7) return `${diffDays}d ago`;
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(ts));
  };

  const formatEventSubtitle = (subtitle: string) => {
    const trimmed = subtitle.trim();
    if (!trimmed) return '';
    const cleaned = trimmed
      .split(/\s*[•·]\s*/)
      .map((part) => part.trim())
      .filter((part) => part && !part.includes('@'))
      .join(' · ');
    return cleaned;
  };

  const pendingStoreTotal = metrics ? metrics.pendingStores + (metrics.pendingStoreChangesCount ?? 0) : 0;
  const pendingModTotal = metrics ? metrics.pendingSkuSync + metrics.productsPendingApproval : 0;
  const totalPendingTasks = metrics
    ? pendingStoreTotal + pendingModTotal + metrics.pendingReviewsCount
    : 0;

  return (
    <div className="min-w-0 space-y-4">
      {/* Clean 2-Row Executive Filter & Action Bar (zero clipping at 360px) */}
      <div className="min-w-0 space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs sm:p-4">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 sm:text-base">
            Platform Executive Overview
          </h2>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            Live marketplace KPIs, pending queues, and GMV activity.
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {/* Row 1: Date range segmented pills */}
          <div className="grid shrink-0 grid-cols-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-0.5 sm:inline-flex">
            {(['7d', '30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 text-xs font-extrabold transition ${
                  range === r
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                {r === 'all' ? 'All time' : r.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Row 2: Full-width City selector + compact Export & Refresh icon buttons */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-xs">
            <div className="min-w-0 flex-1">
              <BrandedSelectField
                value={cityId}
                onChange={setCityId}
                aria-label="Filter by city"
                title="Filter by city"
                searchable
                options={[
                  { value: 'all', label: 'All Cities' },
                  ...cities.map((city) => ({
                    value: city.id,
                    label: city.name?.en || city.id,
                  })),
                ]}
                className="min-h-[38px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-300"
              />
            </div>

            {metrics && (
              <button
                type="button"
                aria-label="Export Overview CSV"
                title="Export CSV"
                onClick={() => {
                  const csv = [
                    'metric,value',
                    ...Object.entries(metrics).map(([k, v]) => `${k},${v}`),
                  ].join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `hylodirect-overview-${range}-${cityId}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              aria-label="Refresh Overview"
              title="Refresh"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                void loadOverview();
              }}
              className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A] text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          <DashboardCardSkeleton count={6} />
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartSkeleton />
            <PageSectionSkeleton />
          </div>
        </div>
      ) : errorMsg || !metrics ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-5 text-sm text-red-700 dark:text-rose-300">
          <div>
            <p className="font-bold">Could not load dashboard metrics</p>
            <p className="mt-0.5 text-xs">{errorMsg || 'Unknown error.'}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadOverview();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-red-700 dark:text-rose-300 shadow-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : (
        <>
          {/* Scannable 2-Column Mobile KPI Tile Grid */}
          <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
            <GlowCard
              variant={
                metrics.pendingStores > 0 || (metrics.pendingStoreChangesCount ?? 0) > 0
                  ? 'prominent'
                  : 'subtle'
              }
              tone={
                metrics.pendingStores > 0 || (metrics.pendingStoreChangesCount ?? 0) > 0
                  ? 'amber'
                  : 'brand'
              }
              focalPulse={metrics.pendingStores > 0 || (metrics.pendingStoreChangesCount ?? 0) > 0}
              className="h-full min-w-0 p-0"
            >
              <button
                type="button"
                onClick={() =>
                  onSelectWorkspace(
                    (metrics.pendingStoreChangesCount ?? 0) > 0 && metrics.pendingStores === 0
                      ? 'stores_changes'
                      : 'stores'
                  )
                }
                className="flex h-full w-full min-w-0 flex-col justify-between rounded-[inherit] p-3.5 text-left"
              >
                <div className="flex min-w-0 items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Stores
                  </span>
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                      metrics.pendingStores > 0 || (metrics.pendingStoreChangesCount ?? 0) > 0
                        ? 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {metrics.pendingStores > 0 || (metrics.pendingStoreChangesCount ?? 0) > 0
                      ? `${metrics.pendingStores + (metrics.pendingStoreChangesCount ?? 0)} Pending`
                      : '0 Pending'}
                  </span>
                </div>
                <p className="mt-1.5 text-2xl font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                  {metrics.pendingStores + (metrics.pendingStoreChangesCount ?? 0)}
                </p>
                <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
                  {(metrics.pendingStoreChangesCount ?? 0) > 0
                    ? `${metrics.pendingStoreChangesCount} change reqs · ${metrics.approvedStores} live`
                    : `${metrics.approvedStores} live · ${metrics.suspendedStores} paused`}
                </p>
              </button>
            </GlowCard>

            <button
              type="button"
              onClick={() => onSelectWorkspace('stores')}
              className="hd-surface flex h-full min-w-0 flex-col justify-between p-3.5 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
            >
              <div className="flex min-w-0 items-center justify-between gap-1">
                <span className="truncate text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Store Owners
                </span>
                <Store className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {metrics.totalSOs}
              </p>
              <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                {metrics.totalStores} stores
                {(metrics.onboardingStores ?? 0) > 0
                  ? ` (${metrics.onboardingStores} onboarding)`
                  : metrics.totalSOs > metrics.totalStores
                    ? ` · ${metrics.totalSOs - metrics.totalStores} owner-only`
                    : ''}
              </p>
            </button>

            <GlowCard
              variant={metrics.pendingSkuSync > 0 || metrics.productsPendingApproval > 0 ? 'prominent' : 'subtle'}
              tone={metrics.pendingSkuSync > 0 ? 'amber' : 'emerald'}
              focalPulse={metrics.pendingSkuSync > 0}
              className="h-full min-w-0 p-0"
            >
              <button
                type="button"
                onClick={() => onSelectWorkspace('moderation')}
                className="flex h-full w-full min-w-0 flex-col justify-between rounded-[inherit] p-3.5 text-left"
              >
                <div className="flex min-w-0 items-center justify-between gap-1">
                  <span className="truncate text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    SKU Sync Queue
                  </span>
                  <ClipboardCheck className="h-4 w-4 shrink-0 text-[#10B981]" />
                </div>
                <p className="mt-1.5 text-2xl font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                  {metrics.pendingSkuSync}
                </p>
                <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
                  +{metrics.productsPendingApproval} listing approvals
                </p>
              </button>
            </GlowCard>

            <button
              type="button"
              onClick={() => onSelectWorkspace('master')}
              className="hd-surface flex h-full min-w-0 flex-col justify-between p-3.5 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
            >
              <div className="flex min-w-0 items-center justify-between gap-1">
                <span className="truncate text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Master Catalogue
                </span>
                <Boxes className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {metrics.masterItemsCount}
              </p>
              <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
                {metrics.activeStoreProducts} live store items
              </p>
            </button>

            <button
              type="button"
              onClick={() => onSelectWorkspace('users')}
              className="hd-surface flex h-full min-w-0 flex-col justify-between p-3.5 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
            >
              <div className="flex min-w-0 items-center justify-between gap-1">
                <span className="truncate text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Customers
                </span>
                <Users className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" />
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {metrics.totalCustomers}
              </p>
              <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
                {metrics.flaggedUsers} flagged · {metrics.pendingReviewsCount} reviews
              </p>
            </button>

            <div className="hd-surface flex h-full min-w-0 flex-col justify-between p-3.5">
              <div className="flex min-w-0 items-center justify-between gap-1">
                <span className="truncate text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Orders ({range.toUpperCase()})
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                  <TrendingUp className="h-3 w-3" /> GMV
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {metrics.totalOrdersInRange}
              </p>
              <p className="mt-1 truncate text-xs font-bold text-[#059669] tabular-nums">
                {formatInr(metrics.totalRevenueInr)} total
              </p>
            </div>
          </div>

          {/* Pending Tasks + Activity + Chart */}
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            {/* Orders & GMV Trend Chart */}
            <div className="hd-surface min-w-0 space-y-3 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-[#1E3A8A] dark:text-blue-300">
                    {chartMetric === 'orders'
                      ? `Orders (${range === 'all' ? 'All' : range})`
                      : `GMV (${range === 'all' ? 'All' : range})`}
                  </h3>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {chartMetric === 'orders' ? 'Daily orders' : 'Daily revenue (₹)'} · {chartSeries.length} active {chartSeries.length === 1 ? 'day' : 'days'}
                  </p>
                </div>
                <div
                  role="tablist"
                  aria-label="Chart metric"
                  className="inline-flex shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chartMetric === 'orders'}
                    onClick={() => setChartMetric('orders')}
                    className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-extrabold transition ${
                      chartMetric === 'orders'
                        ? 'bg-[#1E3A8A] text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Orders
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chartMetric === 'revenue'}
                    onClick={() => setChartMetric('revenue')}
                    className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-extrabold transition ${
                      chartMetric === 'revenue'
                        ? 'bg-[#10B981] text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    GMV
                  </button>
                </div>
              </div>

              {chartSeries.length === 0 ? (
                <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
                  No orders recorded in this date range yet.
                </div>
              ) : (
                <div className="w-full min-w-0 overflow-x-auto touch-pan-x rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
                  <div className="flex h-40 min-w-full w-max items-end gap-2 pr-1">
                    {chartSeries.map((pt) => {
                      const val = chartMetric === 'orders' ? pt.orders : pt.revenue;
                      const maxVal = chartMetric === 'orders' ? maxOrders : maxRevenue;
                      const heightPct = val > 0 ? Math.max(10, Math.round((val / maxVal) * 100)) : 4;
                      const displayVal =
                        chartMetric === 'orders'
                          ? String(pt.orders)
                          : pt.revenue >= 1000
                            ? `₹${(pt.revenue / 1000).toFixed(1)}k`
                            : `₹${Math.round(pt.revenue)}`;
                      return (
                        <div
                          key={pt.date}
                          title={`${pt.date}: ${pt.orders} orders · ₹${Math.round(pt.revenue)}`}
                          className="group flex min-w-[2.4rem] flex-1 flex-col items-center gap-1"
                        >
                          <span className="whitespace-nowrap text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                            {displayVal}
                          </span>
                          <div className="flex h-24 w-full items-end">
                            <div
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t-md transition ${
                                chartMetric === 'orders'
                                  ? 'bg-gradient-to-t from-[#1E3A8A] to-[#3B82F6] group-hover:from-[#F59E0B] group-hover:to-amber-400'
                                  : 'bg-gradient-to-t from-[#059669] to-[#10B981] group-hover:from-[#F59E0B] group-hover:to-amber-400'
                              }`}
                            />
                          </div>
                          <span className="whitespace-nowrap text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                            {pt.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Actionable Tasks & Recent Activity */}
            <GlowSection
              variant="subtle"
              tone={totalPendingTasks === 0 ? 'emerald' : 'amber'}
              className="min-w-0 space-y-3 p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="truncate text-sm font-bold text-[#1E3A8A] dark:text-blue-300">Pending Admin Tasks & Activity</h3>
                <Activity className="h-4 w-4 shrink-0 text-slate-400" />
              </div>

              {totalPendingTasks === 0 ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/55 px-3 py-2.5 text-xs">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                  <p className="min-w-0 font-bold text-emerald-900 dark:text-emerald-200">
                    All caught up
                    <span className="ml-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                      · No pending store, SKU, or review tasks
                    </span>
                  </p>
                </div>
              ) : (
                <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectWorkspace(
                        (metrics.pendingStoreChangesCount ?? 0) > 0 && metrics.pendingStores === 0
                          ? 'stores_changes'
                          : 'stores'
                      )
                    }
                    className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/35 p-3 text-left transition hover:bg-amber-50 dark:hover:bg-amber-900/35"
                  >
                    <p className="break-words text-xs font-bold leading-snug text-amber-900 dark:text-amber-200">
                      {pendingStoreTotal} Store Reviews
                    </p>
                    <p className="mt-1 line-clamp-2 break-words text-xs leading-snug text-amber-700 dark:text-amber-300">
                      {(metrics.pendingStoreChangesCount ?? 0) > 0
                        ? `${metrics.pendingStoreChangesCount} change ${metrics.pendingStoreChangesCount === 1 ? 'req' : 'reqs'} · ${metrics.pendingStores} KYC`
                        : 'Inspect KYC & product lists'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectWorkspace('moderation')}
                    className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 p-3 text-left transition hover:bg-blue-50 dark:hover:bg-blue-900/45"
                  >
                    <p className="break-words text-xs font-bold leading-snug text-[#1E3A8A] dark:text-blue-300">
                      {pendingModTotal} SKU &amp; Listing Tasks
                    </p>
                    <p className="mt-1 line-clamp-2 break-words text-xs leading-snug text-blue-700 dark:text-blue-300">
                      Match Master SKUs or moderate
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectWorkspace('reviews')}
                    className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3 text-left transition hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <p className="break-words text-xs font-bold leading-snug text-slate-900 dark:text-slate-100">
                      {metrics.pendingReviewsCount} Pending Reviews
                    </p>
                    <p className="mt-1 line-clamp-2 break-words text-xs leading-snug text-slate-600 dark:text-slate-300">
                      Customer rating moderation
                    </p>
                  </button>
                </div>
              )}

              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                  Recent Platform Events
                </p>
                {activities.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No recent activity yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {activities.slice(0, 5).map((act) => {
                      const cleanSubtitle = formatEventSubtitle(act.subtitle);
                      const timeLabel = formatEventTime(act.at);
                      const titleParts = act.title.split(/\s*[•·]\s*/);
                      const eventName = titleParts[0] || act.title;
                      const eventStatus = titleParts.slice(1).join(' · ');
                      return (
                        <div
                          key={act.id}
                          className="flex min-w-0 items-center justify-between gap-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                {eventName}
                              </p>
                              {eventStatus && (
                                <span className="shrink-0 rounded bg-slate-200/75 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                                  {eventStatus}
                                </span>
                              )}
                            </div>
                            {cleanSubtitle && (
                              <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {cleanSubtitle}
                              </p>
                            )}
                          </div>
                          {timeLabel ? (
                            <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-slate-400 tabular-nums">
                              {timeLabel}
                            </span>
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </GlowSection>
          </div>
        </>
      )}
    </div>
  );
}
