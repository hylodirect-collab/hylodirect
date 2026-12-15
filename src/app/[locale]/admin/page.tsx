'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import {
  MapPin,
  Store,
  Package,
  Tags,
  Award,
  ArrowUpRight,
  ShieldCheck,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { CitiesManager } from '@/components/admin/CitiesManager';
import { CategoriesManager } from '@/components/admin/CategoriesManager';
import { MasterItemManager } from '@/components/admin/MasterItemManager';
import { StoreApprovalsManager } from '@/components/admin/StoreApprovalsManager';
import { PlansAndReferralsManager } from '@/components/admin/PlansAndReferralsManager';

type AdminTab = 'cities' | 'stores' | 'master' | 'categories' | 'growth';

interface DashboardMetrics {
  totalCities: number;
  activeCities: number;
  totalStores: number;
  pendingStores: number;
  masterItemsCount: number;
  categoriesCount: number;
  plansCount: number;
}

export default function AdminDashboardPage() {
  const [tab, setTab] = useState<AdminTab>('cities');
  const [metrics, setMetrics] = useState<DashboardMetrics>({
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
      // ignore transient read errors
    }
  };

  useEffect(() => {
    refreshMetrics();
  }, []);

  const navTiles: Array<{
    id: AdminTab;
    title: string;
    primaryMetric: string;
    subtitle: string;
    badge?: string;
    badgeTone?: 'amber' | 'green' | 'blue';
    icon: React.ReactNode;
  }> = [
    {
      id: 'cities',
      title: 'Towns & Seeding',
      primaryMetric: `${metrics.activeCities} / ${metrics.totalCities}`,
      subtitle: 'Active towns & delivery rules',
      badge: 'Service Areas',
      badgeTone: 'blue',
      icon: <MapPin className="h-5 w-5" />,
    },
    {
      id: 'stores',
      title: 'Stores & Approvals',
      primaryMetric: `${metrics.totalStores}`,
      subtitle:
        metrics.pendingStores > 0
          ? `${metrics.pendingStores} awaiting approval`
          : 'All registered stores reviewed',
      badge: metrics.pendingStores > 0 ? `${metrics.pendingStores} Pending` : 'Verified',
      badgeTone: metrics.pendingStores > 0 ? 'amber' : 'green',
      icon: <Store className="h-5 w-5" />,
    },
    {
      id: 'master',
      title: 'Master Library',
      primaryMetric: `${metrics.masterItemsCount}`,
      subtitle: 'Bilingual catalog SKUs',
      badge: 'Paginated',
      badgeTone: 'green',
      icon: <Package className="h-5 w-5" />,
    },
    {
      id: 'categories',
      title: 'Categories',
      primaryMetric: `${metrics.categoriesCount}`,
      subtitle: 'Shelf taxonomy & sort order',
      badge: 'Bilingual',
      badgeTone: 'blue',
      icon: <Tags className="h-5 w-5" />,
    },
    {
      id: 'growth',
      title: 'Plans & Referrals',
      primaryMetric: `${metrics.plansCount}`,
      subtitle: 'Subscription tiers & invite rules',
      badge: 'Monetization',
      badgeTone: 'blue',
      icon: <Award className="h-5 w-5" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1E3A8A] text-white shadow-xs">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-[#1E3A8A]">
              HyloDirect Operations Console
            </h1>
            <p className="text-xs text-slate-500">
              Select a workspace tile below to manage towns, store approvals, master catalog SKUs, or growth rules.
            </p>
          </div>
        </div>
      </div>

      {/* Interactive KPI & Workspace Navigation Tiles */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {navTiles.map((tile) => {
          const isSelected = tab === tile.id;
          const badgeColors =
            tile.badgeTone === 'amber'
              ? 'bg-[#F59E0B]/20 text-[#1E3A8A]'
              : tile.badgeTone === 'green'
              ? 'bg-[#10B981]/15 text-[#10B981]'
              : 'bg-[#1E3A8A]/10 text-[#1E3A8A]';

          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => setTab(tile.id)}
              className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                isSelected
                  ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-900 shadow-2xs hover:border-[#F59E0B]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    isSelected
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-100 text-[#1E3A8A] group-hover:bg-[#1E3A8A]/10'
                  }`}
                >
                  {tile.icon}
                </div>

                {tile.badge && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      isSelected ? 'bg-white/20 text-white' : badgeColors
                    }`}
                  >
                    {tile.badge}
                  </span>
                )}
              </div>

              <div className="mt-4">
                <p
                  className={`text-2xl font-extrabold tracking-tight ${
                    isSelected ? 'text-white' : 'text-[#1E3A8A]'
                  }`}
                >
                  {tile.primaryMetric}
                </p>
                <div className="mt-1 flex items-center justify-between">
                  <p
                    className={`text-xs font-bold ${
                      isSelected ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {tile.title}
                  </p>
                  <ArrowUpRight
                    className={`h-3.5 w-3.5 ${
                      isSelected ? 'text-[#F59E0B]' : 'text-slate-400 group-hover:text-[#1E3A8A]'
                    }`}
                  />
                </div>
                <p
                  className={`mt-0.5 text-[11px] ${
                    isSelected ? 'text-white/80' : 'text-slate-500'
                  }`}
                >
                  {tile.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Workspace Panel */}
      <div>
        {tab === 'cities' && <CitiesManager onDataChanged={refreshMetrics} />}
        {tab === 'stores' && <StoreApprovalsManager />}
        {tab === 'master' && <MasterItemManager onDataChanged={refreshMetrics} />}
        {tab === 'categories' && <CategoriesManager />}
        {tab === 'growth' && <PlansAndReferralsManager />}
      </div>
    </div>
  );
}