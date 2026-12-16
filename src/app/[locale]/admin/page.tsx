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
import { PromotionalOffersManager } from '@/components/admin/PromotionalOffersManager';
import { TestDataSeederBar } from '@/components/admin/TestDataSeederBar';
import { ProductReviewsModeration } from '@/components/admin/ProductReviewsModeration';

type AdminWorkspace =
  | 'cities'
  | 'stores'
  | 'users'
  | 'master'
  | 'categories'
  | 'growth'
  | 'offers'
  | 'reviews';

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
  totalOffers: number;
  liveOffers: number;
}

function getSettledSnap(
  res: PromiseSettledResult<QuerySnapshot<DocumentData>>
): QuerySnapshot<DocumentData> | null {
  return res.status === 'fulfilled' ? res.value : null;
}

function TownsDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <path
        d="M13 4C8.86 4 5.5 7.22 5.5 11.2C5.5 16.45 13 23.5 13 23.5C13 23.5 20.5 16.45 20.5 11.2C20.5 7.22 17.14 4 13 4Z"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
        strokeLinejoin="round"
      />
      <circle cx="13" cy="11" r="2.6" stroke={active ? '#F59E0B' : stroke} strokeWidth="2" />
    </svg>
  );
}

function StoresDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <path
        d="M5 11L7 6H21L23 11"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 11C4.5 12.66 5.84 14 7.5 14C9.16 14 10.5 12.66 10.5 11C10.5 12.66 11.84 14 13.5 14C15.16 14 16.5 12.66 16.5 11C16.5 12.66 17.84 14 19.5 14C21.16 14 22.5 12.66 22.5 11"
        stroke={stroke}
        strokeWidth="1.8"
      />
      <path
        d="M6.5 14V22H21.5V14"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function UsersDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <circle cx="11.5" cy="10" r="3.5" stroke={stroke} strokeWidth={active ? '2.2' : '1.9'} />
      <path
        d="M5.5 21.5C5.5 18.19 8.19 15.5 11.5 15.5C14.81 15.5 17.5 18.19 17.5 21.5"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
        strokeLinecap="round"
      />
      <circle cx="19.5" cy="11" r="2.5" stroke={active ? '#F59E0B' : stroke} strokeWidth="1.9" />
    </svg>
  );
}

function LibraryDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <rect x="5" y="6" width="18" height="4.5" rx="1.5" stroke={stroke} strokeWidth={active ? '2.2' : '1.9'} />
      <path
        d="M6.5 10.5V21C6.5 21.83 7.17 22.5 8 22.5H20C20.83 22.5 21.5 21.83 21.5 21V10.5"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
      />
      <rect x="11" y="13.5" width="6" height="2.4" rx="1.2" fill={active ? '#F59E0B' : '#94A3B8'} />
    </svg>
  );
}

function CategoriesDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <path
        d="M13.5 5.5H7C6.17 5.5 5.5 6.17 5.5 7V13.5C5.5 13.9 5.66 14.28 5.94 14.56L14.44 23.06C15.03 23.65 15.97 23.65 16.56 23.06L23.06 16.56C23.65 15.97 23.65 15.03 23.06 14.44L14.56 5.94C14.28 5.66 13.9 5.5 13.5 5.5Z"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
        strokeLinejoin="round"
      />
      <circle cx="9.8" cy="9.8" r="1.8" fill={active ? '#F59E0B' : '#94A3B8'} />
    </svg>
  );
}

function GrowthDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <path
        d="M9 6H19V12.5C19 15.26 16.76 17.5 14 17.5C11.24 17.5 9 15.26 9 12.5V6Z"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
      />
      <path d="M14 17.5V22M10 22H18" stroke={active ? '#F59E0B' : stroke} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function OffersDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <path
        d="M5 10.5C5 9.12 6.12 8 7.5 8H20.5C21.88 8 23 9.12 23 10.5V12C21.9 12 21 12.9 21 14C21 15.1 21.9 16 23 16V17.5C23 18.88 21.88 20 20.5 20H7.5C6.12 20 5 18.88 5 17.5V16C6.1 16 7 15.1 7 14C7 12.9 6.1 12 5 12V10.5Z"
        stroke={stroke}
        strokeWidth={active ? '2.2' : '1.9'}
        strokeLinejoin="round"
      />
      <path d="M11 16.5L17 11.5" stroke={active ? '#F59E0B' : stroke} strokeWidth="2" strokeLinecap="round" />
      <circle cx="11.5" cy="11.8" r="1.2" fill={active ? '#F59E0B' : stroke} />
      <circle cx="16.5" cy="16.2" r="1.2" fill={active ? '#F59E0B' : stroke} />
    </svg>
  );
}

function ReviewsDockIcon({ active }: { active: boolean }) {
  const stroke = active ? '#1E3A8A' : '#64748B';
  return (
    <svg viewBox="0 0 28 28" fill="none" className="h-5 w-5">
      <path d="M14 4.5L16.7 10L22.8 10.9L18.4 15.2L19.4 21.3L14 18.4L8.6 21.3L9.6 15.2L5.2 10.9L11.3 10L14 4.5Z" stroke={stroke} strokeWidth={active ? '2.2' : '1.9'} strokeLinejoin="round" />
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
    totalOffers: 0,
    liveOffers: 0,
  });

  useEffect(() => {
    const onAdminBack = (event: Event) => {
      if (selectedWorkspace !== 'cities') {
        event.preventDefault();
        setSelectedWorkspace('cities');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    window.addEventListener('hylo:admin-back', onAdminBack);
    return () => window.removeEventListener('hylo:admin-back', onAdminBack);
  }, [selectedWorkspace]);

  const refreshMetrics = useCallback(async () => {
    const results = await Promise.allSettled([
      getDocs(collection(clientDb, 'cities')),
      getDocs(collection(clientDb, 'stores')),
      getDocs(collection(clientDb, 'users')),
      getDocs(collection(clientDb, 'master_items')),
      getDocs(collection(clientDb, 'categories')),
      getDocs(collection(clientDb, 'subscription_plans')),
      getDocs(collection(clientDb, 'promotional_offers')),
    ]);

    const citiesSnap = getSettledSnap(results[0]);
    const storesSnap = getSettledSnap(results[1]);
    const usersSnap = getSettledSnap(results[2]);
    const masterSnap = getSettledSnap(results[3]);
    const catsSnap = getSettledSnap(results[4]);
    const plansSnap = getSettledSnap(results[5]);
    const offersSnap = getSettledSnap(results[6]);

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

    const totalCustomers = usersSnap
      ? usersSnap.docs.filter((d) => (d.data().role || 'customer') === 'customer').length
      : 0;
    const liveVendors = usersSnap
      ? usersSnap.docs.filter((d) => d.data().role === 'vendor').length
      : 0;
    const totalSOs = Math.max(liveVendors, storesSnap?.size ?? 0);
    const flaggedUsers = usersSnap
      ? usersSnap.docs.filter((d) => Boolean(d.data().isFlagged)).length
      : 0;
    const liveOffers = offersSnap
      ? offersSnap.docs.filter((d) => d.data().status === 'live').length
      : 0;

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
      totalOffers: offersSnap?.size ?? 0,
      liveOffers,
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
    label: string;
    title: string;
    subtitle: string;
    pillText: string;
    counterLabel: string;
    headerCounter: string;
    headerBadge?: string;
    badgeTone?: 'emerald' | 'amber';
    renderIcon: (active: boolean) => React.ReactNode;
  }> = [
    {
      id: 'cities',
      label: 'Towns',
      title: 'Towns & Seeding',
      subtitle: 'Active towns & delivery rules',
      pillText: `${metrics.activeCities}/${metrics.totalCities}`,
      counterLabel: 'Towns',
      headerCounter: `${metrics.activeCities}/${metrics.totalCities}`,
      headerBadge:
        metrics.activeCities > 0
          ? metrics.seededCities > 0
            ? 'Active • Seeded'
            : 'Active'
          : undefined,
      badgeTone: 'emerald',
      renderIcon: (active) => <TownsDockIcon active={active} />,
    },
    {
      id: 'stores',
      label: 'Stores',
      title: 'Stores & Approvals',
      subtitle: 'Store verification, pause & cleanup controls',
      pillText: `${metrics.totalStores}`,
      counterLabel: 'Stores',
      headerCounter: `${metrics.totalStores}`,
      headerBadge:
        metrics.pendingStores > 0 ? `${metrics.pendingStores} Pending Review` : 'All Verified',
      badgeTone: metrics.pendingStores > 0 ? 'amber' : 'emerald',
      renderIcon: (active) => <StoresDockIcon active={active} />,
    },
    {
      id: 'users',
      label: 'Users',
      title: 'User Management',
      subtitle: 'Customers, Store Owners & flagged accounts',
      pillText: `${metrics.totalCustomers + metrics.totalSOs}`,
      counterLabel: 'Accounts',
      headerCounter: `${metrics.totalCustomers + metrics.totalSOs}`,
      headerBadge:
        metrics.flaggedUsers > 0 ? `${metrics.flaggedUsers} Flagged` : 'Live Directory',
      badgeTone: metrics.flaggedUsers > 0 ? 'amber' : 'emerald',
      renderIcon: (active) => <UsersDockIcon active={active} />,
    },
    {
      id: 'master',
      label: 'Library',
      title: 'Master Library',
      subtitle: 'Bilingual catalog SKUs & pricing',
      pillText: `${metrics.masterItemsCount}`,
      counterLabel: 'SKUs',
      headerCounter: `${metrics.masterItemsCount}`,
      headerBadge: 'Paginated',
      badgeTone: 'emerald',
      renderIcon: (active) => <LibraryDockIcon active={active} />,
    },
    {
      id: 'offers',
      label: 'Offers',
      title: 'Promotional Offers',
      subtitle: 'Customer & Store Owner carousels, coupons & analytics',
      pillText: `${metrics.liveOffers}/${metrics.totalOffers}`,
      counterLabel: 'Live Offers',
      headerCounter: `${metrics.liveOffers}/${metrics.totalOffers}`,
      headerBadge: metrics.liveOffers > 0 ? `${metrics.liveOffers} Live` : 'Ready',
      badgeTone: 'emerald',
      renderIcon: (active) => <OffersDockIcon active={active} />,
    },
    {
      id: 'reviews',
      label: 'Reviews',
      title: 'Review Moderation',
      subtitle: 'Verified-purchase reviews awaiting approval',
      pillText: 'Queue',
      counterLabel: 'Moderation',
      headerCounter: '—',
      headerBadge: 'Verified buyers',
      badgeTone: 'emerald',
      renderIcon: (active) => <ReviewsDockIcon active={active} />,
    },
    {
      id: 'categories',
      label: 'Categories',
      title: 'Categories',
      subtitle: 'Shelf taxonomy & display order',
      pillText: `${metrics.categoriesCount}`,
      counterLabel: 'Categories',
      headerCounter: `${metrics.categoriesCount}`,
      renderIcon: (active) => <CategoriesDockIcon active={active} />,
    },
    {
      id: 'growth',
      label: 'Growth',
      title: 'Growth Rules',
      subtitle: 'Subscription plans & referral incentives',
      pillText: `${metrics.plansCount}`,
      counterLabel: 'Plans',
      headerCounter: `${metrics.plansCount}`,
      renderIcon: (active) => <GrowthDockIcon active={active} />,
    },
  ];

  const activeTile = tiles.find((t) => t.id === selectedWorkspace) ?? tiles[0];

  return (
    <div className="w-full min-w-0 space-y-4 px-3.5 pt-4 sm:px-6 sm:pt-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {activeTile.title}
            </h1>
            {activeTile.headerBadge && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  activeTile.badgeTone === 'amber'
                    ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-300'
                    : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                }`}
              >
                {activeTile.headerBadge}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{activeTile.subtitle}</p>
        </div>

        <div className="text-right">
          <span className="block text-xl font-extrabold leading-none text-slate-900 tabular-nums">
            {activeTile.headerCounter}
          </span>
          <span className="text-[10px] font-semibold text-slate-500">
            {activeTile.counterLabel}
          </span>
        </div>
      </div>

      <div>
        {selectedWorkspace === 'cities' && (
          <div className="space-y-4">
            <TestDataSeederBar onSeeded={refreshMetrics} />
            <CitiesManager onDataChanged={refreshMetrics} />
          </div>
        )}
        {selectedWorkspace === 'stores' && <StoreApprovalsManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'users' && <UserManagementManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'master' && <MasterItemManager onDataChanged={refreshMetrics} />}
        {selectedWorkspace === 'offers' && (
          <PromotionalOffersManager onDataChanged={refreshMetrics} />
        )}
        {selectedWorkspace === 'reviews' && <ProductReviewsModeration />}
        {selectedWorkspace === 'categories' && <CategoriesManager />}
        {selectedWorkspace === 'growth' && <PlansAndReferralsManager />}
      </div>

      {/* Unified bottom navigation; mobile users can scroll through all workspaces. */}
      <nav
        aria-label="Admin workspaces"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.12)] backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-6xl snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] sm:grid sm:grid-cols-8 sm:overflow-visible [&::-webkit-scrollbar]:hidden">
          {tiles.map((tile) => {
            const isSelected = selectedWorkspace === tile.id;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => setSelectedWorkspace(tile.id)}
                className="group relative flex w-1/5 min-w-[20%] shrink-0 snap-start flex-col items-center justify-center px-1 pt-2.5 pb-2 text-center transition sm:w-auto sm:min-w-0"
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all duration-200 ${
                    isSelected ? 'w-10 bg-[#F59E0B]' : 'w-0 bg-transparent'
                  }`}
                />

                <div
                  className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                    isSelected ? 'bg-blue-50/90' : 'bg-transparent group-hover:bg-slate-100/70'
                  }`}
                >
                  {tile.renderIcon(isSelected)}
                  <span
                    className={`absolute -top-1 -right-1.5 rounded-full px-1.5 py-[1px] text-[8.5px] font-extrabold leading-tight tabular-nums shadow-2xs ${
                      isSelected
                        ? 'bg-[#1E3A8A] text-[#F59E0B]'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tile.pillText}
                  </span>
                </div>

                <span
                  className={`mt-1 block w-full truncate text-[10px] transition-colors sm:text-[11px] ${
                    isSelected
                      ? 'font-extrabold text-[#1E3A8A]'
                      : 'font-semibold text-slate-500 group-hover:text-slate-800'
                  }`}
                >
                  {tile.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
