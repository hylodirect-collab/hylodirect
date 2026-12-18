'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  ShoppingBag,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import type { CityConfig } from '@/types/admin';
import { ChartSkeleton, DashboardCardSkeleton, PageSectionSkeleton } from '@/components/common/HyloSkeletons';
import { GlowCard, GlowSection } from '@/components/common/GlowSystem';
import { StickyBar, StickyButton } from '@/components/common/StickyActionSystem';

export type AdminWorkspaceId =
  | 'overview'
  | 'stores'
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
  approvedStores: number;
  rejectedStores: number;
  suspendedStores: number;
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

  return (
    <div className="space-y-5">
      {/* Persistent Sticky Filter & Export Bar */}
      <StickyBar position="inline-top" ariaLabel="Executive dashboard controls">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#1E3A8A]">Platform Executive Overview</h2>
            <p className="text-xs text-slate-500">
              Live multi-seller metrics, pending onboarding queues, and marketplace activity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              {(['7d', '30d', '90d', 'all'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    range === r
                      ? 'bg-[#1E3A8A] text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {r === 'all' ? 'All time' : r.toUpperCase()}
                </button>
              ))}
            </div>

            <select
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              aria-label="Filter by city"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Cities</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name?.en || c.id}
                </option>
              ))}
            </select>

            {metrics && (
              <StickyButton
                variant="secondary"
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
                className="min-h-9 px-3 py-1.5 text-[11px]"
              >
                Export CSV
              </StickyButton>
            )}

            <StickyButton
              variant="primary"
              loading={loading}
              loadingLabel="Refreshing..."
              onClick={() => {
                setLoading(true);
                void loadOverview();
              }}
              className="min-h-9 px-3 py-1.5 text-[11px]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </StickyButton>
          </div>
        </div>
      </StickyBar>

      {loading ? (
        <div className="space-y-5">
          <DashboardCardSkeleton count={6} />
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartSkeleton />
            <PageSectionSkeleton />
          </div>
        </div>
      ) : errorMsg || !metrics ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-red-700 shadow-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <GlowCard
              variant={metrics.pendingStores > 0 ? 'prominent' : 'subtle'}
              tone={metrics.pendingStores > 0 ? 'amber' : 'brand'}
              className="p-0"
            >
              <button
                type="button"
                onClick={() => onSelectWorkspace('stores')}
                className="block h-full w-full rounded-[inherit] p-4 text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Stores Pending
                  </span>
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                </div>
                <p className="mt-2 text-2xl font-extrabold text-amber-700">
                  {metrics.pendingStores}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {metrics.approvedStores} live · {metrics.suspendedStores} paused
                </p>
              </button>
            </GlowCard>

            <button
              type="button"
              onClick={() => onSelectWorkspace('stores')}
              className="hd-surface p-4 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Store Owners
                </span>
                <Store className="h-4 w-4 text-[#1E3A8A]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">{metrics.totalSOs}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                {metrics.totalStores} registered stores
              </p>
            </button>

            <GlowCard
              variant={metrics.pendingSkuSync > 0 ? 'prominent' : 'subtle'}
              tone={metrics.pendingSkuSync > 0 ? 'amber' : 'emerald'}
              className="p-0"
            >
              <button
                type="button"
                onClick={() => onSelectWorkspace('moderation')}
                className="block h-full w-full rounded-[inherit] p-4 text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    New SKU Sync
                  </span>
                  <ClipboardCheck className="h-4 w-4 text-[#10B981]" />
                </div>
                <p className="mt-2 text-2xl font-extrabold text-[#1E3A8A]">
                  {metrics.pendingSkuSync}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  +{metrics.productsPendingApproval} product approvals
                </p>
              </button>
            </GlowCard>

            <button
              type="button"
              onClick={() => onSelectWorkspace('master')}
              className="hd-surface p-4 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Master Catalogue
                </span>
                <Boxes className="h-4 w-4 text-[#1E3A8A]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {metrics.masterItemsCount}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {metrics.activeStoreProducts} active listings
              </p>
            </button>

            <button
              type="button"
              onClick={() => onSelectWorkspace('users')}
              className="hd-surface p-4 text-left transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Customers
                </span>
                <Users className="h-4 w-4 text-slate-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {metrics.totalCustomers}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {metrics.flaggedUsers} flagged · {metrics.pendingReviewsCount} reviews
              </p>
            </button>

            <div className="hd-surface p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Orders ({range.toUpperCase()})
                </span>
                <TrendingUp className="h-4 w-4 text-[#10B981]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {metrics.totalOrdersInRange}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#10B981]">
                ₹{metrics.totalRevenueInr.toLocaleString('en-IN')} GMV
              </p>
            </div>
          </div>

          {/* Pending Tasks + Activity + Chart */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Orders Trend Chart */}
            <div className="hd-surface space-y-4 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#1E3A8A]">Orders & Revenue Trend</h3>
                  <p className="text-[11px] text-slate-500">
                    Daily breakdown for active filter ({chartSeries.length} active days)
                  </p>
                </div>
                <ShoppingBag className="h-4 w-4 text-slate-400" />
              </div>

              {chartSeries.length === 0 ? (
                <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                  No orders recorded in this date range yet.
                </div>
              ) : (
                <div className="flex h-44 items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  {chartSeries.map((pt) => {
                    const heightPct = Math.max(10, Math.round((pt.orders / maxOrders) * 100));
                    return (
                      <div
                        key={pt.date}
                        title={`${pt.date}: ${pt.orders} orders · ₹${Math.round(pt.revenue)}`}
                        className="group flex flex-1 flex-col items-center gap-1"
                      >
                        <span className="text-[10px] font-bold text-slate-600">{pt.orders}</span>
                        <div className="flex h-28 w-full items-end">
                          <div
                            style={{ height: `${heightPct}%` }}
                            className="w-full rounded-t-md bg-gradient-to-t from-[#1E3A8A] to-[#3B82F6] transition group-hover:from-[#F59E0B] group-hover:to-amber-400"
                          />
                        </div>
                        <span className="text-[9px] text-slate-400">{pt.date.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Actionable Tasks & Recent Activity */}
            <GlowSection variant="subtle" tone="amber" className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1E3A8A]">Pending Admin Tasks & Activity</h3>
                <Activity className="h-4 w-4 text-slate-400" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onSelectWorkspace('stores')}
                  className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-left transition hover:bg-amber-50"
                >
                  <p className="text-xs font-bold text-amber-900">
                    {metrics.pendingStores} Store Reviews
                  </p>
                  <p className="text-[11px] text-amber-700">Inspect KYC & product lists</p>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectWorkspace('moderation')}
                  className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-left transition hover:bg-blue-50"
                >
                  <p className="text-xs font-bold text-[#1E3A8A]">
                    {metrics.pendingSkuSync + metrics.productsPendingApproval} SKU & Listing Tasks
                  </p>
                  <p className="text-[11px] text-blue-700">Match Master SKUs or moderate</p>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectWorkspace('reviews')}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left transition hover:bg-slate-100"
                >
                  <p className="text-xs font-bold text-slate-900">
                    {metrics.pendingReviewsCount} Pending Reviews
                  </p>
                  <p className="text-[11px] text-slate-500">Customer rating moderation</p>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectWorkspace('settings')}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-left transition hover:bg-emerald-50"
                >
                  <p className="text-xs font-bold text-emerald-900">
                    Min Products Rule: {metrics.minProductsBeforeSubmission}
                  </p>
                  <p className="text-[11px] text-emerald-700">Configure onboarding & rules</p>
                </button>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Recent Platform Events
                </p>
                {activities.length === 0 ? (
                  <p className="text-xs text-slate-500">No recent activity yet.</p>
                ) : (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {activities.slice(0, 8).map((act) => (
                      <div
                        key={act.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-800">{act.title}</p>
                          <p className="truncate text-[11px] text-slate-500">{act.subtitle}</p>
                        </div>
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                      </div>
                    ))}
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
