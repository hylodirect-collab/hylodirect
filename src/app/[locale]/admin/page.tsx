'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  BellRing,
  BookOpen,
  ChevronRight,
  ClipboardCheck,
  History,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Megaphone,
  MessageSquareText,
  Sliders,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useWorkspaceBackHandler } from '@/components/navigation/BackNavigationProvider';
import { AdminAuditLogsPanel } from '@/components/admin/AdminAuditLogsPanel';
import { AdminBottomDock, type AdminRootTab } from '@/components/admin/AdminBottomDock';
import { AdminOrdersManager } from '@/components/admin/AdminOrdersManager';
import { AdminOverviewPanel, type AdminWorkspaceId } from '@/components/admin/AdminOverviewPanel';
import { AdminPaymentsQueue } from '@/components/admin/AdminPaymentsQueue';
import { AdminPendingImagesQueue } from '@/components/admin/AdminPendingImagesQueue';
import { AdminTownUpdatesManager } from '@/components/admin/AdminTownUpdatesManager';
import { AdminPromotionsAndThemesPanel } from '@/components/admin/AdminPromotionsAndThemesPanel';
import { CategoriesManager } from '@/components/admin/CategoriesManager';
import { CitiesManager } from '@/components/admin/CitiesManager';
import { MasterItemManager } from '@/components/admin/MasterItemManager';
import { PlansAndReferralsManager } from '@/components/admin/PlansAndReferralsManager';
import { PlatformSettingsManager } from '@/components/admin/PlatformSettingsManager';
import { SellerLeadsManager } from '@/components/admin/SellerLeadsManager';
import { ProductModerationAndSyncManager } from '@/components/admin/ProductModerationAndSyncManager';
import { ProductReviewsModeration } from '@/components/admin/ProductReviewsModeration';
import { PromotionalOffersManager } from '@/components/admin/PromotionalOffersManager';
import { StoreApprovalsManager } from '@/components/admin/StoreApprovalsManager';
import { StorefrontMerchandisingManager } from '@/components/admin/StorefrontMerchandisingManager';
import { TestDataSeederBar } from '@/components/admin/TestDataSeederBar';
import { TrashManager } from '@/components/admin/TrashManager';
import { TicketsBoard } from '@/components/tickets/TicketsBoard';
import { AdminSectionErrorBoundary } from '@/components/admin/AdminSectionErrorBoundary';
import { AdminPermissionsManager } from '@/components/admin/AdminPermissionsManager';
import { UserManagementManager } from '@/components/admin/UserManagementManager';
import { NotificationAnalyticsManager } from '@/components/admin/NotificationAnalyticsManager';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloAdminSkeleton } from '@/components/common/HyloSkeletons';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { NotificationPreferencesPanel } from '@/components/common/NotificationPreferencesPanel';
import { NotificationsBellDrawer } from '@/components/common/NotificationsBellDrawer';
import { RoleExperienceSwitcher } from '@/components/common/RoleExperienceSwitcher';
import { apiFetch } from '@/lib/api/client';
import { ADMIN_ROLE_LABELS, ALL_FALSE_ADMIN_PERMISSIONS, type AdminModulePermissions } from '@/lib/auth/promo-rbac';
import type { AdminSubRole } from '@/types/promotional-offers';

type MoreSubView =
  | 'hub'
  | 'leads'
  | 'users'
  | 'master'
  | 'categories'
  | 'settings'
  | 'cities'
  | 'offers'
  | 'townUpdates'
  | 'reviews'
  | 'growth'
  | 'payments'
  | 'merch'
  | 'notifications'
  | 'tickets'
  | 'audit'
  | 'trash';

interface AdminMetrics {
  totalCities: number;
  activeCities: number;
  seededCities: number;
  totalStores: number;
  pendingStores: number;
  pendingStoreChangesCount?: number;
  pendingNewStoresSummary?: Array<{ id: string; nameEn: string; approvalStatus: string; at: string }>;
  pendingChangeStoresSummary?: Array<{ id: string; nameEn: string; changeCount: number; at: string }>;
  totalCustomers: number;
  totalSOs: number;
  flaggedUsers: number;
  masterItemsCount: number;
  categoriesCount: number;
  plansCount: number;
  totalOffers: number;
  liveOffers: number;
  scheduledOffers?: number;
  pausedOrDraftOffers?: number;
  topCampaignSummary?: {
    id: string;
    name: string;
    title: string;
    status: string;
    priority: number;
    audience: string;
  } | null;
  pendingSkuSync?: number;
  productsPendingApproval?: number;
  pendingBannersCount?: number;
  pendingBundlesCount?: number;
  pendingOrdersCount?: number;
  pendingReviewsCount?: number;
  pendingSellerPaymentsCount?: number;
  minProductsBeforeSubmission?: number;
}

const VALID_MORE_VIEWS: ReadonlySet<MoreSubView> = new Set<MoreSubView>([
  'hub',
  'leads',
  'users',
  'master',
  'categories',
  'settings',
  'cities',
  'offers',
  'townUpdates',
  'reviews',
  'growth',
  'payments',
  'merch',
  'notifications',
  'tickets',
  'audit',
  'trash',
]);

export default function AdminDashboardPage() {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const router = useRouter();
  const { user, ready, logout } = useAuthSession();

  const [activeTab, setActiveTab] = useState<AdminRootTab>('home');
  const [storesInitialFilter, setStoresInitialFilter] = useState<
    'ALL' | 'NEEDS_REVIEW' | 'CHANGES_REQUESTED'
  >('ALL');
  const [moreSubView, setMoreSubView] = useState<MoreSubView>('hub');
  const [campaignsLaunchMode, setCampaignsLaunchMode] = useState<{
    tab: 'campaigns' | 'analytics';
    status: 'all' | 'live';
    openWizard: boolean;
  }>({ tab: 'campaigns', status: 'all', openWizard: false });
  const [campaignWizardOpen, setCampaignWizardOpen] = useState(false);
  const [approvalsSubTab, setApprovalsSubTab] = useState<'promos' | 'skus' | 'payments' | 'images'>('promos');
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [callerSubRole, setCallerSubRole] = useState<AdminSubRole | null>(null);
  const [permissions, setPermissions] = useState<AdminModulePermissions>(() => ({
    ...ALL_FALSE_ADMIN_PERMISSIONS,
  }));
  const [usersSubTab, setUsersSubTab] = useState<'permissions' | 'accounts'>('accounts');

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
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);

  const refreshMetrics = useCallback(async () => {
    const response = await apiFetch('/api/v1/admin/overview');
    const result = (await response.json()) as {
      metrics?: AdminMetrics;
      callerSubRole?: AdminSubRole;
      callerPermissions?: AdminModulePermissions;
      error?: string;
    };
    if (!response.ok || !result.metrics) {
      throw new Error(result.error || 'Could not load admin overview.');
    }
    setMetrics(result.metrics);
    if (result.callerSubRole) setCallerSubRole(result.callerSubRole);
    if (result.callerPermissions) setPermissions(result.callerPermissions);
    setMetricsError(null);
  }, []);

  const loadMetrics = useCallback(async () => {
    try {
      await refreshMetrics();
    } catch (error) {
      setMetricsError(error instanceof Error ? error.message : 'Could not load admin overview.');
    } finally {
      setMetricsLoading(false);
    }
  }, [refreshMetrics]);

  useEffect(() => {
    if (ready && user?.role === 'admin') {
      void Promise.resolve().then(loadMetrics);
    }
  }, [ready, loadMetrics, user]);

  // Honor & persist Admin tab/sub-view in URL query string (?tab=more&view=leads)
  // so modal closes, refreshes, and Back never reset the user unexpectedly to More Tools or Home.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    const sp = new URLSearchParams(window.location.search);
    const tabParam = sp.get('tab');
    const viewParam = sp.get('view') as MoreSubView | null;
    const filterParam = sp.get('filter');
    queueMicrotask(() => {
      if (!active) return;
      if (tabParam === 'stores' || tabParam === 'orders' || tabParam === 'approvals' || tabParam === 'more' || tabParam === 'home') {
        setActiveTab(tabParam);
      }
      if (viewParam && VALID_MORE_VIEWS.has(viewParam)) {
        setMoreSubView(viewParam);
      }
      if (filterParam === 'NEEDS_REVIEW' || filterParam === 'CHANGES_REQUESTED' || filterParam === 'ALL') {
        setStoresInitialFilter(filterParam);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('tab', activeTab);
    if (activeTab === 'more') {
      url.searchParams.set('view', moreSubView);
    } else {
      url.searchParams.delete('view');
    }
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref !== currentHref) {
      window.history.replaceState(window.history.state, '', nextHref);
    }
    window.dispatchEvent(new Event('hylo:workspace-root-sync'));
  }, [activeTab, moreSubView]);

  const navigateFromOverview = (ws: AdminWorkspaceId) => {
    if (ws === 'overview') setActiveTab('home');
    else if (ws === 'stores') {
      setStoresInitialFilter(metrics.pendingStores > 0 ? 'NEEDS_REVIEW' : 'ALL');
      setActiveTab('stores');
    } else if (ws === 'stores_changes') {
      setStoresInitialFilter('CHANGES_REQUESTED');
      setActiveTab('stores');
    } else if (ws === 'moderation') {
      setActiveTab('approvals');
      setApprovalsSubTab('skus');
    } else {
      setActiveTab('more');
      setMoreSubView(ws as MoreSubView);
    }
  };

  const pendingApprovalsTotal =
    (metrics.pendingBannersCount ?? 0) +
    (metrics.pendingBundlesCount ?? 0) +
    (metrics.pendingSkuSync ?? 0) +
    (metrics.productsPendingApproval ?? 0) +
    (metrics.pendingSellerPaymentsCount ?? 0);
  const pendingStoreChangesTotal = metrics.pendingStoreChangesCount ?? 0;
  const pendingStoresBadgeTotal = (metrics.pendingStores ?? 0) + pendingStoreChangesTotal;
  const pendingOrdersTotal = metrics.pendingOrdersCount ?? 0;
  const hideRootDock =
    activeTab === 'more' && (moreSubView === 'settings' || moreSubView === 'merch');

  useWorkspaceBackHandler(() => {
    if (accountSheetOpen) {
      setAccountSheetOpen(false);
      return true;
    }
    if (campaignWizardOpen) {
      setCampaignWizardOpen(false);
      return true;
    }
    if (activeTab === 'more' && moreSubView !== 'hub') {
      setMoreSubView('hub');
      return true;
    }
    if (activeTab !== 'home') {
      setActiveTab('home');
      return true;
    }
    return false;
  }, true);

  if (metricsLoading || (!callerSubRole && !metricsError)) {
    return <HyloAdminSkeleton />;
  }

  const moreTiles: Array<{
    id: MoreSubView;
    title: string;
    subtitle: string;
    icon: typeof Users;
    iconCls: string;
    allowed: boolean;
  }> = [
    {
      id: 'leads',
      title: 'Seller Leads',
      subtitle: 'Merchant discovery & claim links',
      icon: Store,
      iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981]',
      allowed: permissions.canApproveStores || callerSubRole === 'analyst',
    },
    {
      id: 'users',
      title: 'Users & Sub-Admins',
      subtitle: `${metrics.totalCustomers + metrics.totalSOs} accounts · Roles & access`,
      icon: Users,
      iconCls: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
      allowed: permissions.canManageUsers || callerSubRole === 'analyst',
    },
    {
      id: 'master',
      title: 'Master Catalogue',
      subtitle: `${metrics.masterItemsCount} SKUs · Paginated library`,
      icon: BookOpen,
      iconCls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
      allowed: permissions.canManageMasterCatalog || callerSubRole === 'analyst',
    },
    {
      id: 'categories',
      title: 'Categories & Verticals',
      subtitle: `${metrics.categoriesCount} categories · Ordering & icons`,
      icon: LayoutGrid,
      iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
      allowed: permissions.canManageMasterCatalog || callerSubRole === 'analyst',
    },
    {
      id: 'settings',
      title: 'Platform Settings',
      subtitle: `Min ${metrics.minProductsBeforeSubmission ?? 10} SKUs · Towns, fees & approvals`,
      icon: Sliders,
      iconCls: 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200',
      allowed: permissions.canManageSettings || callerSubRole === 'analyst',
    },
    {
      id: 'offers',
      title: 'Smart Campaigns',
      subtitle: `${metrics.liveOffers} live · ${metrics.scheduledOffers ?? 0} scheduled`,
      icon: Megaphone,
      iconCls: 'bg-amber-50 dark:bg-amber-950/40 text-[#D97706]',
      allowed: true,
    },
    {
      id: 'townUpdates',
      title: 'Town Updates',
      subtitle: 'Verified civic notices & alerts',
      icon: Megaphone,
      iconCls: 'bg-info-surface text-brand dark:text-info',
      allowed: permissions.canModerateTownHub || callerSubRole === 'analyst',
    },
    {
      id: 'reviews',
      title: 'Review Moderation',
      subtitle: `${metrics.pendingReviewsCount ?? 0} awaiting approval`,
      icon: MessageSquareText,
      iconCls: 'bg-violet-50 dark:bg-violet-950/45 text-violet-700',
      allowed: permissions.canModerateProducts || callerSubRole === 'analyst',
    },
    {
      id: 'growth',
      title: 'Plans & Payouts',
      subtitle: `${metrics.plansCount} seller plans & referrals`,
      icon: TrendingUp,
      iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
      allowed: permissions.canManageSettings || callerSubRole === 'analyst',
    },
    {
      id: 'payments',
      title: 'Pending Payments',
      subtitle: `${metrics.pendingSellerPaymentsCount ?? 0} awaiting UTR review`,
      icon: Wallet,
      iconCls: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
      allowed: permissions.canReviewPayments || callerSubRole === 'analyst',
    },
    {
      id: 'merch',
      title: 'Storefront Merch',
      subtitle: 'Verticals, store cards & layout',
      icon: Sparkles,
      iconCls: 'bg-indigo-50 dark:bg-indigo-950/45 text-[#1E3A8A] dark:text-blue-300',
      allowed: permissions.canManageSettings || callerSubRole === 'marketing_admin',
    },
    {
      id: 'notifications',
      title: 'Push & Alerts',
      subtitle: 'FCM delivery & broadcast tools',
      icon: BellRing,
      iconCls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300',
      allowed: true,
    },
    {
      id: 'tickets',
      title: 'Support Tickets',
      subtitle: 'Customer, seller & escalation queue',
      icon: LifeBuoy,
      iconCls: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
      allowed: permissions.canManageTickets || callerSubRole === 'analyst',
    },
    {
      id: 'audit',
      title: 'Audit Logs',
      subtitle: 'Role, store & order trail',
      icon: History,
      iconCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
      allowed: true,
    },
    {
      id: 'trash',
      title: 'Trash / Recovery',
      subtitle: 'Restore soft-deleted records',
      icon: Trash2,
      iconCls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300',
      allowed: permissions.canRestoreTrash,
    },
  ];

  const handleDataUpdate = () => {
    setRefreshSignal((s) => s + 1);
    void refreshMetrics();
  };

  return (
    <div className="min-h-screen w-full bg-[var(--hd-canvas)] text-slate-900 dark:text-slate-100">
      {/* Single Compact Sticky Admin Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <HyloDirectLogo className="h-8 w-8 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="truncate text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  Hylo<span className="text-[#F59E0B]">Direct</span>
                </h1>
                <span className="shrink-0 rounded-full bg-[#1E3A8A]/10 dark:bg-blue-500/15 px-2 py-0.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  {callerSubRole ? ADMIN_ROLE_LABELS[callerSubRole] || callerSubRole : 'Restricted'}
                </span>
              </div>
              <p className="hidden truncate text-xs font-medium text-slate-600 dark:text-slate-300 sm:block">
                Marketplace Operations
              </p>
            </div>
          </div>

          <div className="relative flex shrink-0 items-center gap-1.5">
            <LanguageSwitcher compact />
            <NotificationsBellDrawer audience="admin" refreshSignal={refreshSignal} />
            <button
              type="button"
              onClick={() => setAccountSheetOpen((v) => !v)}
              aria-expanded={accountSheetOpen}
              aria-label="Open profile & portal switcher menu"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <UserCircle2 className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Menu</span>
            </button>

            {/* Compact Top-Right Popover Menu */}
            {accountSheetOpen && (
              <>
                <div
                  aria-hidden="true"
                  className="fixed inset-0 z-30"
                  onClick={() => setAccountSheetOpen(false)}
                />
                <div
                  role="menu"
                  aria-label="Admin Account & Portal Switcher"
                  className="absolute top-12 right-0 z-40 w-64 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl"
                >
                  <div className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/75 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {user?.email || 'Admin'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAccountSheetOpen(false)}
                        aria-label="Close account menu"
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#1E3A8A]/10 dark:bg-blue-500/15 px-2 py-0.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                      <ClipboardCheck className="h-3 w-3" />
                      {callerSubRole ? ADMIN_ROLE_LABELS[callerSubRole] || callerSubRole : 'Restricted'}
                    </span>
                  </div>

                  <RoleExperienceSwitcher
                    currentExperience="admin"
                    locale={locale}
                    variant="menu"
                    onNavigate={() => setAccountSheetOpen(false)}
                  />

                  <div className="border-t border-slate-100 dark:border-slate-800 p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountSheetOpen(false);
                        setLogoutModalOpen(true);
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-2.5 text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:hover:bg-rose-900/35"
                    >
                      <LogOut className="h-4 w-4 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main
        className={`mx-auto max-w-6xl space-y-3.5 overflow-x-clip px-3 py-3 ${
          hideRootDock
            ? 'pb-[calc(8rem+env(safe-area-inset-bottom))]'
            : 'pb-[calc(7.5rem+env(safe-area-inset-bottom))]'
        } sm:px-6 sm:py-5 lg:pb-12`}
      >
        {!hideRootDock && (
          <AdminBottomDock
            variant="desktop"
            activeTab={activeTab}
            pendingApprovalsCount={pendingApprovalsTotal}
            pendingStoresCount={pendingStoresBadgeTotal}
            pendingOrdersCount={pendingOrdersTotal}
            onSelectTab={(tab) => {
              setCampaignWizardOpen(false);
              if (tab === 'stores') setStoresInitialFilter('ALL');
              setActiveTab(tab);
              if (tab === 'more') setMoreSubView('hub');
            }}
          />
        )}

        {metricsError && (
          <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
            {metricsError}
          </p>
        )}

        {/* 1. HOME TAB: Highlighted Store Submission Alerts + Pending Action Queue + Executive KPIs */}
        {activeTab === 'home' && (
          <div className="space-y-3.5">
            {((metrics.pendingNewStoresSummary && metrics.pendingNewStoresSummary.length > 0) ||
              (metrics.pendingChangeStoresSummary && metrics.pendingChangeStoresSummary.length > 0)) && (
              <div className="space-y-2">
                {metrics.pendingNewStoresSummary && metrics.pendingNewStoresSummary.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStoresInitialFilter('NEEDS_REVIEW');
                      setActiveTab('stores');
                    }}
                    className="flex min-h-[52px] w-full items-center justify-between gap-2.5 rounded-2xl border border-amber-300 dark:border-amber-700/60 border-l-4 border-l-amber-500 bg-amber-50/75 dark:bg-amber-950/50 px-3.5 py-2.5 text-left transition hover:border-[#1E3A8A] dark:hover:border-blue-400 hover:bg-amber-50 dark:hover:bg-amber-900/35"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="shrink-0 whitespace-nowrap rounded-lg bg-amber-500 px-2 py-1 text-[11px] font-extrabold leading-none text-slate-950">
                        NEW
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
                          {metrics.pendingNewStoresSummary[0].nameEn}
                          {metrics.pendingNewStoresSummary.length > 1
                            ? ` (+${metrics.pendingNewStoresSummary.length - 1} more)`
                            : ''}
                        </span>
                        <span className="block truncate text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                          New store awaiting KYC, UPI &amp; catalogue review
                        </span>
                      </span>
                    </span>
                    <span className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#1E3A8A] px-2.5 text-xs font-extrabold text-[#F59E0B]">
                      Review
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                )}

                {metrics.pendingChangeStoresSummary && metrics.pendingChangeStoresSummary.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStoresInitialFilter('CHANGES_REQUESTED');
                      setActiveTab('stores');
                    }}
                    className="flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-2xl border border-orange-300 dark:border-orange-700/60 bg-orange-50/90 dark:bg-orange-950/55 px-3.5 py-2 text-left shadow-2xs transition hover:border-[#1E3A8A] dark:hover:border-blue-400"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="rounded-lg bg-orange-200 px-2 py-0.5 text-[11px] font-extrabold uppercase text-orange-950">
                        Edit
                      </span>
                      <span className="min-w-0 truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                        Store profile/theme changes awaiting approval:{' '}
                        {metrics.pendingChangeStoresSummary[0].nameEn}
                        {metrics.pendingChangeStoresSummary.length > 1
                          ? ` (+${metrics.pendingChangeStoresSummary.length - 1} more)`
                          : ''}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                      Review
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                )}
              </div>
            )}

            {(pendingApprovalsTotal > 0 ||
              metrics.pendingStores > 0 ||
              pendingStoreChangesTotal > 0 ||
              pendingOrdersTotal > 0) && (
              <section className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/50 p-3.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                    Pending Action Queue
                  </p>
                  <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-xs font-extrabold text-amber-950 dark:text-amber-200">
                    {metrics.pendingStores +
                      pendingStoreChangesTotal +
                      pendingApprovalsTotal +
                      pendingOrdersTotal}{' '}
                    urgent
                  </span>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {pendingStoreChangesTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStoresInitialFilter('CHANGES_REQUESTED');
                        setActiveTab('stores');
                      }}
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-orange-300 bg-white dark:bg-slate-900 px-3 py-2 text-left text-xs font-extrabold text-slate-900 dark:text-slate-100 shadow-2xs hover:border-[#1E3A8A] dark:hover:border-blue-400"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 inline-block rounded bg-orange-100 dark:bg-orange-950/70 px-1.5 py-0.5 text-xs font-extrabold uppercase text-orange-900 dark:text-orange-200">
                          Edit
                        </span>
                        {pendingStoreChangesTotal} Store change{' '}
                        {pendingStoreChangesTotal === 1 ? 'request' : 'requests'} awaiting approval →
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                    </button>
                  )}
                  {metrics.pendingStores > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStoresInitialFilter('NEEDS_REVIEW');
                        setActiveTab('stores');
                      }}
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 px-3 py-2 text-left text-xs font-extrabold text-slate-900 dark:text-slate-100 hover:border-[#1E3A8A] dark:hover:border-blue-400"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 inline-block rounded bg-rose-100 dark:bg-rose-900/45 px-1.5 py-0.5 text-xs font-extrabold uppercase text-rose-800 dark:text-rose-300">
                          P1
                        </span>
                        {metrics.pendingStores}{' '}
                        {metrics.pendingStores === 1 ? 'Store' : 'Stores'} KYC approval
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                    </button>
                  )}
                  {pendingOrdersTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 px-3 py-2 text-left text-xs font-extrabold text-slate-900 dark:text-slate-100 hover:border-[#1E3A8A] dark:hover:border-blue-400"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 inline-block rounded bg-amber-100 dark:bg-amber-900/45 px-1.5 py-0.5 text-xs font-extrabold uppercase text-amber-900 dark:text-amber-200">
                          Live
                        </span>
                        {pendingOrdersTotal}{' '}
                        {pendingOrdersTotal === 1 ? 'Order' : 'Orders'} awaiting accept
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                    </button>
                  )}
                  {pendingApprovalsTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setApprovalsSubTab(
                          (metrics.pendingSellerPaymentsCount ?? 0) > 0
                            ? 'payments'
                            : (metrics.pendingSkuSync ?? 0) + (metrics.productsPendingApproval ?? 0) > 0
                              ? 'skus'
                              : 'promos'
                        );
                        setActiveTab('approvals');
                      }}
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 px-3 py-2 text-left text-xs font-extrabold text-slate-900 dark:text-slate-100 hover:border-[#1E3A8A] dark:hover:border-blue-400"
                    >
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 inline-block rounded bg-blue-100 dark:bg-blue-900/50 px-1.5 py-0.5 text-xs font-extrabold uppercase text-[#1E3A8A] dark:text-blue-300">
                          Queue
                        </span>
                        {pendingApprovalsTotal} Banner/SKU/Payment review
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                    </button>
                  )}
                </div>
              </section>
            )}

            <AdminOverviewPanel
              onSelectWorkspace={navigateFromOverview}
              refreshSignal={refreshSignal}
            />
          </div>
        )}

        {/* 2. APPROVALS TAB: Offer Banners, Store Bundles, Themes, SKU Moderation, Seller Payments & Pending Images */}
        {activeTab === 'approvals' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setApprovalsSubTab('promos')}
                className={`min-h-[44px] truncate rounded-lg px-2 text-xs font-extrabold transition ${
                  approvalsSubTab === 'promos'
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/60'
                }`}
              >
                Offers
                {(metrics.pendingBannersCount ?? 0) + (metrics.pendingBundlesCount ?? 0) > 0
                  ? ` (${(metrics.pendingBannersCount ?? 0) + (metrics.pendingBundlesCount ?? 0)})`
                  : ''}
              </button>
              <button
                type="button"
                onClick={() => setApprovalsSubTab('skus')}
                className={`min-h-[44px] truncate rounded-lg px-2 text-xs font-extrabold transition ${
                  approvalsSubTab === 'skus'
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/60'
                }`}
              >
                Products
                {(metrics.pendingSkuSync ?? 0) + (metrics.productsPendingApproval ?? 0) > 0
                  ? ` (${(metrics.pendingSkuSync ?? 0) + (metrics.productsPendingApproval ?? 0)})`
                  : ''}
              </button>
              <button
                type="button"
                onClick={() => setApprovalsSubTab('payments')}
                className={`min-h-[44px] truncate rounded-lg px-2 text-xs font-extrabold transition ${
                  approvalsSubTab === 'payments'
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/60'
                }`}
              >
                Payments
                {(metrics.pendingSellerPaymentsCount ?? 0) > 0
                  ? ` (${metrics.pendingSellerPaymentsCount})`
                  : ''}
              </button>
              <button
                type="button"
                onClick={() => setApprovalsSubTab('images')}
                className={`min-h-[44px] truncate rounded-lg px-2 text-xs font-extrabold transition ${
                  approvalsSubTab === 'images'
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/60'
                }`}
              >
                Images
              </button>
            </div>

            {approvalsSubTab === 'promos' ? (
              <AdminPromotionsAndThemesPanel />
            ) : approvalsSubTab === 'skus' ? (
              <ProductModerationAndSyncManager onDataChanged={handleDataUpdate} />
            ) : approvalsSubTab === 'images' ? (
              <AdminPendingImagesQueue onDataChanged={handleDataUpdate} />
            ) : (
              <AdminPaymentsQueue
                canReviewPayments={permissions.canReviewPayments}
                onDataChanged={handleDataUpdate}
              />
            )}
          </div>
        )}

        {/* 3. STORES TAB */}
        {activeTab === 'stores' && (
          <StoreApprovalsManager
            initialStatusFilter={storesInitialFilter}
            onDataChanged={handleDataUpdate}
          />
        )}

        {/* 4. ORDERS TAB */}
        {activeTab === 'orders' && (
          <AdminOrdersManager
            canResolveOrders={permissions.canApproveStores}
            onDataChanged={handleDataUpdate}
            onPendingOrdersCountChange={(count) =>
              setMetrics((prev) =>
                prev.pendingOrdersCount === count
                  ? prev
                  : { ...prev, pendingOrdersCount: count }
              )
            }
          />
        )}

        {/* 5. MORE / MANAGE HUB + SUB-VIEWS */}
        {activeTab === 'more' && (
          <div className="space-y-3">
            {moreSubView !== 'hub' && (
              <nav
                aria-label="Breadcrumb"
                className="flex min-w-0 items-center gap-1 border-b border-slate-200/80 pb-1 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400"
              >
                <button
                  type="button"
                  onClick={() => {
                    setCampaignWizardOpen(false);
                    setMoreSubView('hub');
                  }}
                  className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 font-semibold text-[#1E3A8A] transition hover:bg-slate-100 hover:underline dark:text-blue-300 dark:hover:bg-slate-800"
                >
                  More
                </button>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="min-w-0 truncate font-semibold text-slate-800 dark:text-slate-100">
                  {moreTiles.find((tile) => tile.id === moreSubView)?.title || moreSubView}
                </span>
              </nav>
            )}

            {moreSubView === 'hub' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {moreTiles
                  .filter((t) => t.allowed)
                  .map((tile) => {
                    const TileIcon = tile.icon;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => {
                          if (tile.id === 'offers') {
                            setCampaignsLaunchMode({ tab: 'campaigns', status: 'all', openWizard: false });
                          }
                          setMoreSubView(tile.id);
                        }}
                        className="group flex min-h-[60px] min-w-0 items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-left transition hover:border-[#1E3A8A]/40 active:scale-[0.99]"
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tile.iconCls}`}
                        >
                          <TileIcon className="h-4.5 w-4.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-extrabold leading-tight text-slate-950 dark:text-slate-50">
                            {tile.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                            {tile.subtitle}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-300" aria-hidden="true" />
                      </button>
                    );
                  })}
              </div>
            )}

            {moreSubView === 'leads' && <SellerLeadsManager onDataChanged={handleDataUpdate} />}
            {moreSubView === 'users' && (
              <div className="space-y-3">
                {callerSubRole === 'super_admin' && permissions.canManageUsers && (
                  <div className="flex gap-2 rounded-2xl border border-line bg-surface p-1.5">
                    <button
                      type="button"
                      onClick={() => setUsersSubTab('permissions')}
                      className={`min-h-[44px] flex-1 rounded-xl px-3 text-xs font-extrabold leading-[1.4] ${
                        usersSubTab === 'permissions'
                          ? 'bg-brand text-white'
                          : 'text-ink-secondary hover:bg-surface-subtle'
                      }`}
                    >
                      Admin Permissions
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsersSubTab('accounts')}
                      className={`min-h-[44px] flex-1 rounded-xl px-3 text-xs font-extrabold leading-[1.4] ${
                        usersSubTab === 'accounts'
                          ? 'bg-brand text-white'
                          : 'text-ink-secondary hover:bg-surface-subtle'
                      }`}
                    >
                      Accounts & Provisioning
                    </button>
                  </div>
                )}
                {callerSubRole === 'super_admin' &&
                permissions.canManageUsers &&
                usersSubTab === 'permissions' ? (
                  <AdminPermissionsManager onDataChanged={handleDataUpdate} />
                ) : (
                  <UserManagementManager onDataChanged={handleDataUpdate} />
                )}
              </div>
            )}
            {moreSubView === 'master' && <MasterItemManager onDataChanged={handleDataUpdate} />}
            {moreSubView === 'categories' && <CategoriesManager />}
            {moreSubView === 'settings' && (
              <PlatformSettingsManager section="hub" onDataChanged={handleDataUpdate} aboveDock={false} />
            )}
            {moreSubView === 'cities' && (
              <div className="space-y-4">
                <CitiesManager onDataChanged={refreshMetrics} />
                <TestDataSeederBar onSeeded={refreshMetrics} />
              </div>
            )}
            {moreSubView === 'offers' && (
              <PromotionalOffersManager
                key={`${campaignsLaunchMode.tab}_${campaignsLaunchMode.status}_${campaignsLaunchMode.openWizard}`}
                initialSubTab={campaignsLaunchMode.tab}
                initialStatusFilter={campaignsLaunchMode.status}
                initialOpenWizard={campaignsLaunchMode.openWizard}
                onWizardOpenChange={setCampaignWizardOpen}
                onDataChanged={handleDataUpdate}
              />
            )}
            {moreSubView === 'townUpdates' && <AdminTownUpdatesManager />}
            {moreSubView === 'reviews' && <ProductReviewsModeration />}
            {moreSubView === 'growth' && <PlansAndReferralsManager />}
            {moreSubView === 'payments' && (
              <AdminPaymentsQueue
                canReviewPayments={permissions.canReviewPayments}
                onDataChanged={handleDataUpdate}
              />
            )}
            {moreSubView === 'merch' && (
              <AdminSectionErrorBoundary
                sectionName="Storefront Merchandise & Sync"
                onOpenFallbackTab={() => setMoreSubView('merch')}
                fallbackTabLabel="Reload Storefront Merch"
              >
                <StorefrontMerchandisingManager onDataChanged={refreshMetrics} aboveDock={false} />
              </AdminSectionErrorBoundary>
            )}
            {moreSubView === 'notifications' && (
              <div className="space-y-5">
                <NotificationAnalyticsManager />
                <NotificationPreferencesPanel portal="admin" />
              </div>
            )}
            {moreSubView === 'tickets' && (
              <TicketsBoard portal="admin" locale={locale === 'kn' ? 'kn' : 'en'} />
            )}
            {moreSubView === 'audit' && <AdminAuditLogsPanel />}
            {moreSubView === 'trash' && <TrashManager onDataChanged={handleDataUpdate} />}
          </div>
        )}

        <HyloTrustFooter
          locale={locale === 'kn' ? 'kn' : 'en'}
          variant="admin"
          compact
          className="mt-8"
        />
      </main>

      {/* Mobile Fixed 5-Option Bottom Dock (hidden inside Campaign Wizard) */}
      {!campaignWizardOpen && !hideRootDock && (
        <AdminBottomDock
          variant="mobile"
          activeTab={activeTab}
          pendingApprovalsCount={pendingApprovalsTotal}
          pendingStoresCount={pendingStoresBadgeTotal}
          pendingOrdersCount={pendingOrdersTotal}
          onSelectTab={(tab) => {
            setCampaignWizardOpen(false);
            if (tab === 'stores') setStoresInitialFilter('ALL');
            setActiveTab(tab);
            if (tab === 'more') setMoreSubView('hub');
          }}
        />
      )}

      <ConfirmModal
        open={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        busy={signingOut}
        severity="warning"
        title="Sign out of Admin Console?"
        entityName={user?.email || undefined}
        description="Signing out ends your Admin session on this browser."
        confirmLabel="Sign Out"
        cancelLabel="Stay Signed In"
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await logout();
            setLogoutModalOpen(false);
            router.replace(`/${locale}`);
          } catch (err) {
            setMetricsError(err instanceof Error ? err.message : 'Sign out failed.');
          } finally {
            setSigningOut(false);
          }
        }}
      />
    </div>
  );
}
