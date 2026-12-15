'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import {
  MapPin,
  Store,
  Package,
  Tags,
  Sparkles,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { CitiesManager } from '@/components/admin/CitiesManager';
import { CategoriesManager } from '@/components/admin/CategoriesManager';
import { MasterItemManager } from '@/components/admin/MasterItemManager';
import { StoreApprovalsManager } from '@/components/admin/StoreApprovalsManager';
import { PlansAndReferralsManager } from '@/components/admin/PlansAndReferralsManager';

type AdminWorkspace = 'cities' | 'stores' | 'master' | 'categories' | 'growth';

interface AdminMetrics {
  totalCities: number;
  activeCities: number;
  totalStores: number;
  pendingStores: number;
  masterItemsCount: number;
  categoriesCount: number;
  plansCount: number;
}

export default function AdminDashboardPage() {
  const [selectedWorkspace, setSelectedWorkspace] = useState<AdminWorkspace>('cities');
  const [metrics, setMetrics] = useState<AdminMetrics>({
    totalCities: 0,
    activeCities: 0,
    totalStores: 0,
    pendingStores: 0,
    masterItemsCount: 0,
    categoriesCount: 0,
    plansCount: 0,
  });

  const refreshMetrics = async () => {
    try {
      const [citiesSnap, storesSnap, masterSnap, catsSnap, plansSnap] = await Promise.all([
        getDocs(collection(clientDb, 'cities')),
        getDocs(collection(clientDb, 'stores')),
        getDocs(collection(clientDb, 'master_items')),
        getDocs(collection(clientDb, 'categories')),
        getDocs(collection(clientDb, 'subscription_plans')),
      ]);

      const activeCities = citiesSnap.docs.filter((d) => Boolean(d.data().isActive)).length;
      const pendingStores = storesSnap.docs.filter((d) => !d.data().isApproved).length;

      setMetrics({
        totalCities: citiesSnap.size,
        activeCities,
        totalStores: storesSnap.size,
        pendingStores,
        masterItemsCount: masterSnap.size,
        categoriesCount: catsSnap.size,
        plansCount: plansSnap.size,
      });
    } catch {
      // ignore transient read issues
    }
  };

  useEffect(() => {
    refreshMetrics();
  }, []);

  const tiles: Array<{
    id: AdminWorkspace;
    title: string;
    metric: string;
    subtitle: string;
    statusBadge?: string;
    statusTone?: 'success' | 'warning';
    icon: React.ReactNode;
  }> = [
    {
      id: 'cities',
      title: 'Towns & Seeding',
      metric: `${metrics.activeCities}/${metrics.totalCities}`,
      subtitle: 'Active towns & delivery rules',
      statusBadge: metrics.activeCities > 0 ? 'Active' : undefined,
      statusTone: 'success',
      icon: <MapPin className="h-4 w-4" />,
    },
    {
      id: 'stores',
      title: 'Stores & Approvals',
      metric: `${metrics.totalStores}`,
      subtitle:
        metrics.pendingStores > 0
          ? `${metrics.pendingStores} awaiting review`
          : 'All registered stores reviewed',
      statusBadge: metrics.pendingStores > 0 ? `${metrics.pendingStores} Pending` : 'Verified',
      statusTone: metrics.pendingStores > 0 ? 'warning' : 'success',
      icon: <Store className="h-4 w-4" />,
    },
    {
      id: 'master',
      title: 'Master Library',
      metric: `${metrics.masterItemsCount}`,
      subtitle: 'Bilingual catalog SKUs',
      icon: <Package className="h-4 w-4" />,
    },
    {
      id: 'categories',
      title: 'Categories',
      metric: `${metrics.categoriesCount}`,
      subtitle: 'Catalog groups & order',
      icon: <Tags className="h-4 w-4" />,
    },
    {
      id: 'growth',
      title: 'Growth Rules',
      metric: `${metrics.plansCount}`,
      subtitle: 'Plans & referral rules',
      icon: <Sparkles className="h-4 w-4" />,
    },
  ];

  const activeTile = tiles.find((t) => t.id === selectedWorkspace) ?? tiles[0];

  return (
    <div className="flex min-h-[75vh] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      {/* Left Vertical Tile Rail */}
      <aside className="w-28 shrink-0 border-r border-slate-200 bg-slate-50/70 sm:w-56">
        <div className="border-b border-slate-200 px-3 py-2.5">
          <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Workspaces
          </span>
        </div>

        <nav aria-label="Admin workspaces" className="flex flex-col divide-y divide-slate-200/70">
          {tiles.map((tile) => {
            const isSelected = selectedWorkspace === tile.id;
            const badgeStyle =
              tile.statusTone === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700';

            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => setSelectedWorkspace(tile.id)}
                className={`relative flex w-full flex-col items-center gap-1.5 px-2.5 py-3.5 text-center transition sm:items-stretch sm:px-3.5 sm:text-left ${
                  isSelected
                    ? 'bg-white text-slate-900'
                    : 'bg-transparent text-slate-600 hover:bg-white/60 hover:text-slate-900'
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-1 bg-[#1E3A8A]"
                  />
                )}

                <div className="flex w-full items-center justify-center gap-2 sm:justify-between">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                      isSelected
                        ? 'border-slate-200 bg-[#1E3A8A]/10 text-[#1E3A8A]'
                        : 'border-slate-200/80 bg-white text-slate-600'
                    }`}
                  >
                    {tile.icon}
                  </div>

                  <span className="hidden text-xs font-bold text-[#1E3A8A] tabular-nums sm:inline">
                    {tile.metric}
                  </span>
                </div>

                <div className="min-w-0">
                  <p
                    className={`text-[11px] leading-tight sm:text-xs ${
                      isSelected ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'
                    }`}
                  >
                    {tile.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 sm:hidden tabular-nums">
                    {tile.metric}
                  </p>
                  <p className="mt-0.5 hidden truncate text-[11px] text-slate-500 sm:block">
                    {tile.subtitle}
                  </p>
                </div>

                {tile.statusBadge && (
                  <div className="hidden pt-0.5 sm:block">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeStyle}`}
                    >
                      {tile.statusBadge}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Detail Pane */}
      <section className="min-w-0 flex-1 bg-[#F8FAFC] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
              {activeTile.title}
            </h1>
            <p className="text-xs text-slate-500">{activeTile.subtitle}</p>
          </div>
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums">
            {activeTile.metric}
          </span>
        </div>

        {selectedWorkspace === 'cities' && <CitiesManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'stores' && <StoreApprovalsManager />}
        {selectedWorkspace === 'master' && <MasterItemManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'categories' && <CategoriesManager />}
        {selectedWorkspace === 'growth' && <PlansAndReferralsManager />}
      </section>
    </div>
  );
}