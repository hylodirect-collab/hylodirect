'use client';

import { useState } from 'react';
import { Building2, Clock, Landmark, ShoppingBag, Truck } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useLocale } from 'next-intl';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import type { CityConfig } from '@/types/admin';
import type { StoreProfile } from '@/types/catalog';

interface VendorStoreSettingsPanelProps {
  store: StoreProfile | null;
  cities: CityConfig[];
  onSaved: () => Promise<void>;
}

const STORE_CATEGORIES = [
  'Grocery & Kirana',
  'Fruits & Vegetables',
  'Dairy & Bakery',
  'Pharmacy & Wellness',
  'Personal Care',
  'Electronics & Accessories',
  'Home & Kitchen',
  'General Merchandise',
];

export function VendorStoreSettingsPanel({
  store,
  cities,
  onSaved,
}: VendorStoreSettingsPanelProps) {
  const isKn = useLocale() === 'kn';

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [nameEn, setNameEn] = useState(store?.name?.en || '');
  const [nameKn, setNameKn] = useState(store?.name?.kn || '');
  const [storeCategory, setStoreCategory] = useState(store?.storeCategory || 'Grocery & Kirana');
  const [phone, setPhone] = useState(store?.phone || '');
  const [upiId, setUpiId] = useState(store?.upiId || '');
  const [cityId, setCityId] = useState(store?.cityId || 'shiggaon');
  const [pincodesRaw, setPincodesRaw] = useState((store?.pincodes || ['581205']).join(', '));
  const [addressLine, setAddressLine] = useState(store?.place?.addressLine || '');
  const [landmark, setLandmark] = useState(store?.place?.landmark || '');
  const [openingHours, setOpeningHours] = useState(store?.place?.openingHours || '07:30 AM - 09:30 PM');
  const [googleMapsUrl, setGoogleMapsUrl] = useState(store?.place?.googleMapsUrl || '');
  const [hasOwnDelivery, setHasOwnDelivery] = useState(store ? Boolean(store.hasOwnDelivery) : true);
  const [minOrderValue, setMinOrderValue] = useState(String(store?.minOrderValue ?? 0));
  const [deliveryFee, setDeliveryFee] = useState(String(store?.deliveryFee ?? 25));
  const [freeDeliveryMinCart, setFreeDeliveryMinCart] = useState(String(store?.freeDeliveryMinCart ?? 499));
  const [pickupPrepMinutes, setPickupPrepMinutes] = useState(String(store?.pickupPrepMinutes ?? 15));
  const [logoUrls, setLogoUrls] = useState<string[]>(store?.logoUrl ? [store.logoUrl] : []);
  const [bannerUrls, setBannerUrls] = useState<string[]>(store?.bannerUrl ? [store.bannerUrl] : []);

  const [bankHolderName, setBankHolderName] = useState(store?.bankDetails?.accountHolderName || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(store?.bankDetails?.accountNumberMasked || '');
  const [bankIfsc, setBankIfsc] = useState(store?.bankDetails?.ifsc || '');
  const [bankName, setBankName] = useState(store?.bankDetails?.bankName || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => /^\d{6}$/.test(p));

      if (pincodes.length === 0) {
        throw new Error('Please enter at least one valid 6-digit delivery pincode.');
      }

      const accountDigits = bankAccountNumber.replace(/\D/g, '');

      const payload: Record<string, unknown> = {
        name: { en: nameEn.trim(), kn: (nameKn || nameEn).trim() },
        storeCategory,
        phone: phone.trim(),
        upiId: upiId.trim(),
        cityId,
        pincodes,
        place: {
          addressLine: addressLine.trim(),
          landmark: landmark.trim(),
          openingHours: openingHours.trim(),
          googleMapsUrl: googleMapsUrl.trim(),
        },
        hasOwnDelivery,
        systemDeliveryEnabled: true,
        selfPickupEnabled: true,
        minOrderValue: Number(minOrderValue || 0),
        deliveryFee: hasOwnDelivery ? Number(deliveryFee || 0) : 0,
        freeDeliveryMinCart: hasOwnDelivery ? Number(freeDeliveryMinCart || 0) : 0,
        pickupPrepMinutes: Number(pickupPrepMinutes || 15),
        logoUrl: logoUrls[0] || '',
        bannerUrl: bannerUrls[0] || '',
      };

      if (bankHolderName.trim() && accountDigits.length >= 4 && bankIfsc.trim()) {
        payload.bankDetails = {
          accountHolderName: bankHolderName.trim(),
          accountNumber: accountDigits,
          ifsc: bankIfsc.trim().toUpperCase(),
          bankName: bankName.trim() || undefined,
        };
      }

      if (!store) {
        payload.isOpen = true;
        payload.isActive = true;
        payload.isApproved = false;
      }

      const res = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save store profile.');
      }

      setSuccessMsg(
        store
          ? isKn
            ? 'ಅಂಗಡಿ ವಿವರಗಳು ನವೀಕರಿಸಲ್ಪಟ್ಟಿವೆ.'
            : 'Store profile & payout settings saved.'
          : isKn
            ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧವಾಗಿದೆ! ಈಗ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ.'
            : 'Store profile created! Next, add products to complete your submission.'
      );
      await onSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save store profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="hd-surface space-y-6 p-5 sm:p-6">
      <div>
        <h2 className="text-base font-bold text-[#1E3A8A]">
          {store
            ? isKn
              ? 'ಅಂಗಡಿ ವಿವರಗಳು ಮತ್ತು ಡೆಲಿವರಿ ನಿಯಮಗಳು'
              : 'Store profile, branding & payout settings'
            : isKn
              ? 'ಹಂತ 1: ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧಪಡಿಸಿ'
              : 'Step 1: Set up your store profile'}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {isKn
            ? 'ಗ್ರಾಹಕರಿಗೆ ಕಾಣಿಸುವ ಅಂಗಡಿ ಮಾಹಿತಿ, ಲೋಗೋ ಮತ್ತು ಡೆಲಿವರಿ ನಿಯಮಗಳನ್ನು ಇಲ್ಲಿ ನಿರ್ವಹಿಸಿ.'
            : 'Changes auto-sync to your Storefront and Onboarding completion status.'}
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
          {successMsg}
        </div>
      )}

      {/* Store Branding */}
      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
        <ProductImageUploader
          images={logoUrls}
          onChange={setLogoUrls}
          maxImages={1}
          compactSingle
          label={isKn ? 'ಅಂಗಡಿ ಲೋಗೋ (ಐಚ್ಛಿಕ)' : 'Store Logo (Optional)'}
          helperText="Square logo compressed automatically to WebP."
        />
        <ProductImageUploader
          images={bannerUrls}
          onChange={setBannerUrls}
          maxImages={1}
          compactSingle
          label={isKn ? 'ಅಂಗಡಿ ಬ್ಯಾನರ್ (ಐಚ್ಛಿಕ)' : 'Store Banner (Optional)'}
          helperText="Wide cover image shown on your shop page."
        />
      </div>

      {/* Core Store Details */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Shop Name (English) *
          </label>
          <input
            required
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder="e.g. Siddharth Kirana Store"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Shop Name (Kannada) *
          </label>
          <input
            required
            value={nameKn}
            onChange={(e) => setNameKn(e.target.value)}
            placeholder="ಕನ್ನಡ ಅಂಗಡಿ ಹೆಸರು"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600">
            <Building2 className="h-3.5 w-3.5" /> Store Category *
          </label>
          <select
            value={storeCategory}
            onChange={(e) => setStoreCategory(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {STORE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            WhatsApp / Mobile Number *
          </label>
          <input
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10-digit mobile number"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Shop UPI ID *
          </label>
          <input
            required
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="e.g. shop@ybl"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Operating City *
          </label>
          <select
            value={cityId}
            onChange={(e) => setCityId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {cities.length === 0 && <option value="shiggaon">Shiggaon</option>}
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name?.en} ({c.name?.kn})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Delivery Pincodes *
          </label>
          <input
            required
            value={pincodesRaw}
            onChange={(e) => setPincodesRaw(e.target.value)}
            placeholder="e.g. 581205, 581206"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Opening Hours
          </label>
          <input
            value={openingHours}
            onChange={(e) => setOpeningHours(e.target.value)}
            placeholder="07:30 AM - 09:30 PM"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Shop Street Address *
          </label>
          <input
            required
            value={addressLine}
            onChange={(e) => setAddressLine(e.target.value)}
            placeholder="e.g. Main Market Road, Shiggaon"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Nearby Landmark (Optional)
          </label>
          <input
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="Near Bus Stand"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-slate-600">
            Google Maps Link (Optional)
          </label>
          <input
            value={googleMapsUrl}
            onChange={(e) => setGoogleMapsUrl(e.target.value)}
            placeholder="Auto-extracts GPS coordinates"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Bank & Settlement Details */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-center gap-2">
          <Landmark className="h-4 w-4 text-[#1E3A8A]" />
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
            {isKn ? 'ಬ್ಯಾಂಕ್ ಮತ್ತು ಪಾವತಿ ವಿವರಗಳು (ಐಚ್ಛಿಕ)' : 'Bank & Settlement Details (Optional)'}
          </h3>
        </div>
        <p className="text-[11px] text-slate-500">
          Used for settlement payouts alongside your Shop UPI ID. Account numbers are automatically masked on save.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            value={bankHolderName}
            onChange={(e) => setBankHolderName(e.target.value)}
            placeholder="Account Holder Name"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <input
            value={bankAccountNumber}
            onChange={(e) => setBankAccountNumber(e.target.value)}
            placeholder="Bank Account Number"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <input
            value={bankIfsc}
            onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
            placeholder="IFSC Code (e.g. SBIN0001234)"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase"
          />
          <input
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            placeholder="Bank Name"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Fulfillment Rules */}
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
                Shoppers pick up at counter or HyloDirect assigns a runner.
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
          ? isKn
            ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...'
            : 'Saving store settings...'
          : store
            ? isKn
              ? 'ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ನವೀಕರಿಸಿ'
              : 'Update store settings'
            : isKn
              ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಉಳಿಸಿ'
              : 'Create store profile'}
      </button>
    </form>
  );
}
