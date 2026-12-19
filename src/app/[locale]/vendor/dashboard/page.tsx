'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Layers,
  LogOut,
  Megaphone,
  Palette,
  Power,
  RotateCcw,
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
import { VendorOperationalOverview } from '@/components/vendor/VendorOperationalOverview';
import { VendorStoreSettingsPanel } from '@/components/vendor/VendorStoreSettingsPanel';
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
  const [inventorySubTab, setInventorySubTab] = useState<'shelf' | 'master' | 'create_sku' | 'bundles'>('shelf');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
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
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 text-slate-900">
      {/* Clean Mobile-First Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2.5 px-3.5 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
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

          <div className="flex shrink-0 items-center gap-2">
            {store && (
              <GlowBadge
                tone={availability.isOpen ? 'emerald' : 'amber'}
                prominent={availability.isOpen}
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

      <main className="mx-auto max-w-5xl space-y-5 px-3.5 py-4 pb-32 sm:px-6 sm:py-6 lg:pb-12">
        <PromotionalOffersCarousel
          audience="store_owner"
          placement="store_owner_dashboard_banner"
          className="mb-2"
        />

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
          <GlowCard variant="prominent" className="flex flex-wrap items-center justify-between gap-3 bg-blue-50/50 p-4">
            <div>
              <p className="text-sm font-extrabold text-[#1E3A8A]">
                {isKn ? 'ನಿಮ್ಮ ಅಂಗಡಿ ನೋಂದಣಿ ಇನ್ನೂ ಪೂರ್ಣಗೊಂಡಿಲ್ಲ' : 'Finish your guided seller onboarding'}
              </p>
              <p className="mt-0.5 text-xs text-slate-700">
                {isKn
                  ? 'GSTIN ಅಥವಾ PAN ಪರಿಶೀಲನೆ ಮತ್ತು ಸ್ವಯಂ-ಭರ್ತಿ ವಿವರಗಳೊಂದಿಗೆ 2 ನಿಮಿಷಗಳಲ್ಲಿ ಪೂರ್ಣಗೊಳಿಸಿ.'
                  : 'Complete mobile, GSTIN/PAN verification, and auto-filled store setup in just a few steps.'}
              </p>
            </div>
            <Link
              href={`/${locale}/vendor/onboarding`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
            >
              {isKn ? 'ಮಾರ್ಗದರ್ಶಿತ ನೋಂದಣಿ ತೆರೆಯಿರಿ →' : 'Open Guided Onboarding →'}
            </Link>
          </GlowCard>
        )}

        {store && (
          <>
            {/* Unified Navigation (Desktop Top Bar + Persistent Mobile/Tablet 5-Option Bottom Dock) */}
            <SellerBottomDock
              locale={locale}
              activeTab={activeTab}
              onSelectTab={(tab) => setActiveTab(tab)}
            />

            {/* Clean Store Availability & Schedule Card */}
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
                    onClick={() => void handleToggleStoreOpen()}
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
          </>
        )}

        {store && activeTab === 'overview' && (
          <VendorOperationalOverview
            store={store}
            refreshSignal={refreshSignal}
            onNavigateTab={(tab, subTab) => {
              if (subTab) setInventorySubTab(subTab);
              setActiveTab(tab);
            }}
            onRefreshAll={async () => {
              setRefreshSignal((s) => s + 1);
              await loadVendorData();
            }}
          />
        )}

        {store && activeTab === 'orders' && (
          <VendorOrdersQueue
            store={store}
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
          <VendorPlanAndReferralCard
            store={store}
            onRefresh={async () => {
              await loadVendorData();
            }}
          />
        )}

        {(!store || activeTab === 'settings') && (
          <div className="space-y-5">
            {/* Store Tab Quick Controls: Language, Role Switch, View Storefront, Exit */}
            <GlowCard variant="subtle" className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="space-y-1">
                <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
                  {isKn ? 'ಖಾತೆ & ಭಾಷೆ' : 'Store Account & Preferences'}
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
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 bg-blue-50/70 px-3 text-xs font-bold text-[#1E3A8A] hover:bg-blue-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{isKn ? 'ಗ್ರಾಹಕರ ಅಂಗಡಿ ನೋಡಿ' : 'View Storefront'}</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setLogoutModalOpen(true)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಹೊರಬನ್ನಿ' : 'Exit / Sign Out'}</span>
                </button>
              </div>
            </GlowCard>

            {store && (
              <StoreScheduleEditor
                key={`sched_${store.id}_${store.updatedAt || ''}`}
                store={store}
                locale={locale}
                onSaved={async () => {
                  setRefreshSignal((s) => s + 1);
                  await loadVendorData();
                }}
              />
            )}

            <VendorStoreSettingsPanel
              key={store ? `${store.id}_${store.updatedAt || ''}` : 'new'}
              store={store}
              cities={cities}
              onSaved={async () => {
                setRefreshSignal((s) => s + 1);
                await loadVendorData();
                if (!store) setActiveTab('overview');
              }}
            />

            <NotificationPreferencesPanel portal="store_owner" />

            {/* Phase 4 Storefront Growth Tools: Offer Banners, Bundles Shortcut & Storefront Theme */}
            {store && (
              <div className="space-y-5">
                <GlowCard variant="subtle" className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-2.5">
                    <Layers className="h-5 w-5 text-[#10B981]" />
                    <div>
                      <p className="text-sm font-extrabold text-slate-900">
                        {isKn ? 'ಕಾಂಬೊ & ಬಂಡಲ್‌ಗಳು' : 'Product Bundles & Value Kits'}
                      </p>
                      <p className="text-xs text-slate-600">
                        Combine 2+ shelf items into high-converting combos with automatic constituent stock sync.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInventorySubTab('bundles');
                      setActiveTab('inventory');
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Manage Bundles in Inventory
                  </button>
                </GlowCard>

                <SellerBannersManager storeId={store.id} />

                <StoreThemeEditor
                  storeId={store.id}
                  storeNameEn={store.name?.en || 'My Store'}
                  initialTheme={store.theme}
                  onThemeUpdated={() => {
                    setRefreshSignal((s) => s + 1);
                    void loadVendorData();
                  }}
                />
              </div>
            )}
          </div>
        )}

        <HyloTrustFooter locale={locale} variant="vendor" className="mt-8" />
      </main>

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
