'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BadgePercent,
  BarChart3,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Layers,
  LogOut,
  Megaphone,
  Palette,
  Power,
  RotateCcw,
  Settings,
  Store,
} from 'lucide-react';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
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
import { NotificationPreferencesPanel } from '@/components/common/NotificationPreferencesPanel';
import { SmartBackgroundSelector } from '@/components/common/SmartBackgroundSelector';
import { VendorOperationalOverview } from '@/components/vendor/VendorOperationalOverview';
import { VendorStoreSettingsPanel } from '@/components/vendor/VendorStoreSettingsPanel';
import { SellerOnboardingWizard } from '@/components/vendor/SellerOnboardingWizard';
import { SellerBottomDock, type SellerWorkspaceTab } from '@/components/vendor/SellerBottomDock';
import { StoreScheduleEditor } from '@/components/vendor/StoreScheduleEditor';
import { SellerBannersManager } from '@/components/vendor/SellerBannersManager';
import { StoreThemeEditor } from '@/components/vendor/StoreThemeEditor';
import { HyloButtonLoader } from '@/components/common/HyloLoaders';
import { GlowBadge, GlowCard } from '@/components/common/GlowSystem';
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
    'hub' | 'profile' | 'availability' | 'banners' | 'theme' | 'account'
  >('hub');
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

  const loadVendorData = async (): Promise<boolean> => {
    try {
      const response = await apiFetch('/api/v1/vendor/dashboard');
      setErrorMsg(null);
      const result = (await response.json()) as {
        store?: StoreProfile | null;
        cities?: CityConfig[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || 'Could not load your store details.');
      setCities(result.cities || []);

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
      router.replace(`/${locale}/account?denied=store_owner`);
      return;
    }
    void Promise.resolve().then(loadVendorData);
    // Load once per authenticated identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, locale, router, user?.uid]);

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
    <div className="hd-seller-smart-bg min-h-screen w-full text-slate-900">
      {/* Clean Mobile-First Header with Persistent Bilingual Switch */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <HyloDirectLogo className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
            <div className="min-w-0">
              <h1
                title={store ? store.name?.en : 'Register Your Store on HyloDirect'}
                className="line-clamp-1 text-sm font-extrabold text-slate-950 sm:text-base"
              >
                {store
                  ? (isKn ? store.name?.kn : store.name?.en) || store.name?.en
                  : isKn
                    ? 'HyloDirect ನಲ್ಲಿ ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ'
                    : 'Register Your Store on HyloDirect'}
              </h1>
              <p className="truncate text-[11px] font-medium text-slate-600">
                {isKn ? 'ಮಾರಾಟಗಾರರ ಪೋರ್ಟಲ್' : 'Store Partner Portal'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher compact />
            {store && (
              <GlowBadge
                tone={availability.isOpen ? 'emerald' : 'amber'}
                prominent={availability.isOpen}
                className="hidden sm:inline-flex"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    availability.isOpen ? 'bg-[#10B981]' : 'bg-rose-500'
                  }`}
                />
                <span>{availability.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed')}</span>
              </GlowBadge>
            )}
            <NotificationsBellDrawer refreshSignal={refreshSignal} />
            <RoleExperienceSwitcher
              currentExperience="storeOwner"
              locale={locale}
              className="hidden md:flex"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 overflow-x-clip px-3.5 py-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6 lg:pb-12">
        {toast && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-bold text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{toast}</span>
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800"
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

            {/* Compact Single-Line Status Pill on Inventory / Orders / Plans */}
            {activeTab !== 'overview' && !(activeTab === 'settings' && storeSubView === 'availability') && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-2xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      availability.isOpen ? 'bg-[#10B981]' : 'bg-rose-500'
                    }`}
                  />
                  <span className="truncate font-extrabold text-slate-900">
                    {availability.isOpen
                      ? isKn
                        ? 'ಅಂಗಡಿ ತೆರೆದಿದೆ'
                        : 'Open for Orders'
                      : isKn
                        ? 'ಅಂಗಡಿ ಮುಚ್ಚಿದೆ'
                        : 'Store Closed'}
                  </span>
                  <span className="hidden truncate text-slate-500 sm:inline">
                    · {availability.overrideActive ? 'Manual Override' : availability.source === 'schedule' ? 'Scheduled (IST)' : 'Manual Mode'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('settings');
                    setStoreSubView('availability');
                  }}
                  className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-[#1E3A8A] hover:bg-blue-50"
                >
                  {isKn ? 'ಬದಲಿಸಿ' : 'Change'}
                </button>
              </div>
            )}

            {/* Full Store Availability & Schedule Card (shown on Home/Overview & Store > Availability) */}
            {(activeTab === 'overview' || (activeTab === 'settings' && storeSubView === 'availability')) && (
            activeTab === 'overview' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-2xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${availability.isOpen ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                <span className="text-sm font-extrabold text-slate-950">
                  {availability.isOpen
                    ? (isKn ? 'ಆರ್ಡರ್‌ಗಳಿಗೆ ತೆರೆದಿದೆ' : 'Open for Orders')
                    : (isKn ? 'ಅಂಗಡಿ ಮುಚ್ಚಿದೆ' : 'Closed')}
                </span>
                <span className="hidden rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 sm:inline-flex">
                  {availability.overrideActive
                    ? (isKn ? 'ಕೈಯಾರೆ' : 'Manual override')
                    : (isKn ? 'ವೇಳಾಪಟ್ಟಿ ಮೋಡ್' : 'Schedule mode')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('settings');
                    setStoreSubView('availability');
                  }}
                  className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700"
                >
                  {isKn ? 'ಸಮಯ' : 'Hours'}
                </button>
                <button
                  type="button"
                  onClick={() => setAvailabilityConfirmOpen(true)}
                  disabled={togglingOpen}
                  className={`inline-flex min-h-11 items-center rounded-xl px-4 text-xs font-extrabold text-white disabled:opacity-50 ${
                    availability.isOpen ? 'bg-rose-700' : 'bg-emerald-700'
                  }`}
                >
                  {availability.isOpen
                    ? (isKn ? 'ಅಂಗಡಿ ಮುಚ್ಚಿ' : 'Close Store')
                    : (isKn ? 'ಅಂಗಡಿ ತೆರೆಯಿರಿ' : 'Open Store')}
                </button>
              </div>
            </div>
            ) : (
            <GlowCard
              variant={!store.isApproved || store.isPausedForDues ? 'prominent' : 'subtle'}
              tone={!store.isApproved || store.isPausedForDues ? 'amber' : availability.isOpen ? 'emerald' : 'brand'}
              className="space-y-3.5 p-4 sm:p-5"
            >
              {store.kycSummary && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800">
                      {store.kycSummary.registrationType === 'gst_registered'
                        ? isKn
                          ? 'GST ನೋಂದಾಯಿತ:'
                          : 'GST Registered:'
                        : isKn
                          ? 'PAN ಆಧಾರಿತ (Non-GST):'
                          : 'PAN-Based (Non-GST):'}
                    </span>
                    <span className="font-mono font-bold text-[#1E3A8A]">
                      {store.kycSummary.gstinMasked || store.kycSummary.panMasked}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        store.kycSummary.taxVerificationStatus === 'VERIFIED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {store.kycSummary.taxVerificationStatus === 'VERIFIED'
                        ? isKn
                          ? 'ಪರಿಶೀಲಿತ'
                          : 'Verified'
                        : isKn
                          ? 'ಪರಿಶೀಲನೆ ಬಾಕಿ'
                          : 'Verification Pending'}
                    </span>
                  </div>
                  <Link
                    href={`/${locale}/vendor/onboarding`}
                    className="font-bold text-[#1E3A8A] hover:underline"
                  >
                    {isKn ? 'KYC ನೋಡಿ' : 'View / Update KYC'}
                  </Link>
                </div>
              )}

              {!store.isApproved && (
                <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 p-3 text-xs text-[#1E3A8A]">
                  <strong>{isKn ? 'ಪರಿಶೀಲನೆ ಬಾಕಿಯಿದೆ:' : 'Verification pending:'}</strong>{' '}
                  {isKn
                    ? 'ನಿಮ್ಮ ಅಂಗಡಿ ವಿವರಗಳನ್ನು ಕಳುಹಿಸಲಾಗಿದೆ. ಆಡಳಿತ ಅನುಮೋದಿಸಿದ ನಂತರ ಗ್ರಾಹಕರು ಆರ್ಡರ್ ಮಾಡಬಹುದು.'
                    : 'Your shop details are submitted. Customers can order once HyloDirect Admin approves your store and UPI details.'}
                </div>
              )}
              {store.isPausedForDues && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                  <strong>Storefront paused:</strong> Pending platform dues must be settled with HyloDirect Admin before customers can place new orders.
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-950">
                      {isKn ? 'ಅಂಗಡಿ ಸ್ಥಿತಿ' : 'Store Availability'}
                    </span>
                    <GlowBadge
                      tone={availability.isOpen ? 'emerald' : 'amber'}
                      prominent={availability.isOpen}
                      className={availability.isOpen ? '' : 'bg-rose-100 text-rose-800 border-rose-300'}
                    >
                      {availability.isOpen
                        ? isKn
                          ? 'ಆರ್ಡರ್‌ಗಳಿಗೆ ತೆರೆದಿದೆ'
                          : 'OPEN FOR ORDERS'
                        : isKn
                          ? 'ಮುಚ್ಚಲಾಗಿದೆ'
                          : 'CLOSED'}
                    </GlowBadge>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {availability.overrideActive
                        ? isKn
                          ? 'ಕೈಯಾರೆ ಬದಲಾವಣೆ'
                          : 'Manual Override'
                        : availability.source === 'schedule'
                          ? isKn
                            ? 'ಸ್ವಯಂ ವೇಳಾಪಟ್ಟಿ'
                            : 'Scheduled (IST)'
                          : isKn
                            ? 'ಸಾಮಾನ್ಯ ಮೋಡ್'
                            : 'Manual Mode'}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-700">
                    {availability.nextEventLabel}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {availability.overrideActive && store.schedule?.enabled && (
                    <button
                      type="button"
                      disabled={togglingOpen}
                      onClick={() => void handleResumeSchedule()}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isKn ? 'ವೇಳಾಪಟ್ಟಿ ಅನುಸರಿಸಿ' : 'Resume Schedule'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={togglingOpen}
                    aria-busy={togglingOpen}
                    onClick={() => setAvailabilityConfirmOpen(true)}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition disabled:opacity-50 ${
                      availability.isOpen
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-[#10B981] hover:bg-emerald-600'
                    }`}
                  >
                    {togglingOpen ? (
                      <HyloButtonLoader label={isKn ? 'ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...' : 'Updating...'} />
                    ) : (
                      <>
                        <Power className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {availability.isOpen
                            ? isKn
                              ? 'ಈಗ ಅಂಗಡಿ ಮುಚ್ಚಿ'
                              : 'Close store'
                            : isKn
                              ? 'ಈಗ ಅಂಗಡಿ ತೆರೆಯಿರಿ'
                              : 'Open store'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {store.schedule?.enabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={autoResumeNextOpen}
                      onChange={(e) => setAutoResumeNextOpen(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#1E3A8A]"
                    />
                    <span>
                      {isKn
                        ? 'ಮುಂದಿನ ನಿಗದಿತ ಸಮಯದಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತೆರೆಯಿರಿ'
                        : 'Auto-resume at next scheduled open time'}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="inline-flex items-center gap-1 font-bold text-[#1E3A8A] hover:underline"
                  >
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isKn ? 'ಸಮಯ ಬದಲಿಸಿ' : 'Edit hours'}</span>
                  </button>
                </div>
              )}

              {!availability.isOpen && (
                <input
                  value={closedNote}
                  onChange={(e) => setClosedNote(e.target.value)}
                  placeholder="Optional note shown to shoppers (e.g. Opens at 4:30 PM)"
                  className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              )}
            </GlowCard>
            )
            )}
          </>
        )}

        {store && activeTab === 'overview' && (
          <VendorOperationalOverview
            store={store}
            refreshSignal={refreshSignal}
            onPendingActionsCount={setPendingOrdersCount}
          onNavigateTab={(tab, subTab) => {
              if (subTab) setInventorySubTab(subTab);
              setActiveTab(tab);
            }}
            onOpenStoreSubView={(subView) => {
              setActiveTab('settings');
              setStoreSubView(subView);
            }}
          />
        )}

        {store && activeTab === 'orders' && (
          <VendorOrdersQueue
            store={store}
            onPendingActionsCount={setPendingOrdersCount}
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
          <>
            <PromotionalOffersCarousel
              audience="store_owner"
              placement="store_owner_dashboard_banner"
              locale={locale}
            />
            <VendorPlanAndReferralCard
              store={store}
              onRefresh={async () => {
                await loadVendorData();
              }}
            />
          </>
        )}

        {(!store || activeTab === 'settings') && (
          <div className="space-y-4">
            {store && storeSubView !== 'hub' && (
              <button
                type="button"
                onClick={() => setStoreSubView('hub')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-extrabold text-[#1E3A8A] shadow-2xs hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{isKn ? 'ಅಂಗಡಿ ಮೆನುಗೆ ಹಿಂತಿರುಗಿ' : 'Back to Store'}</span>
              </button>
            )}

            {store && storeSubView === 'hub' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-950">
                      {isKn ? 'ಅಂಗಡಿ ನಿರ್ವಹಣೆ' : 'Manage Your Store'}
                    </h2>
                    <p className="text-xs text-slate-600">
                      {isKn ? 'ಪ್ರಮುಖ ಅಂಗಡಿ ಸೇವೆಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ' : 'Quick access to store profile, timings, promos & settings'}
                    </p>
                  </div>
                  {store.isApproved && (
                    <Link
                      href={`/${locale}/store/${store.id}`}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#1E3A8A]/20 bg-blue-50/70 px-3 text-xs font-bold text-[#1E3A8A]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{isKn ? 'ಅಂಗಡಿ ನೋಡಿ' : 'Preview'}</span>
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    {
                      id: 'availability',
                      title: isKn ? 'ಲಭ್ಯತೆ & ಸಮಯ' : 'Availability & Hours',
                      subtitle: availability.isOpen ? 'Open for Orders' : 'Closed',
                      badgeCls: availability.isOpen
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800',
                      icon: Power,
                      iconCls: 'bg-emerald-50 text-emerald-700',
                      onClick: () => setStoreSubView('availability'),
                    },
                    {
                      id: 'profile',
                      title: isKn ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್' : 'Store Profile',
                      subtitle: store.place?.addressLine ? 'Address, UPI & bank' : 'Setup required',
                      icon: Store,
                      iconCls: 'bg-blue-50 text-[#1E3A8A]',
                      onClick: () => setStoreSubView('profile'),
                    },
                    {
                      id: 'inventory',
                      title: isKn ? 'ದಾಸ್ತಾನು & ಕಾಂಬೊ' : 'Catalogue & SKUs',
                      subtitle: isKn ? 'ದಾಸ್ತಾನು ತೆರೆಯಿರಿ' : 'Shelf, Master & Combos',
                      icon: Boxes,
                      iconCls: 'bg-amber-50 text-amber-800',
                      onClick: () => setActiveTab('inventory'),
                    },
                    {
                      id: 'banners',
                      title: isKn ? 'ಆಫರ್ ಬ್ಯಾನರ್‌ಗಳು' : 'Offers & Promos',
                      subtitle: isKn ? 'ಪ್ರಚಾರ ಬ್ಯಾನರ್‌ಗಳು' : 'Store banners & codes',
                      icon: Megaphone,
                      iconCls: 'bg-amber-50 text-[#D97706]',
                      onClick: () => setStoreSubView('banners'),
                    },
                    {
                      id: 'theme',
                      title: isKn ? 'ಅಂಗಡಿ ವಿನ್ಯಾಸ' : 'Storefront Theme',
                      subtitle: store.theme?.status || 'Default Hylo',
                      icon: Palette,
                      iconCls: 'bg-indigo-50 text-[#1E3A8A]',
                      onClick: () => setStoreSubView('theme'),
                    },
                    {
                      id: 'plans',
                      title: isKn ? 'ಯೋಜನೆ & ಬಿಲ್ಲಿಂಗ್' : 'Plans & Billing',
                      subtitle: isKn ? 'ರೇಫರಲ್ & ಯೋಜನೆ' : 'Growth & referrals',
                      icon: BadgePercent,
                      iconCls: 'bg-emerald-50 text-emerald-700',
                      onClick: () => setActiveTab('plan'),
                    },
                    {
                      id: 'analytics',
                      title: isKn ? 'ಅಂಗಡಿ ವಿಶ್ಲೇಷಣೆ' : 'Store Analytics',
                      subtitle: isKn ? 'ಮಾರಾಟ & ಆರ್ಡರ್' : 'KPIs & sales summary',
                      icon: BarChart3,
                      iconCls: 'bg-sky-50 text-sky-700',
                      onClick: () => setActiveTab('overview'),
                    },
                    {
                      id: 'account',
                      title: isKn ? 'ಸೆಟ್ಟಿಂಗ್ & ಭಾಷೆ' : 'Settings & Language',
                      subtitle: isKn ? 'ಎಚ್ಚರಿಕೆ, ಭಾಷೆ, ನಿರ್ಗಮಿಸಿ' : 'Alerts, EN/ಕನ್ನಡ, Exit',
                      icon: Settings,
                      iconCls: 'bg-slate-100 text-slate-700',
                      onClick: () => setStoreSubView('account'),
                    },
                  ].map((tile) => {
                    const TileIcon = tile.icon;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={tile.onClick}
                        className="group flex min-h-[108px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-2xs transition hover:border-[#1E3A8A]/40 hover:shadow-sm active:scale-[0.98]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tile.iconCls}`}
                          >
                            <TileIcon className="h-4.5 w-4.5" aria-hidden="true" />
                          </span>
                          <ChevronRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A]" />
                        </div>
                        <div className="mt-2.5 min-w-0">
                          <p className="truncate text-xs font-extrabold text-slate-950 sm:text-sm">
                            {tile.title}
                          </p>
                          {tile.badgeCls ? (
                            <span
                              className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold ${tile.badgeCls}`}
                            >
                              {tile.subtitle}
                            </span>
                          ) : (
                            <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600">
                              {tile.subtitle}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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
              <VendorStoreSettingsPanel
                key={`${store.id}_${store.updatedAt || ''}`}
                store={store}
                cities={cities}
                onSaved={async () => {
                  setRefreshSignal((s) => s + 1);
                  await loadVendorData();
                }}
              />
            )}

            {store && storeSubView === 'banners' && <SellerBannersManager storeId={store.id} />}

            {store && storeSubView === 'theme' && (
              <StoreThemeEditor
                storeId={store.id}
                storeNameEn={store.name?.en || 'My Store'}
                initialTheme={store.theme}
                onThemeUpdated={() => {
                  setRefreshSignal((s) => s + 1);
                  void loadVendorData();
                }}
              />
            )}

            {store && storeSubView === 'account' && (
              <div className="space-y-4">
                <GlowCard variant="subtle" className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
                      {isKn ? 'ಖಾತೆ & ಭಾಷೆ' : 'Store Account & Language'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <LanguageSwitcher />
                      <RoleExperienceSwitcher currentExperience="storeOwner" locale={locale} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {store?.isApproved && (
                      <Link
                        href={`/${locale}/store/${store.id}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 bg-blue-50/70 px-3 text-xs font-bold text-[#1E3A8A] hover:bg-blue-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>{isKn ? 'ಗ್ರಾಹಕರ ಅಂಗಡಿ ನೋಡಿ' : 'View Storefront'}</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setLogoutModalOpen(true)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{isKn ? 'ಹೊರಬನ್ನಿ' : 'Exit / Sign Out'}</span>
                    </button>
                  </div>
                </GlowCard>
                <SmartBackgroundSelector portal="seller" locale={locale} />
                <NotificationPreferencesPanel portal="store_owner" />
              </div>
            )}
          </div>
        )}

        <HyloTrustFooter locale={locale} variant="vendor" compact className="mt-8" />
      </main>

      {/* Mobile Fixed 5-Option Bottom Dock Mounted at Root Shell Outside Scrollable Main */}
      {store && (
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
        severity={availability.isOpen ? 'danger' : 'warning'}
        title={
          availability.isOpen
            ? (isKn ? 'ಅಂಗಡಿಯನ್ನು ಮುಚ್ಚುವಿರಾ?' : 'Close your store?')
            : (isKn ? 'ಅಂಗಡಿಯನ್ನು ತೆರೆಯುವಿರಾ?' : 'Open your store?')
        }
        description={
          availability.isOpen
            ? (isKn
                ? 'ಮುಚ್ಚಿದಾಗ ಗ್ರಾಹಕರು ಹೊಸ ಆರ್ಡರ್‌ಗಳನ್ನು ಮಾಡಲು ಸಾಧ್ಯವಾಗುವುದಿಲ್ಲ.'
                : 'Customers will not be able to place new orders while your store is closed.')
            : (isKn
                ? 'ತೆರೆದ ನಂತರ ಗ್ರಾಹಕರು ಹೊಸ ಆರ್ಡರ್‌ಗಳನ್ನು ಮಾಡಬಹುದು.'
                : 'Customers will be able to place new orders when your store is open.')
        }
        confirmLabel={availability.isOpen ? (isKn ? 'ಮುಚ್ಚಿ' : 'Close Store') : (isKn ? 'ತೆರೆಯಿರಿ' : 'Open Store')}
        cancelLabel={isKn ? 'ಹಿಂತಿರುಗಿ' : 'Go Back'}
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
