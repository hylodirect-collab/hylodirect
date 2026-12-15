'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import {
  MapPin,
  Store,
  Package,
  Tags,
  Sparkles,
  PanelLeft,
  X,
  ChevronRight,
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
  const [menuOpen, setMenuOpen] = useState(false);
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

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const workspaces: Array<{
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
      subtitle: 'Subscription plans & referral rules',
      icon: <Sparkles className="h-4 w-4" />,
    },
  ];

  const activeWorkspace = workspaces.find((w) => w.id === selectedWorkspace) ?? workspaces[0];

  const handleSelectWorkspace = (id: AdminWorkspace) => {
    setSelectedWorkspace(id);
    setMenuOpen(false);
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Compact Collapsible Menu Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label="Toggle workspace menu"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
          >
            <PanelLeft className="h-3.5 w-3.5 text-[#1E3A8A]" />
            <span>Menu</span>
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#1E3A8A]">
              {activeWorkspace.icon}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold text-slate-900">
                  {activeWorkspace.title}
                </h1>
                <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-[#1E3A8A] tabular-nums">
                  {activeWorkspace.metric}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500">{activeWorkspace.subtitle}</p>
            </div>
          </div>
        </div>

        {/* Desktop Quick Switcher Pills (Collapsible Drawer also available on any screen) */}
        <div className="hidden items-center gap-1 lg:flex">
          {workspaces.map((ws) => {
            const active = ws.id === selectedWorkspace;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => handleSelectWorkspace(ws.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {ws.icon}
                <span>{ws.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Left Drawer (Opens on Menu click for any screen size) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-900/35 backdrop-blur-[1px]"
          onClick={() => setMenuOpen(false)}
        >
          <aside
            aria-label="Workspace navigation menu"
            className="flex h-full w-72 max-w-[82vw] flex-col border-r border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Workspaces
                </p>
                <p className="text-xs font-medium text-slate-600">Select a section to view</p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1.5 overflow-y-auto p-3">
              {workspaces.map((ws) => {
                const isSelected = ws.id === selectedWorkspace;
                const badgeStyle =
                  ws.statusTone === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700';

                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => handleSelectWorkspace(ws.id)}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-[#1E3A8A]/30 bg-[#1E3A8A]/5 text-slate-900'
                        : 'border-transparent bg-white text-slate-700 hover:border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          isSelected
                            ? 'bg-[#1E3A8A] text-white'
                            : 'bg-slate-100 text-[#1E3A8A]'
                        }`}
                      >
                        {ws.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {ws.title}
                          </p>
                          {ws.statusBadge && (
                            <span
                              className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${badgeStyle}`}
                            >
                              {ws.statusBadge}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-slate-500">{ws.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="text-xs font-bold text-[#1E3A8A] tabular-nums">
                        {ws.metric}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Full-Width Detail Pane */}
      <section className="w-full min-w-0 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-6">
        {selectedWorkspace === 'cities' && <CitiesManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'stores' && <StoreApprovalsManager />}
        {selectedWorkspace === 'master' && <MasterItemManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'categories' && <CategoriesManager />}
        {selectedWorkspace === 'growth' && <PlansAndReferralsManager />}
      </section>
    </div>
  );
}