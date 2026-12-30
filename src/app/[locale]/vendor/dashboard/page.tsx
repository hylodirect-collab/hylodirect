'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  Award,
  BadgePercent,
  BarChart3,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  LifeBuoy,
  LogOut,
  Megaphone,
  Power,
  Settings,
  Shield,
  ShoppingBag,
  Store,
  HelpCircle,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useWorkspaceBackHandler } from '@/components/navigation/BackNavigationProvider';
import { apiFetch } from '@/lib/api/client';
import { CityConfig } from '@/types/admin';
import { StoreProfile } from '@/types/catalog';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { VendorInventoryManager } from '@/components/vendor/VendorInventoryManager';
import { VendorOrdersQueue } from '@/components/vendor/VendorOrdersQueue';
import { VendorPlanAndReferralCard } from '@/components/vendor/VendorPlanAndReferralCard';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { RoleExperienceSwitcher } from '@/components/common/RoleExperienceSwitcher';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { NotificationsBellDrawer } from '@/components/common/NotificationsBellDrawer';
import { HeaderSettingsPopover } from '@/components/customer/HeaderSettingsPopover';
import { NotificationPreferencesPanel } from '@/components/common/NotificationPreferencesPanel';
import { ThemeModeSwitch } from '@/components/ui/glass-controls';
import { VendorOperationalOverview } from '@/components/vendor/VendorOperationalOverview';
import { VendorStoreSettingsPanel } from '@/components/vendor/VendorStoreSettingsPanel';
import { SellerOnboardingWizard } from '@/components/vendor/SellerOnboardingWizard';
import { SellerBottomDock, type SellerWorkspaceTab } from '@/components/vendor/SellerBottomDock';
import { StoreScheduleEditor } from '@/components/vendor/StoreScheduleEditor';
import { SellerBannersManager } from '@/components/vendor/SellerBannersManager';
import { StampCardSettingsPanel } from '@/components/vendor/StampCardSettingsPanel';
import { TicketsBoard } from '@/components/tickets/TicketsBoard';
import { AdminSectionErrorBoundary } from '@/components/admin/AdminSectionErrorBoundary';
import { PageHeader } from '@/components/common/BrandUI';
import { HyloAdminSkeleton } from '@/components/common/HyloSkeletons';
import { normalizeUserRoles } from '@/lib/auth/rbac';
import { evaluateStoreAvailability } from '@/lib/store/schedule';

export default function VendorDashboardPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const { user, ready: authReady, logout } = useAuthSession();

  const [store, setStore] = useState<StoreProfile | null>(null);
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [activeTab, setActiveTab] = useState<SellerWorkspaceTab>('overview');
  const [storeSubView, setStoreSubView] = useState<
    'hub' | 'profile' | 'availability' | 'banners' | 'loyalty' | 'tickets' | 'account'
  >('hub');
  const [profileInitialSection, setProfileInitialSection] = useState<
    'branding' | 'identity' | 'location' | 'fulfillment' | 'payments' | undefined
  >(undefined);
  const [inventorySubTab, setInventorySubTab] = useState<
    'shelf' | 'master' | 'create_sku' | 'bundles' | 'restock'
  >('shelf');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [availabilityConfirmOpen, setAvailabilityConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [autoResumeNextOpen, setAutoResumeNextOpen] = useState(true);
  const [closedNote, setClosedNote] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recentRatings, setRecentRatings] = useState<
    Array<{ orderId: string; stars: number; comment?: string; ratedAt: string }>
  >([]);

  const loadVendorData = async (): Promise<boolean> => {
    try {
      const response = await apiFetch('/api/v1/vendor/dashboard', { cache: 'no-store' });
      setErrorMsg(null);
      const result = (await response.json()) as {
        store?: StoreProfile | null;
        recentRatings?: Array<{ orderId: string; stars: number; comment?: string; ratedAt: string }>;
        cities?: CityConfig[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || 'Could not load your store details.');
      setCities(result.cities || []);
      if (Array.isArray(result.recentRatings)) {
        setRecentRatings(result.recentRatings);
      }

      if (result.store) {
        setStore(result.store);
        setClosedNote(result.store.closedNote || '');
        if (result.store.manualOverride) {
          setAutoResumeNextOpen(result.store.manualOverride.autoResumeNextOpen !== false);
        }
      } else {
        setActiveTab('settings');
      }
      return true;
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not load your store details.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      router.replace(`/${locale}/vendor?next=${encodeURIComponent(`/${locale}/vendor/dashboard`)}`);
      return;
    }
    const hasStoreOwnerAccess =
      user.experiences?.storeOwner ??
      normalizeUserRoles({
        role: user.role,
        roles: user.roles,
        adminRole: user.adminRole,
        hasStore: user.hasStore,
      }).includes('vendor');
    if (!hasStoreOwnerAccess) {
      router.replace(user.experiences?.admin ? `/${locale}/admin` : `/${locale}`);
      return;
    }
    // Redirect any legacy Storefront Theme deep link to unified Store Profile & Theme
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const subParam = sp.get('subView') || sp.get('tab') || sp.get('section');
      if (subParam === 'theme' || subParam === 'branding') {
        queueMicrotask(() => {
          setActiveTab('settings');
          setStoreSubView('profile');
          setProfileInitialSection('branding');
        });
      } else if (subParam === 'profile') {
        queueMicrotask(() => {
          setActiveTab('settings');
          setStoreSubView('profile');
        });
      }
    }
    void Promise.resolve().then(loadVendorData);
    // Load once per authenticated identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, locale, router, user?.uid]);

  // Refetch live store profile on window focus / tab visibility so Admin approval immediately clears pending banners
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadVendorData();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [authReady, user?.uid]);

  const openStoreSubView = (
    subView: 'profile' | 'availability' | 'banners' | 'loyalty' | 'theme' | 'tickets' | 'account'
  ) => {
    setActiveTab('settings');
    if (subView === 'theme') {
      setProfileInitialSection('branding');
      setStoreSubView('profile');
      return;
    }
    setProfileInitialSection(undefined);
    setStoreSubView(subView);
  };

  // Also refresh when entering Store Profile settings view
  useEffect(() => {
    if (authReady && user?.uid && activeTab === 'settings' && storeSubView === 'profile') {
      void Promise.resolve().then(loadVendorData);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, storeSubView]);

  const triggerRevalidate = async (targetCityId: string) => {
    const response = await apiFetch('/api/v1/cache/revalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cityId: targetCityId }),
    });
    if (!response.ok) {
      const result = (await response.json()) as { error?: string };
      throw new Error(result.error || 'Could not refresh the public store listing.');
    }
  };

  const availability = useMemo(
    () => evaluateStoreAvailability(store, locale),
    [store, locale]
  );

  useWorkspaceBackHandler(() => {
    if (activeTab === 'settings' && storeSubView !== 'hub') {
      setStoreSubView('hub');
      return true;
    }
    if (activeTab === 'plan') {
      setActiveTab('settings');
      setStoreSubView('hub');
      return true;
    }
    if (activeTab !== 'overview') {
      setActiveTab('overview');
      return true;
    }
    return false;
  }, Boolean(store));

  const handleToggleStoreOpen = async () => {
    if (!user || !store) return;
    setTogglingOpen(true);
    setToast(null);
    setErrorMsg(null);
    try {
      const nextOpen = !availability.isOpen;
      const response = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isOpen: nextOpen,
          autoResumeNextOpen,
          closedNote: nextOpen ? '' : closedNote.trim() || 'Temporarily closed by store owner',
        }),
      });
      const result = (await response.json()) as { store?: StoreProfile; error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not update store availability.');
      if (result.store) setStore(result.store);
      else setStore({ ...store, isOpen: nextOpen });
      await triggerRevalidate(store.cityId);
      setToast(
        nextOpen
          ? isKn
            ? 'ನಿಮ್ಮ ಅಂಗಡಿ ಈಗ ಆರ್ಡರ್‌ಗಳಿಗೆ ತೆರೆದಿದೆ!'
            : 'Your store is now OPEN for orders!'
          : isKn
            ? 'ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಮುಚ್ಚಲಾಗಿದೆ.'
            : 'Your store is now CLOSED. New orders are paused.'
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update store availability.');
    } finally {
      setTogglingOpen(false);
    }
  };

  const handleResumeSchedule = async () => {
    if (!user || !store) return;
    setTogglingOpen(true);
    setToast(null);
    setErrorMsg(null);
    try {
      const response = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearOverride: true }),
      });
      const result = (await response.json()) as { store?: StoreProfile; error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not resume schedule.');
      if (result.store) setStore(result.store);
      await triggerRevalidate(store.cityId);
      setToast(isKn ? 'ಸ್ವಯಂಚಾಲಿತ ವೇಳಾಪಟ್ಟಿ ಪುನಃ ಪ್ರಾರಂಭಿಸಲಾಗಿದೆ.' : 'Resumed automatic weekly schedule.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not resume schedule.');
    } finally {
      setTogglingOpen(false);
    }
  };

  if (loading) {
    return <HyloAdminSkeleton />;
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-canvas text-ink">
      {/* Clean Mobile-First Header with Persistent Bilingual Switch */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-2 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
            <HyloDirectLogo className="h-7 w-7 shrink-0 sm:h-9 sm:w-9" />
            <div className="min-w-0 flex-1">
              <h1
                title={store ? store.name?.en : 'Register Your Store on HyloDirect'}
                className="line-clamp-1 text-[13px] font-extrabold leading-tight text-slate-950 dark:text-slate-50 sm:text-base"
              >
                {store
                  ? (isKn ? store.name?.kn : store.name?.en) || store.name?.en
                  : isKn
                    ? 'HyloDirect ನಲ್ಲಿ ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ'
                    : 'Register Your Store on HyloDirect'}
              </h1>
              <p className="truncate text-[10px] font-medium text-slate-600 dark:text-slate-300 sm:text-[11px]">
                {isKn ? 'ಮಾರಾಟಗಾರರ ಪೋರ್ಟಲ್' : 'Store Partner Portal'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {store && (
              <button
                type="button"
                onClick={() => setAvailabilityConfirmOpen(true)}
                disabled={togglingOpen}
                aria-label={
                  availability.isOpen
                    ? isKn
                      ? 'ಅಂಗಡಿ ಮುಚ್ಚಿ'
                      : 'Close store'
                    : isKn
                      ? 'ಅಂಗಡಿ ತೆರೆಯಿರಿ'
                      : 'Open store'
                }
                aria-busy={togglingOpen}
                className={`hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-extrabold text-white transition disabled:cursor-wait disabled:opacity-60 sm:h-9 sm:gap-1.5 sm:px-3 sm:text-xs ${
                  availability.isOpen
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ring-2 ring-white/70 sm:h-2 sm:w-2 ${
                    availability.isOpen ? 'bg-[#10B981]' : 'bg-rose-400'
                  }`}
                />
                <span>{availability.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed')}</span>
              </button>
            )}
            <NotificationsBellDrawer audience="seller" refreshSignal={refreshSignal} denseMobile />
            <HeaderSettingsPopover />
            <RoleExperienceSwitcher
              currentExperience="storeOwner"
              locale={locale}
              className="hidden md:flex"
            />
          </div>
        </div>
      </header>

      <main
        className={`mx-auto max-w-5xl overflow-x-clip px-3.5 sm:px-6 sm:py-6 lg:pb-12 ${
          activeTab === 'inventory'
            ? 'space-y-3 pt-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))]'
            : 'space-y-4 py-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]'
        }`}
      >
        {toast && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-bold text-emerald-900 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{toast}</span>
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-sm font-semibold text-rose-800 dark:text-rose-300"
          >
            {errorMsg}
          </div>
        )}

        {!store && (
          <SellerOnboardingWizard
            locale={locale}
            onCompleted={async () => {
              setRefreshSignal((s) => s + 1);
              await loadVendorData();
              setActiveTab('overview');
            }}
          />
        )}

        {store && (
          <>
            {/* Desktop Top Navigation Bar */}
            {!(activeTab === 'settings' && storeSubView === 'profile') && (
              <SellerBottomDock
                variant="desktop"
                locale={locale}
                activeTab={activeTab}
                pendingOrdersCount={pendingOrdersCount}
                onSelectTab={(tab) => {
                  setActiveTab(tab);
                  if (tab === 'settings') setStoreSubView('hub');
                }}
              />
            )}

            {/* Concise Status Banners only when Verification Pending or Paused on Availability view */}
            {activeTab === 'settings' && storeSubView === 'availability' && (!store.isApproved || store.isPausedForDues) && (
              <div className="space-y-2">
                {!store.isApproved && (
                  <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 p-3 text-xs text-[#1E3A8A] dark:text-blue-300">
                    <strong>{isKn ? 'ಪರಿಶೀಲನೆ ಬಾಕಿಯಿದೆ:' : 'Verification pending:'}</strong>{' '}
                    {isKn
                      ? 'ನಿಮ್ಮ ಅಂಗಡಿ ವಿವರಗಳನ್ನು ಕಳುಹಿಸಲಾಗಿದೆ. ಆಡಳಿತ ಅನುಮೋದಿಸಿದ ನಂತರ ಗ್ರಾಹಕರು ಆರ್ಡರ್ ಮಾಡಬಹುದು.'
                      : 'Your shop details are submitted. Customers can order once HyloDirect Admin approves your store and UPI details.'}
                  </div>
                )}
                {store.isPausedForDues && (
                  <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
                    <strong>Storefront paused:</strong> Pending platform dues must be settled with HyloDirect Admin before customers can place new orders.
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {store && activeTab === 'overview' && (
          <VendorOperationalOverview
            store={store}
            recentRatings={recentRatings}
            refreshSignal={refreshSignal}
            onPendingActionsCount={setPendingOrdersCount}
            onNavigateTab={(tab, subTab) => {
              if (subTab) setInventorySubTab(subTab);
              setActiveTab(tab);
            }}
            onOpenStoreSubView={openStoreSubView}
            onOpenAvailabilityModal={() => setAvailabilityConfirmOpen(true)}
            onStoreUpdated={(updatedStore) => setStore(updatedStore)}
          />
        )}

        {store && activeTab === 'orders' && (
          <VendorOrdersQueue
            store={store}
            onPendingActionsCount={setPendingOrdersCount}
            onOpenTickets={() => {
              setActiveTab('settings');
              setStoreSubView('tickets');
            }}
            onStoreRefresh={async () => {
              setRefreshSignal((s) => s + 1);
              await loadVendorData();
            }}
          />
        )}

        {store && activeTab === 'inventory' && (
          <VendorInventoryManager
            store={store}
            initialSubTab={inventorySubTab}
            onInventoryChanged={() => setRefreshSignal((s) => s + 1)}
          />
        )}

        {store && activeTab === 'plan' && (
          <div className="space-y-3 pb-4">
            <PageHeader
              backLabel={isKn ? 'ಖಾತೆ' : 'Account'}
              onBack={() => {
                setActiveTab('settings');
                setStoreSubView('hub');
              }}
              title={isKn ? 'ಯೋಜನೆ ಮತ್ತು ರೇಫರಲ್' : 'Plans & Billing'}
              className="border-b border-slate-200/80 dark:border-slate-800 pb-2"
            />
            <VendorPlanAndReferralCard
              store={store}
              onRefresh={async () => {
                await loadVendorData();
              }}
            />
          </div>
        )}

        {(!store || activeTab === 'settings') && (
          <div className="space-y-3.5">
            {store && storeSubView !== 'hub' && (
              <PageHeader
                backLabel={isKn ? 'ಅಂಗಡಿ & ಖಾತೆ' : 'Store & Account'}
                onBack={() => setStoreSubView('hub')}
                title={
                  storeSubView === 'availability'
                    ? isKn
                      ? 'ಲಭ್ಯತೆ & ಸಮಯ'
                      : 'Weekly Hours'
                    : storeSubView === 'profile'
                      ? isKn
                        ? 'ಅಂಗಡಿ ಸೆಟ್ಟಿಂಗ್‌ಗಳು'
                        : 'Store Settings'
                      : storeSubView === 'banners'
                        ? isKn
                          ? 'ಆಫರ್ ಬ್ಯಾನರ್‌ಗಳು'
                          : 'Offers & Promos'
                        : storeSubView === 'loyalty'
                          ? isKn
                            ? 'ಸ್ಟ್ಯಾಂಪ್ ಕಾರ್ಡ್'
                            : 'Stamp Cards'
                        : storeSubView === 'tickets'
                          ? isKn
                            ? 'ಬೆಂಬಲ ಟಿಕೆಟ್‌ಗಳು'
                            : 'Support Tickets'
                          : isKn
                            ? 'ಖಾತೆ & ಭಾಷೆ'
                            : 'Settings & Language'
                }
                className="border-b border-slate-200/80 dark:border-slate-800 pb-2"
              />
            )}

            {store && storeSubView === 'hub' && (() => {
              const ownerName = (user?.displayName || '').trim() || 'Partner';
              const initials = ownerName
                .split(/\s+/)
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase() || 'HD';
              return (
              <div className="space-y-3.5">
                {/* Navy Seller Greeting Card (No raw Firestore ID) */}
                <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1E3A8A] via-[#172E6E] to-[#112457] p-4 text-white shadow-[0_14px_30px_-18px_rgba(30,58,138,0.65)]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {store.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={store.logoUrl}
                          alt={store.name?.en || 'Store logo'}
                          className="h-12 w-12 shrink-0 rounded-full border-2 border-[#F59E0B] bg-white dark:bg-slate-900 object-cover shadow-inner"
                        />
                      ) : (
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-extrabold text-white ring-2 ring-[#F59E0B] shadow-inner">
                          {initials}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-base font-extrabold leading-tight text-white">
                          {isKn ? `ನಮಸ್ಕಾರ, ${ownerName}` : `Hello, ${ownerName}`}
                        </p>
                        <p className="mt-0.5 truncate text-xs font-bold text-amber-200">
                          {store.name?.en || store.name?.kn || 'Your Store'}
                        </p>
                        {(user?.email || user?.phone) && (
                          <p className="mt-0.5 truncate text-[11px] text-blue-100/85">
                            {user?.email || user?.phone}
                          </p>
                        )}
                      </div>
                    </div>
                    {(store.isApproved || store.hasPendingChanges) && (
                      <Link
                        href={`/${locale}/store/${store.id}?preview=1`}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-2.5 text-[11px] font-extrabold text-white backdrop-blur-xs transition hover:bg-white/20"
                      >
                        <span>{isKn ? 'ಪೂರ್ವವೀಕ್ಷಣೆ' : 'Preview Store'}</span>
                        <ExternalLink className="h-3 w-3 text-[#F59E0B]" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-100 ring-1 ring-emerald-300/40">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
                      {availability.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed')}
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white/95">
                      {store.isApproved
                        ? isKn ? 'ಅನುಮೋದಿತ ಮತ್ತು ಲೈವ್' : 'Approved & Live'
                        : isKn ? 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ' : 'Setup in Progress'}
                    </span>
                  </div>
                </section>

                {/* Grouped Store Tools Card (divide-y) */}
                <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 shadow-2xs">
                  {[
                    {
                      id: 'availability',
                      title: isKn ? 'ಲಭ್ಯತೆ & ಸಮಯ' : 'Availability & Hours',
                      subtitle: availability.isOpen ? 'Open for Orders' : 'Closed',
                      badgeCls: availability.isOpen
                        ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300',
                      icon: Power,
                      iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
                      onClick: () => setStoreSubView('availability'),
                    },
                    {
                      id: 'profile',
                      title: isKn ? 'ಅಂಗಡಿ ಸೆಟ್ಟಿಂಗ್‌ಗಳು' : 'Store Settings',
                      subtitle: isKn
                        ? 'ಲೋಗೋ, ಸಮಯ, ವಿಳಾಸ & UPI'
                        : 'Logo, hours, address & UPI',
                      icon: Store,
                      iconCls: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
                      onClick: () => {
                        setProfileInitialSection(undefined);
                        setStoreSubView('profile');
                      },
                    },
                    {
                      id: 'inventory',
                      title: isKn ? 'ದಾಸ್ತಾನು & ಕಾಂಬೊ' : 'Catalogue & SKUs',
                      subtitle: isKn ? 'ದಾಸ್ತಾನು ತೆರೆಯಿರಿ' : 'Shelf, Master & Combos',
                      icon: Boxes,
                      iconCls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
                      onClick: () => setActiveTab('inventory'),
                    },
                    {
                      id: 'banners',
                      title: isKn ? 'ಆಫರ್ ಬ್ಯಾನರ್‌ಗಳು' : 'Offers & Promos',
                      subtitle: isKn ? 'ಪ್ರಚಾರ ಬ್ಯಾನರ್‌ಗಳು' : 'Store banners & codes',
                      icon: Megaphone,
                      iconCls: 'bg-amber-50 dark:bg-amber-950/40 text-[#D97706]',
                      onClick: () => setStoreSubView('banners'),
                    },
                    {
                      id: 'loyalty',
                      title: isKn ? 'ಸ್ಟ್ಯಾಂಪ್ ಕಾರ್ಡ್' : 'Stamp Cards',
                      subtitle: isKn ? 'ಪುನರಾವರ್ತಿತ ಗ್ರಾಹಕರ ರಿಯಾಯಿತಿ' : 'Seller-funded repeat rewards',
                      icon: Award,
                      iconCls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
                      onClick: () => setStoreSubView('loyalty'),
                    },
                    {
                      id: 'plans',
                      title: isKn ? 'ಯೋಜನೆ & ಬಿಲ್ಲಿಂಗ್' : 'Plans & Billing',
                      subtitle: isKn ? 'ರೇಫರಲ್ & ಯೋಜನೆ' : 'Growth & referrals',
                      icon: BadgePercent,
                      iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
                      onClick: () => setActiveTab('plan'),
                    },
                    {
                      id: 'analytics',
                      title: isKn ? 'ಅಂಗಡಿ ವಿಶ್ಲೇಷಣೆ' : 'Store Analytics',
                      subtitle: isKn ? 'ಮಾರಾಟ & ಆರ್ಡರ್' : 'KPIs & sales summary',
                      icon: BarChart3,
                      iconCls: 'bg-sky-50 dark:bg-sky-950/45 text-sky-700',
                      onClick: () => setActiveTab('overview'),
                    },
                    {
                      id: 'tickets',
                      title: isKn ? 'ಬೆಂಬಲ ಟಿಕೆಟ್‌ಗಳು' : 'Support Tickets',
                      subtitle: isKn ? 'ಆರ್ಡರ್ ದೂರು & ಉತ್ತರ' : 'Customer issues & replies',
                      icon: LifeBuoy,
                      iconCls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300',
                      onClick: () => setStoreSubView('tickets'),
                    },
                    {
                      id: 'account',
                      title: isKn ? 'ಸೆಟ್ಟಿಂಗ್ & ಭಾಷೆ' : 'Settings & Language',
                      subtitle: isKn ? 'ಎಚ್ಚರಿಕೆ, ಭಾಷೆ, ನಿರ್ಗಮಿಸಿ' : 'Alerts, EN/ಕನ್ನಡ, Exit',
                      icon: Settings,
                      iconCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
                      onClick: () => setStoreSubView('account'),
                    },
                  ].map((tile) => {
                    const TileIcon = tile.icon;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={tile.onClick}
                        className="group flex min-h-[56px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-50/80 dark:hover:bg-slate-800/80 active:bg-slate-100/70 dark:active:bg-slate-800"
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
                          {tile.badgeCls ? (
                            <span
                              className={`mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold leading-tight ${tile.badgeCls}`}
                            >
                              {tile.subtitle}
                            </span>
                          ) : (
                            <p className="mt-0.5 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                              {tile.subtitle}
                            </p>
                          )}
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-300" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>

                {/* Account, Role Switching, Support & Sign Out (Grouped divide-y) */}
                <section className="space-y-1.5">
                  <h3 className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isKn ? 'ಖಾತೆ & ಬೆಂಬಲ' : 'Account & Support'}
                  </h3>
                  <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 shadow-2xs">
                    <Link
                      href={`/${locale}`}
                      className="flex min-h-[48px] items-center justify-between px-3.5 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <ShoppingBag className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
                        {isKn ? 'ಗ್ರಾಹಕ ಅಪ್ಲಿಕೇಶನ್‌ಗೆ ಬದಲಿಸಿ' : 'Switch to Customer'}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </Link>

                    {user?.experiences?.admin && (
                      <Link
                        href={`/${locale}/admin`}
                        className="flex min-h-[48px] items-center justify-between px-3.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50/60"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Shield className="h-4 w-4" />
                          {isKn ? 'ಆಡಳಿತ ಕನ್ಸೋಲ್ ತೆರೆಯಿರಿ' : 'Admin Dashboard'}
                        </span>
                        <ChevronRight className="h-4 w-4 text-[#1E3A8A]/70 dark:text-blue-300/80" />
                      </Link>
                    )}

                    <Link
                      href={`/${locale}/help`}
                      className="flex min-h-[48px] items-center justify-between px-3.5 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <HelpCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-300" />
                        {isKn ? 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ' : 'Help & Support'}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => setLogoutModalOpen(true)}
                      className="flex min-h-[48px] w-full items-center justify-between px-3.5 text-xs font-extrabold text-rose-700 dark:text-rose-300 hover:bg-rose-50/80"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <LogOut className="h-4 w-4" />
                        {isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}
                      </span>
                      <ChevronRight className="h-4 w-4 text-rose-400" />
                    </button>
                  </div>
                </section>
              </div>
              );
            })()}

            {store && storeSubView === 'availability' && (
              <StoreScheduleEditor
                key={`sched_${store.id}_${store.updatedAt || ''}`}
                store={store}
                locale={locale}
                onSaved={async () => {
                  setRefreshSignal((s) => s + 1);
                  await loadVendorData();
                  setToast(
                    isKn
                      ? 'ಅಂಗಡಿ ಬದಲಾವಣೆಗಳನ್ನು ಸಲ್ಲಿಸಿ ಸಿಂಕ್ ಮಾಡಲಾಗಿದೆ.'
                      : 'Store changes submitted & synced.'
                  );
                }}
              />
            )}

            {store && storeSubView === 'profile' && (
              <AdminSectionErrorBoundary
                sectionName="Store Settings"
                resetDefaultsLabel={isKn ? 'ಡೀಫಾಲ್ಟ್ ಸೆಟ್ಟಿಂಗ್ ಮರುಹೊಂದಿಸಿ' : 'Reset to Default Settings'}
                onOpenFallbackTab={() => setStoreSubView('hub')}
                fallbackTabLabel={isKn ? 'ಖಾತೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to Store & Account'}
                onResetDefaults={async () => {
                  await apiFetch('/api/v1/vendor/theme', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      presetId: 'hylo_navy',
                      displayTemplate: 'bazaar_grid',
                      templateAccent: 'navy',
                      highlightBadges: [],
                      tagline: '',
                      story: '',
                      logoUrl: store.logoUrl || '',
                      coverBannerUrl: store.bannerUrl || '',
                      intent: 'publish',
                    }),
                  }).catch(() => undefined);
                  setRefreshSignal((s) => s + 1);
                  await loadVendorData();
                }}
              >
                <VendorStoreSettingsPanel
                  key={store.id}
                  store={store}
                  cities={cities}
                  initialExpandedSection={profileInitialSection}
                  onSaved={async (updatedStore) => {
                    if (updatedStore) {
                      setStore(updatedStore);
                    }
                    setRefreshSignal((s) => s + 1);
                    await loadVendorData();
                  }}
                />
              </AdminSectionErrorBoundary>
            )}

            {store && storeSubView === 'banners' && <SellerBannersManager storeId={store.id} />}

            {store && storeSubView === 'loyalty' && (
              <StampCardSettingsPanel
                storeNameEn={store.name?.en || ''}
                storeNameKn={store.name?.kn}
              />
            )}

            {store && storeSubView === 'tickets' && (
              <TicketsBoard portal="seller" locale={locale} compact />
            )}

            {store && storeSubView === 'account' && (
              <div className="space-y-3.5">
                <section className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {isKn ? 'ಭಾಷೆ' : 'App Language'}
                    </span>
                    <LanguageSwitcher />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {isKn ? 'ಪ್ರದರ್ಶನ ಮೋಡ್' : 'Display Mode'}
                    </span>
                    <ThemeModeSwitch locale={locale} variant="segmented" />
                  </div>
                  <div className="px-4 py-3">
                    <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {isKn ? 'ಪಾತ್ರ ಬದಲಿಸಿ' : 'Switch Workspace'}
                    </p>
                    <RoleExperienceSwitcher currentExperience="storeOwner" locale={locale} />
                  </div>
                  {store?.isApproved && (
                    <Link
                      href={`/${locale}/store/${store.id}`}
                      className="flex min-h-[48px] items-center justify-between px-4 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50/50"
                    >
                      <span className="inline-flex items-center gap-2">
                        <ExternalLink className="h-4 w-4" />
                        <span>{isKn ? 'ಗ್ರಾಹಕರ ಅಂಗಡಿ ನೋಡಿ' : 'View Live Storefront'}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#1E3A8A]/70 dark:text-blue-300/80" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setLogoutModalOpen(true)}
                    className="flex min-h-[48px] w-full items-center justify-between px-4 text-xs font-extrabold text-rose-700 dark:text-rose-300 hover:bg-rose-50/70"
                  >
                    <span className="inline-flex items-center gap-2">
                      <LogOut className="h-4 w-4" />
                      <span>{isKn ? 'ಹೊರಬನ್ನಿ' : 'Exit / Sign Out'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-rose-400" />
                  </button>
                </section>
                <NotificationPreferencesPanel portal="store_owner" />
              </div>
            )}
          </div>
        )}

        <HyloTrustFooter
          locale={locale}
          variant="vendor"
          compact
          className={activeTab === 'inventory' ? 'mt-3' : 'mt-8'}
        />
      </main>

      {/* Mobile Fixed 5-Option Bottom Dock Mounted at Root Shell Outside Scrollable Main */}
      {store && !(activeTab === 'settings' && storeSubView === 'profile') && (
        <SellerBottomDock
          variant="mobile"
          locale={locale}
          activeTab={activeTab}
          pendingOrdersCount={pendingOrdersCount}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            if (tab === 'settings') setStoreSubView('hub');
          }}
        />
      )}

      <ConfirmModal
        open={availabilityConfirmOpen}
        onClose={() => setAvailabilityConfirmOpen(false)}
        busy={togglingOpen}
        severity={availability.isOpen ? 'warning' : 'info'}
        icon={availability.isOpen ? <CalendarClock className="h-5 w-5" /> : <Store className="h-5 w-5" />}
        iconClassName={
          availability.isOpen
            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
            : 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
        }
        title={
          availability.isOpen
            ? (isKn ? 'ಅಂಗಡಿಯನ್ನು ಮುಚ್ಚುವಿರಾ?' : 'Store Availability & Hours')
            : (isKn ? 'ಅಂಗಡಿಯನ್ನು ತೆರೆಯುವಿರಾ?' : 'Store Availability & Hours')
        }
        description={
          <div className="space-y-2.5 text-left text-xs">
            <p className="font-semibold text-slate-700 dark:text-slate-300">
              {availability.isOpen
                ? isKn
                  ? 'ಪ್ರಸ್ತುತ ತೆರೆದಿದೆ. ಮುಚ್ಚಿದರೆ ಹೊಸ ಆರ್ಡರ್‌ಗಳನ್ನು ತಾತ್ಕಾಲಿಕವಾಗಿ ನಿಲ್ಲಿಸಲಾಗುತ್ತದೆ.'
                  : 'Currently OPEN. Closing pauses new customer orders until reopened.'
                : isKn
                  ? 'ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ. ತೆರೆದರೆ ಗ್ರಾಹಕರು ತಕ್ಷಣ ಆರ್ಡರ್ ಮಾಡಬಹುದು.'
                  : 'Currently CLOSED. Opening allows customers to place new orders.'}
            </p>
            {availability.nextEventLabel && (
              <p className="text-slate-500 dark:text-slate-400">{availability.nextEventLabel}</p>
            )}
            {!availability.isOpen && null}
            {availability.isOpen && (
              <input
                value={closedNote}
                onChange={(e) => setClosedNote(e.target.value)}
                placeholder="Optional note when closed (e.g. Opens at 4:30 PM)"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base text-slate-900 dark:text-slate-100 sm:text-xs"
              />
            )}
            {store?.schedule?.enabled && (
              <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={autoResumeNextOpen}
                  onChange={(e) => setAutoResumeNextOpen(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#1E3A8A]"
                />
                <span>
                  {isKn
                    ? 'ಮುಂದಿನ ನಿಗದಿತ ಸಮಯದಲ್ಲಿ ಸ್ವಯಂ ತೆರೆಯಿರಿ'
                    : 'Auto-resume at next scheduled open time'}
                </span>
              </label>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAvailabilityConfirmOpen(false);
                  setActiveTab('settings');
                  setStoreSubView('availability');
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isKn ? 'ವಾರದ ಸಮಯ (Hours)' : 'Edit Weekly Hours'}</span>
              </button>
              {availability.overrideActive && store?.schedule?.enabled && (
                <button
                  type="button"
                  disabled={togglingOpen}
                  onClick={async () => {
                    await handleResumeSchedule();
                    setAvailabilityConfirmOpen(false);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <span>{isKn ? 'ವೇಳಾಪಟ್ಟಿ ಅನುಸರಿಸಿ' : 'Resume Schedule'}</span>
                </button>
              )}
            </div>
          </div>
        }
        confirmLabel={availability.isOpen ? (isKn ? 'ಈಗ ಮುಚ್ಚಿ' : 'Close Store Now') : (isKn ? 'ಈಗ ತೆರೆಯಿರಿ' : 'Open Store Now')}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Keep Current'}
        onConfirm={async () => {
          await handleToggleStoreOpen();
          setAvailabilityConfirmOpen(false);
        }}
      />
      <ConfirmModal
        open={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        busy={signingOut}
        severity="warning"
        title={isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕರ ಕನ್ಸೋಲ್‌ನಿಂದ ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out of Store Owner Console?'}
        entityName={store?.name?.en || user?.email || undefined}
        description={
          isKn
            ? 'ಸೈನ್ ಔಟ್ ಮಾಡಿದರೆ ನೀವು ಮುಖಪುಟಕ್ಕೆ ಮರಳುತ್ತೀರಿ.'
            : 'Signing out ends your Store Owner session on this browser.'
        }
        confirmLabel={isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Stay Signed In'}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await logout();
            window.sessionStorage.setItem('hylodirect_logout_notice', '1');
            setLogoutModalOpen(false);
            router.replace(`/${locale}`);
          } catch (logoutError) {
            setErrorMsg(
              logoutError instanceof Error ? logoutError.message : 'Could not end your session.'
            );
          } finally {
            setSigningOut(false);
          }
        }}
      />
    </div>
  );
}
