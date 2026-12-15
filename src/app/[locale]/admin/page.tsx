'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import {
  MapPin,
  Store,
  Package,
  Tags,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { AdminWorkspaceDialog } from '@/components/admin/AdminWorkspaceDialog';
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
  const [activeWorkspace, setActiveWorkspace] = useState<AdminWorkspace | null>(null);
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
          ? `${metrics.pendingStores} stores awaiting review`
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
      subtitle: 'Catalog groups & display order',
      icon: <Tags className="h-4 w-4" />,
    },
    {
      id: 'growth',
      title: 'Growth Rules',
      metric: `${metrics.plansCount}`,
      subtitle: 'Subscription plans & referral incentives',
      icon: <Sparkles className="h-4 w-4" />,
    },
  ];

  const selectedTile = tiles.find((t) => t.id === activeWorkspace) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Workspaces
        </span>
      </div>

      {/* Compact Responsive Tile Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {tiles.map((tile) => {
          const isOpen = activeWorkspace === tile.id;
          const badgeStyle =
            tile.statusTone === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700';

          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => setActiveWorkspace(tile.id)}
              className={`group flex flex-col justify-between rounded-xl border bg-white p-4 text-left transition ${
                isOpen
                  ? 'border-slate-400 ring-1 ring-slate-300'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#1E3A8A]">
                  {tile.icon}
                </div>

                <div className="flex items-center gap-1.5">
                  {tile.statusBadge && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeStyle}`}
                    >
                      {tile.statusBadge}
                    </span>
                  )}
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-700" />
                </div>
              </div>

              <div className="mt-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{tile.title}</p>
                  <span className="text-base font-bold text-[#1E3A8A] tabular-nums">
                    {tile.metric}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-slate-500">{tile.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Workspace Detail Dialog */}
      <AdminWorkspaceDialog
        open={activeWorkspace !== null}
        onClose={() => setActiveWorkspace(null)}
        title={selectedTile?.title ?? 'Workspace'}
        subtitle={selectedTile?.subtitle}
      >
        {activeWorkspace === 'cities' && <CitiesManager onDataChanged={refreshMetrics} />}
        {activeWorkspace === 'stores' && <StoreApprovalsManager />}
        {activeWorkspace === 'master' && <MasterItemManager onDataChanged={refreshMetrics} />}
        {activeWorkspace === 'categories' && <CategoriesManager />}
        {activeWorkspace === 'growth' && <PlansAndReferralsManager />}
      </AdminWorkspaceDialog>
    </div>
  );
}