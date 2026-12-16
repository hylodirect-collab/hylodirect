'use client';

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, getDocs, QuerySnapshot, DocumentData } from 'firebase/firestore';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { CitiesManager } from '@/components/admin/CitiesManager';
import { CategoriesManager } from '@/components/admin/CategoriesManager';
import { MasterItemManager } from '@/components/admin/MasterItemManager';
import { StoreApprovalsManager } from '@/components/admin/StoreApprovalsManager';
import { UserManagementManager } from '@/components/admin/UserManagementManager';
import { PlansAndReferralsManager } from '@/components/admin/PlansAndReferralsManager';

type AdminWorkspace = 'cities' | 'stores' | 'users' | 'master' | 'categories' | 'growth';

interface AdminMetrics {
  totalCities: number;
  activeCities: number;
  seededCities: number;
  totalStores: number;
  pendingStores: number;
  totalCustomers: number;
  totalSOs: number;
  flaggedUsers: number;
  masterItemsCount: number;
  categoriesCount: number;
  plansCount: number;
}

function getSettledSnap(
  res: PromiseSettledResult<QuerySnapshot<DocumentData>>
): QuerySnapshot<DocumentData> | null {
  return res.status === 'fulfilled' ? res.value : null;
}

function TownsDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#334155';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5 sm:h-6 sm:w-6">
      <path
        d="M13 4C8.86 4 5.5 7.22 5.5 11.2C5.5 16.45 13 23.5 13 23.5C13 23.5 20.5 16.45 20.5 11.2C20.5 7.22 17.14 4 13 4Z"
        stroke={stroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="11" r="2.6" stroke={stroke} strokeWidth="1.9" />
      <path
        d="M17.5 22.8C17.5 19.6 20.2 17.5 23.5 17.8C23.6 21.1 21.3 23.4 17.5 22.8Z"
        fill="#F59E0B"
      />
    </svg>
  );
}

function StoresDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#334155';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5 sm:h-6 sm:w-6">
      <path
        d="M5 11L7 6H21L23 11"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 11C4.5 12.66 5.84 14 7.5 14C9.16 14 10.5 12.66 10.5 11C10.5 12.66 11.84 14 13.5 14C15.16 14 16.5 12.66 16.5 11C16.5 12.66 17.84 14 19.5 14C21.16 14 22.5 12.66 22.5 11"
        stroke={stroke}
        strokeWidth="1.8"
      />
      <path
        d="M6.5 14V22H15.5"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20.5" cy="19.5" r="4.5" fill="#F59E0B" />
      <path
        d="M18.6 19.5L19.9 20.8L22.5 18.2"
        stroke="#FFFFFF"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function UsersDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#334155';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5 sm:h-6 sm:w-6">
      <circle cx="11.5" cy="10" r="3.5" stroke={stroke} strokeWidth="2" />
      <path
        d="M5.5 21.5C5.5 18.19 8.19 15.5 11.5 15.5C14.81 15.5 17.5 18.19 17.5 21.5"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="19.5" cy="11" r="2.5" stroke={stroke} strokeWidth="1.8" />
      <circle cx="21" cy="19.5" r="3.5" fill="#F59E0B" />
    </svg>
  );
}

function LibraryDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#334155';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5 sm:h-6 sm:w-6">
      <rect
        x="5"
        y="6"
        width="18"
        height="4.5"
        rx="1.5"
        stroke={stroke}
        strokeWidth="2"
      />
      <path
        d="M6.5 10.5V21C6.5 21.83 7.17 22.5 8 22.5H20C20.83 22.5 21.5 21.83 21.5 21V10.5"
        stroke={stroke}
        strokeWidth="2"
      />
      <rect x="11" y="13.5" width="6" height="2.4" rx="1.2" fill="#F59E0B" />
    </svg>
  );
}

function CategoriesDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#334155';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5 sm:h-6 sm:w-6">
      <path
        d="M13.5 5.5H7C6.17 5.5 5.5 6.17 5.5 7V13.5C5.5 13.9 5.66 14.28 5.94 14.56L14.44 23.06C15.03 23.65 15.97 23.65 16.56 23.06L23.06 16.56C23.65 15.97 23.65 15.03 23.06 14.44L14.56 5.94C14.28 5.66 13.9 5.5 13.5 5.5Z"
        stroke={stroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="9.8" cy="9.8" r="1.8" fill="#F59E0B" />
    </svg>
  );
}

function GrowthDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#334155';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5 sm:h-6 sm:w-6">
      <path
        d="M9 6H19V12.5C19 15.26 16.76 17.5 14 17.5C11.24 17.5 9 15.26 9 12.5V6Z"
        stroke={stroke}
        strokeWidth="2"
      />
      <path
        d="M9 8.5H6C5.45 8.5 5 8.95 5 9.5V10.5C5 12.43 6.57 14 8.5 14H9"
        stroke={stroke}
        strokeWidth="1.8"
      />
      <path
        d="M19 8.5H22C22.55 8.5 23 8.95 23 9.5V10.5C23 12.43 21.43 14 19.5 14H19"
        stroke={stroke}
        strokeWidth="1.8"
      />
      <path d="M14 17.5V22M10 22H18" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <path
        d="M21.5 16L22.3 17.7L24.2 17.9L22.8 19.2L23.1 21L21.5 20.1L19.9 21L20.2 19.2L18.8 17.9L20.7 17.7L21.5 16Z"
        fill="#F59E0B"
      />
    </svg>
  );
}

export default function AdminDashboardPage() {
  const [selectedWorkspace, setSelectedWorkspace] = useState<AdminWorkspace>('cities');
  const [metrics, setMetrics] = useState<AdminMetrics>({
    totalCities: 0,
    activeCities: 0,
    seededCities: 0,
    totalStores: 0,
    pendingStores: 0,
    totalCustomers: 0,
    totalSOs: 0,
    flaggedUsers: 0,
    masterItemsCount: 0,
    categoriesCount: 0,
    plansCount: 0,
  });

  const refreshMetrics = useCallback(async () => {
    const results = await Promise.allSettled([
      getDocs(collection(clientDb, 'cities')),
      getDocs(collection(clientDb, 'stores')),
      getDocs(collection(clientDb, 'users')),
      getDocs(collection(clientDb, 'platform_settings')),
      getDocs(collection(clientDb, 'master_items')),
      getDocs(collection(clientDb, 'categories')),
      getDocs(collection(clientDb, 'subscription_plans')),
    ]);

    const citiesSnap = getSettledSnap(results[0]);
    const storesSnap = getSettledSnap(results[1]);
    const usersSnap = getSettledSnap(results[2]);
    const settingsSnap = getSettledSnap(results[3]);
    const masterSnap = getSettledSnap(results[4]);
    const catsSnap = getSettledSnap(results[5]);
    const plansSnap = getSettledSnap(results[6]);

    const hasMaster = Boolean(masterSnap && !masterSnap.empty);
    const activeCities = citiesSnap
      ? citiesSnap.docs.filter((d) => Boolean(d.data().isActive)).length
      : 0;
    const seededCities = citiesSnap
      ? citiesSnap.docs.filter(
          (d) => Boolean(d.data().isSeeded) || (d.id === 'shiggaon' && hasMaster)
        ).length
      : 0;
    const pendingStores = storesSnap
      ? storesSnap.docs.filter((d) => !d.data().isApproved).length
      : 0;

    const liveCustomers = usersSnap
      ? usersSnap.docs.filter((d) => (d.data().role || 'customer') === 'customer').length
      : 0;
    const liveVendors = usersSnap
      ? usersSnap.docs.filter((d) => d.data().role === 'vendor').length
      : 0;
    const flaggedUsers = usersSnap
      ? usersSnap.docs.filter((d) => Boolean(d.data().isFlagged)).length
      : 0;

    const overrideDoc = settingsSnap?.docs.find((d) => d.id === 'user_metrics')?.data();
    const totalCustomers =
      typeof overrideDoc?.customerCountOverride === 'number'
        ? overrideDoc.customerCountOverride
        : liveCustomers;
    const totalSOs =
      typeof overrideDoc?.soCountOverride === 'number'
        ? overrideDoc.soCountOverride
        : Math.max(liveVendors, storesSnap?.size ?? 0);

    setMetrics({
      totalCities: citiesSnap?.size ?? 0,
      activeCities,
      seededCities,
      totalStores: storesSnap?.size ?? 0,
      pendingStores,
      totalCustomers,
      totalSOs,
      flaggedUsers,
      masterItemsCount: masterSnap?.size ?? 0,
      categoriesCount: catsSnap?.size ?? 0,
      plansCount: plansSnap?.size ?? 0,
    });
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, (user) => {
      if (user) {
        refreshMetrics();
      }
    });
    return () => unsub();
  }, [refreshMetrics]);

  const tiles: Array<{
    id: AdminWorkspace;
    line1: string;
    line2?: string;
    title: string;
    subtitle: string;
    pillText: string;
    pillTone: 'default' | 'amber';
    headerCounter: string;
    headerBadge?: string;
    renderIcon: (active: boolean) => React.ReactNode;
  }> = [
    {
      id: 'cities',
      line1: 'Towns',
      line2: 'Seeding',
      title: 'Towns & Seeding',
      subtitle: 'Active towns & delivery rules',
      pillText: `${metrics.activeCities}/${metrics.totalCities}`,
      pillTone: 'default',
      headerCounter: `${metrics.activeCities}/${metrics.totalCities}`,
      headerBadge:
        metrics.activeCities > 0
          ? metrics.seededCities > 0
            ? 'Active • Seeded'
            : 'Active'
          : undefined,
      renderIcon: (active) => <TownsDockIcon active={active} />,
    },
    {
      id: 'stores',
      line1: 'Stores',
      line2: 'Approvals',
      title: 'Stores & Approvals',
      subtitle: 'Store verification & pause controls',
      pillText:
        metrics.pendingStores > 0 ? `${metrics.pendingStores} Pending` : `${metrics.totalStores}`,
      pillTone: metrics.pendingStores > 0 ? 'amber' : 'default',
      headerCounter: `${metrics.totalStores}`,
      headerBadge:
        metrics.pendingStores > 0 ? `${metrics.pendingStores} Pending` : 'All Verified',
      renderIcon: (active) => <StoresDockIcon active={active} />,
    },
    {
      id: 'users',
      line1: 'Users',
      line2: '& SOs',
      title: 'User Management',
      subtitle: 'Customers, Store Owners & flagged accounts',
      pillText: `${metrics.totalCustomers}/${metrics.totalSOs}`,
      pillTone: metrics.flaggedUsers > 0 ? 'amber' : 'default',
      headerCounter: `${metrics.totalCustomers + metrics.totalSOs}`,
      headerBadge:
        metrics.flaggedUsers > 0 ? `${metrics.flaggedUsers} Flagged` : 'Accounts Active',
      renderIcon: (active) => <UsersDockIcon active={active} />,
    },
    {
      id: 'master',
      line1: 'Master',
      line2: 'Library',
      title: 'Master Library',
      subtitle: 'Bilingual catalog SKUs & pricing',
      pillText: `${metrics.masterItemsCount}`,
      pillTone: 'default',
      headerCounter: `${metrics.masterItemsCount}`,
      headerBadge: 'Paginated',
      renderIcon: (active) => <LibraryDockIcon active={active} />,
    },
    {
      id: 'categories',
      line1: 'Categories',
      title: 'Categories',
      subtitle: 'Shelf taxonomy & display order',
      pillText: `${metrics.categoriesCount}`,
      pillTone: 'default',
      headerCounter: `${metrics.categoriesCount}`,
      renderIcon: (active) => <CategoriesDockIcon active={active} />,
    },
    {
      id: 'growth',
      line1: 'Growth',
      line2: 'Rules',
      title: 'Growth Rules',
      subtitle: 'Subscription plans & referral incentives',
      pillText: `${metrics.plansCount}`,
      pillTone: 'default',
      headerCounter: `${metrics.plansCount}`,
      renderIcon: (active) => <GrowthDockIcon active={active} />,
    },
  ];

  const activeTile = tiles.find((t) => t.id === selectedWorkspace) ?? tiles[0];

  return (
    <div className="w-full min-w-0 space-y-4 px-3.5 pt-4 sm:px-6 sm:pt-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {activeTile.title}
            </h1>
            {activeTile.headerBadge && (
              <span className="rounded-full bg-[#10B981] px-2.5 py-0.5 text-[11px] font-bold text-white">
                {activeTile.headerBadge}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{activeTile.subtitle}</p>
        </div>

        <span className="text-xl font-extrabold text-slate-900 tabular-nums">
          {activeTile.headerCounter}
        </span>
      </div>

      <div>
        {selectedWorkspace === 'cities' && <CitiesManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'stores' && <StoreApprovalsManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'users' && <UserManagementManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'master' && <MasterItemManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'categories' && <CategoriesManager />}
        {selectedWorkspace === 'growth' && <PlansAndReferralsManager />}
      </div>

      {/* Fixed Bottom 6-Tile Dock Fitted to Screen Without Horizontal Scrolling */}
      <nav
        aria-label="Admin workspaces"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-6 gap-0.5 px-1 py-1.5 sm:gap-2 sm:px-4">
          {tiles.map((tile) => {
            const isSelected = selectedWorkspace === tile.id;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => setSelectedWorkspace(tile.id)}
                className={`flex min-w-0 flex-col items-center justify-between rounded-xl px-0.5 py-1.5 text-center transition ${
                  isSelected
                    ? 'bg-blue-50/90 text-[#1E3A8A] ring-1 ring-[#1E3A8A]/20'
                    : 'bg-transparent text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex h-5 items-center justify-center sm:h-6">
                  {tile.renderIcon(isSelected)}
                </div>

                <div className="mt-1 w-full leading-[1.12]">
                  <span
                    className={`block truncate text-[9px] font-bold sm:text-xs ${
                      isSelected ? 'text-[#1E3A8A]' : 'text-slate-800'
                    }`}
                  >
                    {tile.line1}
                  </span>
                  {tile.line2 ? (
                    <span
                      className={`block truncate text-[9px] font-bold sm:text-xs ${
                        isSelected ? 'text-[#1E3A8A]' : 'text-slate-800'
                      }`}
                    >
                      {tile.line2}
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="block truncate text-[9px] font-bold text-transparent sm:text-xs"
                    >
                      .
                    </span>
                  )}
                </div>

                <span
                  className={`mt-1 inline-block max-w-full truncate rounded-full px-1 py-0.5 text-[8.5px] font-bold tabular-nums sm:px-2 sm:text-[10px] ${
                    isSelected
                      ? 'bg-[#1E3A8A] text-white'
                      : tile.pillTone === 'amber'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tile.pillText}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
