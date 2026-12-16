'use client';

import { useEffect, useState } from 'react';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { Store, Power, Clock, Truck, ShoppingBag, LogOut, CheckCircle2 } from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { buildStorePlaceMetadata } from '@/services/placesService';
import { CityConfig } from '@/types/admin';
import { StoreProfile } from '@/types/catalog';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { VendorInventoryManager } from '@/components/vendor/VendorInventoryManager';
import { VendorOrdersQueue } from '@/components/vendor/VendorOrdersQueue';
import { VendorPlanAndReferralCard } from '@/components/vendor/VendorPlanAndReferralCard';

export default function VendorDashboardPage() {
  const locale = useLocale();
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [store, setStore] = useState<StoreProfile | null>(null);
  const [cities, setCities] = useState<CityConfig[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'inventory' | 'plan' | 'settings'>('orders');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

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

  const loadVendorData = async (currentUser: User) => {
    setLoading(true);
    const [citiesSnap, storeSnap] = await Promise.all([
      getDocs(collection(clientDb, 'cities')),
      getDoc(doc(clientDb, 'stores', currentUser.uid)),
    ]);

    const cityList = citiesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() } as CityConfig))
      .filter((c) => c.isActive);
    setCities(cityList);

    if (storeSnap.exists()) {
      const data = { id: storeSnap.id, ...storeSnap.data() } as StoreProfile;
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
    setLoading(false);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, async (u) => {
      if (!u) {
        router.replace(`/${locale}/login`);
        return;
      }
      const tokenRes = await u.getIdTokenResult(true);
      if (tokenRes.claims.role !== 'vendor' && tokenRes.claims.role !== 'admin') {
        router.replace(`/${locale}`);
        return;
      }
      setUser(u);
      await loadVendorData(u);
    });
    return () => unsub();
  }, [locale, router]);

  const triggerRevalidate = async (targetCityId: string) => {
    const token = await clientAuth.currentUser?.getIdToken();
    if (!token) return;
    await fetch('/api/v1/cache/revalidate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ cityId: targetCityId }),
    });
  };

  const handleToggleStoreOpen = async () => {
    if (!user || !store) return;
    setTogglingOpen(true);
    setToast(null);
    try {
      const nextOpen = !store.isOpen;
      await setDoc(
        doc(clientDb, 'stores', user.uid),
        {
          isOpen: nextOpen,
          closedNote: nextOpen ? '' : closedNote.trim() || 'Temporarily closed by store owner',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      await triggerRevalidate(store.cityId);
      setStore({ ...store, isOpen: nextOpen });
      setToast(
        nextOpen
          ? 'Your store is now OPEN for orders!'
          : 'Your store is now CLOSED. New orders are paused.'
      );
    } finally {
      setTogglingOpen(false);
    }
  };

  const handleSaveStoreProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setToast(null);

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

      await setDoc(doc(clientDb, 'stores', user.uid), payload, { merge: true });
      await triggerRevalidate(cityId);
      await loadVendorData(user);
      setToast('Store details & fulfillment settings saved!');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading Store Partner Portal...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#10B981] text-white">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#1E3A8A]">
                {store ? store.name?.en : 'Register Your Store on HyloDirect'}
              </h1>
              <p className="text-xs text-slate-500">Grow your local sales & profits in Shiggaon</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={async () => {
                await signOut(clientAuth);
                router.replace(`/${locale}/login`);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
        <PromotionalOffersCarousel audience="store_owner" placement="store_owner_dashboard_banner" className="mb-4" />
        {toast && (
          <div className="flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
            <CheckCircle2 className="h-4 w-4" />
            {toast}
          </div>
        )}

        {store && (
          <>
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              {!store.isApproved && (
                <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 p-3.5 text-xs text-[#1E3A8A]">
                  <strong>Verification Pending:</strong> Your shop details are submitted. Once HyloDirect Admin approves your UPI ID & store profile, customers can order immediately.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">Store Master Switch</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        store.isOpen
                          ? 'bg-[#10B981]/15 text-[#10B981]'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {store.isOpen ? 'OPEN FOR ORDERS' : 'CLOSED'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Toggle off anytime to pause incoming orders while you restock or close early.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={togglingOpen}
                  onClick={handleToggleStoreOpen}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-xs transition disabled:opacity-50 ${
                    store.isOpen
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#10B981] hover:bg-[#10B981]/90'
                  }`}
                >
                  <Power className="h-4 w-4" />
                  {store.isOpen ? 'Close Store Now' : 'Open Store Now'}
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

            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'orders'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Orders & Dues
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'inventory'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                My Store Inventory
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('plan')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'plan'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Plan & Referrals
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  activeTab === 'settings'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Store & Delivery Rules
              </button>
            </div>
          </>
        )}

        {store && activeTab === 'orders' && (
          <VendorOrdersQueue store={store} onStoreRefresh={() => loadVendorData(user!)} />
        )}

        {store && activeTab === 'inventory' && <VendorInventoryManager store={store} />}

        {store && activeTab === 'plan' && (
          <VendorPlanAndReferralCard store={store} onRefresh={() => loadVendorData(user!)} />
        )}

        {(!store || activeTab === 'settings') && (
          <form
            onSubmit={handleSaveStoreProfile}
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5"
          >
            <h2 className="text-base font-bold text-[#1E3A8A]">
              {store ? 'Store Details & 3-Way Fulfillment Rules' : 'Step 1: Set Up Your Shop Profile'}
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
                How Will You Fulfill Orders?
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
              {saving ? 'Saving Store Settings...' : store ? 'Update Store Settings' : 'Submit Store for Approval'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
