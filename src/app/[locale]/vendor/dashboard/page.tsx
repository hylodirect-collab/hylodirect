'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  Power,
  Clock,
  Truck,
  ShoppingBag,
  LogOut,
  CheckCircle2,
  ClipboardList,
  Boxes,
  BadgePercent,
  Settings2,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { buildStorePlaceMetadata } from '@/services/placesService';
import { CityConfig } from '@/types/admin';
import { StoreProfile } from '@/types/catalog';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { VendorInventoryManager } from '@/components/vendor/VendorInventoryManager';
import { VendorOrdersQueue } from '@/components/vendor/VendorOrdersQueue';
import { VendorPlanAndReferralCard } from '@/components/vendor/VendorPlanAndReferralCard';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { RoleExperienceSwitcher } from '@/components/common/RoleExperienceSwitcher';
import { HyloButtonLoader } from '@/components/common/HyloLoaders';
import { HyloAdminSkeleton } from '@/components/common/HyloSkeletons';
import { normalizeUserRoles } from '@/lib/auth/rbac';

export default function VendorDashboardPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const { user, ready: authReady, logout } = useAuthSession();

  const [store, setStore] = useState<StoreProfile | null>(null);
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'inventory' | 'plan' | 'settings'>('orders');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [cityId, setCityId] = useState('shiggaon');
  const [pincodesRaw, setPincodesRaw] = useState('581205');
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [openingHours, setOpeningHours] = useState('07:30 AM - 09:30 PM');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');

  const [hasOwnDelivery, setHasOwnDelivery] = useState(true);
  const [deliveryFee, setDeliveryFee] = useState('20');
  const [freeDeliveryMinCart, setFreeDeliveryMinCart] = useState('299');
  const [minOrderValue, setMinOrderValue] = useState('99');
  const [pickupPrepMinutes, setPickupPrepMinutes] = useState('15');
  const [closedNote, setClosedNote] = useState('');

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
        const data = result.store;
        setStore(data);
        setNameEn(data.name?.en || '');
        setNameKn(data.name?.kn || '');
        setPhone(data.phone || '');
        setUpiId(data.upiId || '');
        setCityId(data.cityId || 'shiggaon');
        setPincodesRaw(data.pincodes?.join(', ') || '581205');
        setAddressLine(data.place?.addressLine || '');
        setLandmark(data.place?.landmark || '');
        setOpeningHours(data.place?.openingHours || '07:30 AM - 09:30 PM');
        setGoogleMapsUrl(data.place?.googleMapsUrl || '');
        setHasOwnDelivery(Boolean(data.hasOwnDelivery));
        setDeliveryFee(String(data.deliveryFee ?? 20));
        setFreeDeliveryMinCart(String(data.freeDeliveryMinCart ?? 299));
        setMinOrderValue(String(data.minOrderValue ?? 99));
        setPickupPrepMinutes(String(data.pickupPrepMinutes ?? 15));
        setClosedNote(data.closedNote || '');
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
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cityId: targetCityId }),
    });
    if (!response.ok) {
      const result = (await response.json()) as { error?: string };
      throw new Error(result.error || 'Could not refresh the public store listing.');
    }
  };

  const handleToggleStoreOpen = async () => {
    if (!user || !store) return;
    setTogglingOpen(true);
    setToast(null);
    setErrorMsg(null);
    try {
      const nextOpen = !store.isOpen;
      const response = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isOpen: nextOpen,
          closedNote: nextOpen ? '' : closedNote.trim() || 'Temporarily closed by store owner',
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not update store availability.');
      setStore({ ...store, isOpen: nextOpen });
      await triggerRevalidate(store.cityId);
      setToast(
        nextOpen
          ? 'Your store is now OPEN for orders!'
          : 'Your store is now CLOSED. New orders are paused.'
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update store availability.');
    } finally {
      setTogglingOpen(false);
    }
  };

  const handleSaveStoreProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setToast(null);
    setErrorMsg(null);

    try {
      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);

      const place = buildStorePlaceMetadata({
        addressLine,
        landmark,
        openingHours,
        googleMapsUrl,
      });

      const now = new Date().toISOString();
      const payload: Partial<StoreProfile> = {
        ownerUid: user.uid,
        ownerEmail: user.email || '',
        name: { en: nameEn.trim(), kn: nameKn.trim() || nameEn.trim() },
        phone: phone.trim(),
        upiId: upiId.trim(),
        cityId,
        pincodes,
        hasOwnDelivery,
        deliveryFee: hasOwnDelivery ? Number(deliveryFee) || 0 : 0,
        freeDeliveryMinCart: hasOwnDelivery ? Number(freeDeliveryMinCart) || 0 : 0,
        minOrderValue: Number(minOrderValue) || 0,
        selfPickupEnabled: true,
        pickupPrepMinutes: Number(pickupPrepMinutes) || 15,
        systemDeliveryEnabled: !hasOwnDelivery,
        closedNote: closedNote.trim(),
        place,
        updatedAt: now,
      };

      if (!store) {
        payload.isOpen = true;
        payload.isApproved = false;
        payload.isPausedForDues = false;
        payload.duesBalance = 0;
        payload.searchBoostWeight = 1;
        payload.createdAt = now;
      }

      const response = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not save store settings.');
      await triggerRevalidate(cityId);
      const refreshed = await loadVendorData();
      if (!refreshed) return;
      setToast('Store details & fulfillment settings saved!');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not save store settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <HyloAdminSkeleton />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <HyloDirectLogo className="h-10 w-10" />
            <div>
              <h1 className="text-base font-bold text-[#1E3A8A]">
                {store ? store.name?.en : 'Register Your Store on HyloDirect'}
              </h1>
              <p className="text-xs text-slate-500">
                {isKn ? 'ಅಂಗಡಿ ಪೋರ್ಟಲ್ · ಆರ್ಡರ್, ಉತ್ಪನ್ನ ಮತ್ತು ಡೆಲಿವರಿ ನಿರ್ವಹಣೆ' : 'Store Partner Portal · Manage orders, products & delivery'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <RoleExperienceSwitcher
              currentExperience="storeOwner"
              locale={locale}
              className="hidden md:flex"
            />
            {store?.isApproved && (
              <Link href={`/${locale}/store/${store.id}`} className="hidden min-h-9 items-center rounded-full bg-[#1E3A8A]/5 px-3 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A]/10 sm:inline-flex">
                {isKn ? 'ಅಂಗಡಿ ನೋಡಿ' : 'View storefront'}
              </Link>
            )}
            <LanguageSwitcher />
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm(isKn ? 'ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out?')) return;
                try {
                  await logout();
                  window.sessionStorage.setItem('hylodirect_logout_notice', '1');
                  router.replace(`/${locale}`);
                } catch (logoutError) {
                  setErrorMsg(
                    logoutError instanceof Error ? logoutError.message : 'Could not end your session.'
                  );
                }
              }}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit
            </button>
          </div>
        </div>
      </header>

      <div className="border-b border-slate-200 bg-white/80 px-4 py-2 md:hidden">
        <RoleExperienceSwitcher currentExperience="storeOwner" locale={locale} />
      </div>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-7">
        <PromotionalOffersCarousel audience="store_owner" placement="store_owner_dashboard_banner" className="mb-4" />
        {toast && (
          <div className="flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
            <CheckCircle2 className="h-4 w-4" />
            {toast}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
            {errorMsg}
          </div>
        )}

        {!store && (
          <div className="hd-surface flex flex-wrap items-center justify-between gap-3 border-[#1E3A8A]/20 bg-blue-50/50 p-4">
            <div>
              <p className="text-sm font-extrabold text-[#1E3A8A]">
                {isKn ? 'ನಿಮ್ಮ ಅಂಗಡಿ ನೋಂದಣಿ ಇನ್ನೂ ಪೂರ್ಣಗೊಂಡಿಲ್ಲ' : 'Finish your guided seller onboarding'}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                {isKn
                  ? 'GSTIN ಅಥವಾ PAN ಪರಿಶೀಲನೆ ಮತ್ತು ಸ್ವಯಂ-ಭರ್ತಿ ವಿವರಗಳೊಂದಿಗೆ 2 ನಿಮಿಷಗಳಲ್ಲಿ ಪೂರ್ಣಗೊಳಿಸಿ.'
                  : 'Complete mobile, GSTIN/PAN verification, and auto-filled store setup in just a few steps.'}
              </p>
            </div>
            <Link
              href={`/${locale}/vendor/onboarding`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
            >
              {isKn ? 'ಮಾರ್ಗದರ್ಶಿತ ನೋಂದಣಿ ತೆರೆಯಿರಿ →' : 'Open Guided Onboarding →'}
            </Link>
          </div>
        )}

        {store && (
          <>
            <div className="hd-surface space-y-4 p-5 sm:p-6">
              {store.kycSummary && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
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
                        : store.kycSummary.eligibilityOutcome === 'NEEDS_REVIEW'
                          ? isKn
                            ? 'ಅರ್ಹತೆ ವಿಮರ್ಶೆಗೆ ಬಾಕಿ'
                            : 'Eligibility Review Pending'
                          : isKn
                            ? 'ಪರಿಶೀಲನೆ ಬಾಕಿ'
                            : 'Verification Pending'}
                    </span>
                  </div>
                  <Link
                    href={`/${locale}/vendor/onboarding`}
                    className="font-bold text-[#1E3A8A] hover:underline"
                  >
                    {isKn ? 'KYC ನೋಡಿ / ನವೀಕರಿಸಿ' : 'View / Update KYC'}
                  </Link>
                </div>
              )}

              {!store.isApproved && (
                <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 p-3.5 text-xs text-[#1E3A8A]">
                  <strong>{isKn ? 'ಪರಿಶೀಲನೆ ಬಾಕಿಯಿದೆ:' : 'Verification pending:'}</strong>{' '}
                  {isKn
                    ? 'ನಿಮ್ಮ ಅಂಗಡಿ ವಿವರಗಳನ್ನು ಕಳುಹಿಸಲಾಗಿದೆ. ಆಡಳಿತ ಅನುಮೋದಿಸಿದ ನಂತರ ಗ್ರಾಹಕರು ಆರ್ಡರ್ ಮಾಡಬಹುದು.'
                    : 'Your shop details are submitted. Customers can order once HyloDirect Admin approves your store and UPI details.'}
                </div>
              )}
              {store.isPausedForDues && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
                  <strong>Storefront paused:</strong> Pending platform dues must be settled with HyloDirect Admin before customers can place new orders.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{isKn ? 'ಅಂಗಡಿ ಸ್ಥಿತಿ' : 'Store availability'}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        store.isOpen
                          ? 'bg-[#10B981]/15 text-[#10B981]'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {store.isOpen
                        ? isKn ? 'ಆರ್ಡರ್‌ಗಳಿಗೆ ತೆರೆದಿದೆ' : 'OPEN FOR ORDERS'
                        : isKn ? 'ಮುಚ್ಚಲಾಗಿದೆ' : 'CLOSED'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {isKn
                      ? 'ಮರುಪೂರೈಕೆ ಅಥವಾ ಬೇಗ ಮುಚ್ಚುವಾಗ ಹೊಸ ಆರ್ಡರ್‌ಗಳನ್ನು ವಿರಾಮಗೊಳಿಸಿ.'
                      : 'Pause incoming orders any time while you restock or close early.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={togglingOpen}
                  aria-busy={togglingOpen}
                  onClick={handleToggleStoreOpen}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-xs transition disabled:opacity-50 ${
                    store.isOpen
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#10B981] hover:bg-[#10B981]/90'
                  }`}
                >
                  {togglingOpen ? (
                    <HyloButtonLoader label={isKn ? 'ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...' : 'Updating...'} />
                  ) : (
                    <>
                      <Power className="h-4 w-4" />
                      {store.isOpen
                        ? isKn ? 'ಈಗ ಅಂಗಡಿ ಮುಚ್ಚಿ' : 'Close store'
                        : isKn ? 'ಈಗ ಅಂಗಡಿ ತೆರೆಯಿರಿ' : 'Open store'}
                    </>
                  )}
                </button>
              </div>

              {!store.isOpen && (
                <input
                  value={closedNote}
                  onChange={(e) => setClosedNote(e.target.value)}
                  placeholder="Optional note shown to shoppers (e.g. Opens at 4:30 PM)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:grid-cols-4">
              <button
                type="button"
                aria-pressed={activeTab === 'orders'}
                onClick={() => setActiveTab('orders')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'orders'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center justify-center gap-2"><ClipboardList className="h-4 w-4" />{isKn ? 'ಆರ್ಡರ್ ಮತ್ತು ಬಾಕಿ' : 'Orders & dues'}</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'inventory'}
                onClick={() => setActiveTab('inventory')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'inventory'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center justify-center gap-2"><Boxes className="h-4 w-4" />{isKn ? 'ದಾಸ್ತಾನು' : 'Inventory'}</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'plan'}
                onClick={() => setActiveTab('plan')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'plan'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center justify-center gap-2"><BadgePercent className="h-4 w-4" />{isKn ? 'ಯೋಜನೆ ಮತ್ತು ರೆಫರಲ್' : 'Plans & referrals'}</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'settings'}
                onClick={() => setActiveTab('settings')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'settings'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center justify-center gap-2"><Settings2 className="h-4 w-4" />{isKn ? 'ಅಂಗಡಿ ಸೆಟ್ಟಿಂಗ್‌ಗಳು' : 'Store settings'}</span>
              </button>
            </div>
          </>
        )}

        {store && activeTab === 'orders' && (
          <VendorOrdersQueue
            store={store}
            onStoreRefresh={async () => {
              await loadVendorData();
            }}
          />
        )}

        {store && activeTab === 'inventory' && <VendorInventoryManager store={store} />}

        {store && activeTab === 'plan' && (
          <VendorPlanAndReferralCard
            store={store}
            onRefresh={async () => {
              await loadVendorData();
            }}
          />
        )}

        {(!store || activeTab === 'settings') && (
          <form
            onSubmit={handleSaveStoreProfile}
            className="hd-surface space-y-5 p-5 sm:p-6"
          >
            <h2 className="text-base font-bold text-[#1E3A8A]">
              {store
                ? isKn ? 'ಅಂಗಡಿ ವಿವರಗಳು ಮತ್ತು ಡೆಲಿವರಿ ನಿಯಮಗಳು' : 'Store details & fulfillment rules'
                : isKn ? 'ಹಂತ 1: ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧಪಡಿಸಿ' : 'Step 1: Set up your store profile'}
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Shop Name (English) e.g. Siddharth Kirana Store"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={nameKn}
                onChange={(e) => setNameKn(e.target.value)}
                placeholder="Shop Name (Kannada)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="WhatsApp / Mobile Number (10 digits)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="Shop UPI ID for direct customer payments (e.g. shop@ybl)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={cityId}
                onChange={(e) => setCityId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {cities.length === 0 && <option value="shiggaon">Shiggaon</option>}
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name?.en} ({c.name?.kn})
                  </option>
                ))}
              </select>
              <input
                required
                value={pincodesRaw}
                onChange={(e) => setPincodesRaw(e.target.value)}
                placeholder="Delivery Pincodes (e.g. 581205)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="Shop Street Address (e.g. Main Market Road, Shiggaon)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />
              <input
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Nearby Landmark (optional)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                placeholder="Opening Hours (e.g. 07:30 AM - 09:30 PM)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                placeholder="Google Maps Link (optional - auto-extracts GPS pin)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />
            </div>

            <div className="space-y-3 rounded-xl bg-slate-50 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
                {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ಹೇಗೆ ಪೂರೈಸುತ್ತೀರಿ?' : 'How will you fulfill orders?'}
              </h3>

              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setHasOwnDelivery(true)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    hasOwnDelivery
                      ? 'border-[#1E3A8A] bg-white shadow-xs'
                      : 'border-slate-200 bg-transparent text-slate-600'
                  }`}
                >
                  <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">Store-Owned Delivery + Self-Pickup</p>
                    <p className="text-[11px] text-slate-500">
                      You deliver with your own staff and keep 100% of your delivery fee.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setHasOwnDelivery(false)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    !hasOwnDelivery
                      ? 'border-[#10B981] bg-white shadow-xs'
                      : 'border-slate-200 bg-transparent text-slate-600'
                  }`}
                >
                  <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">Self-Pickup + HyloDirect Runner</p>
                    <p className="text-[11px] text-slate-500">
                      No delivery staff needed - shoppers pick up at counter or HyloDirect assigns a runner.
                    </p>
                  </div>
                </button>
              </div>

              <div className="grid gap-3 pt-2 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Min Order (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minOrderValue}
                    onChange={(e) => setMinOrderValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                {hasOwnDelivery && (
                  <>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Delivery Fee (INR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={deliveryFee}
                        onChange={(e) => setDeliveryFee(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Free Delivery Above (INR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={freeDeliveryMinCart}
                        onChange={(e) => setFreeDeliveryMinCart(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Clock className="h-3 w-3" /> Pickup Prep (mins)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={pickupPrepMinutes}
                    onChange={(e) => setPickupPrepMinutes(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#F59E0B] py-3 text-sm font-bold text-[#1E3A8A] shadow-xs hover:bg-[#F59E0B]/90 disabled:opacity-50"
            >
              {saving
                ? isKn ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...' : 'Saving store settings...'
                : store
                  ? isKn ? 'ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ನವೀಕರಿಸಿ' : 'Update store settings'
                  : isKn ? 'ಅನುಮೋದನೆಗೆ ಕಳುಹಿಸಿ' : 'Submit store for approval'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
