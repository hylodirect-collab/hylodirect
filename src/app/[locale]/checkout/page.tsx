'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Truck,
  ShoppingBag,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { StoreProfile } from '@/types/catalog';
import { LocalCartState } from '@/types/inventory';
import { FulfillmentMode } from '@/types/order';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { CouponApplyBox } from '@/components/offers/CouponApplyBox';
import type { CouponValidationResult } from '@/lib/offers/coupon-engine';

const CART_STORAGE_KEY = 'hylodirect_cart_v1';

export default function CheckoutPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<LocalCartState | null>(null);
  const [store, setStore] = useState<StoreProfile | null>(null);
  const [systemDeliveryFee, setSystemDeliveryFee] = useState(25);
  const [autoCancelMinutes, setAutoCancelMinutes] = useState(25);

  const [mode, setMode] = useState<FulfillmentMode>('SELF_PICKUP');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('581205');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, async (u) => {
      setUser(u);
      if (u) {
        try {
          const userSnap = await getDoc(doc(clientDb, 'users', u.uid));
          if (userSnap.exists()) {
            const uData = userSnap.data();
            if (uData.phone) setPhone((prev) => prev || String(uData.phone));
            if (uData.pincode) setPincode(String(uData.pincode));
            if (uData.defaultAddress) {
              setAddress((prev) => prev || String(uData.defaultAddress));
            }
          }
        } catch {
          // Non-blocking profile prefill
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const loadCartAndStore = async () => {
      try {
        const raw = localStorage.getItem(CART_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as LocalCartState;
        setCart(parsed);

        const storeSnap = await getDoc(doc(clientDb, 'stores', parsed.storeId));
        if (storeSnap.exists()) {
          const sData = { id: storeSnap.id, ...storeSnap.data() } as StoreProfile;
          setStore(sData);
          setPincode((prev) => prev || sData.pincodes?.[0] || '581205');
          setMode(sData.hasOwnDelivery ? 'STORE_DELIVERY' : 'SELF_PICKUP');

          const citySnap = await getDoc(doc(clientDb, 'cities', sData.cityId || 'shiggaon'));
          if (citySnap.exists()) {
            const cData = citySnap.data();
            setSystemDeliveryFee(Number(cData.systemDeliveryFee ?? 25));
            setAutoCancelMinutes(
              Math.min(30, Math.max(20, Number(cData.autoCancelMinutes ?? 25)))
            );
          }
        }
      } catch {
        // ignore parse error
      }
    };
    loadCartAndStore();
  }, []);

  if (!cart || cart.items.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
        <p className="text-base font-bold text-[#1E3A8A]">
          {isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿ ಖಾಲಿಯಾಗಿದೆ.' : 'Your HyloDirect cart is empty.'}
        </p>
        <Link
          href={`/${locale}`}
          className="rounded-xl bg-[#F59E0B] px-5 py-2.5 text-sm font-bold text-[#1E3A8A]"
        >
          {isKn ? 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'Browse Stores'}
        </Link>
      </div>
    );
  }

  const activeStoreName =
    (isKn ? cart.storeName.kn : cart.storeName.en) || cart.storeName.en;

  const subtotal = cart.items.reduce((sum, item) => sum + item.sellingPrice * item.qty, 0);

  let computedDeliveryFee = 0;
  if (store && mode === 'STORE_DELIVERY') {
    const freeAbove = Number(store.freeDeliveryMinCart ?? 0);
    computedDeliveryFee =
      freeAbove > 0 && subtotal >= freeAbove ? 0 : Number(store.deliveryFee ?? 0);
  } else if (mode === 'SYSTEM_DELIVERY') {
    computedDeliveryFee = systemDeliveryFee;
  }

  const effectiveDeliveryFee =
    appliedCoupon?.valid && appliedCoupon.waivesDelivery ? 0 : computedDeliveryFee;
  const discountAmount = appliedCoupon?.valid ? Number(appliedCoupon.discountAmount || 0) : 0;
  const grandTotal = Math.max(0, subtotal + effectiveDeliveryFee - discountAmount);

  const freeDeliveryGap =
    store && store.hasOwnDelivery && store.freeDeliveryMinCart > subtotal
      ? store.freeDeliveryMinCart - subtotal
      : 0;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user) {
      router.push(`/${locale}/login?next=${encodeURIComponent(`/${locale}/checkout`)}`);
      return;
    }

    setSubmitting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/v1/orders/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storeId: cart.storeId,
          fulfillmentMode: mode,
          customerPhone: phone,
          deliveryAddress: address,
          pincode,
          couponCode: appliedCoupon?.valid ? appliedCoupon.code : undefined,
          couponOfferId: appliedCoupon?.valid ? appliedCoupon.offerId : undefined,
          discountAmount,
          items: cart.items.map((i) => ({ storeItemId: i.storeItemId, qty: i.qty })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || (isKn ? 'ಆರ್ಡರ್ ವಿಫಲವಾಗಿದೆ.' : 'Could not place order.'));
        return;
      }

      // Save phone, pincode & address to user profile for faster future checkouts
      setDoc(
        doc(clientDb, 'users', user.uid),
        {
          phone: phone.trim(),
          pincode: pincode.trim(),
          ...(address.trim() ? { defaultAddress: address.trim() } : {}),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(() => undefined);

      localStorage.removeItem(CART_STORAGE_KEY);
      router.push(`/${locale}/orders`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Order failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5">
          <Link
            href={`/${locale}/store/${cart.storeId}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E3A8A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            {isKn ? `ಹಿಂದಕ್ಕೆ: ${activeStoreName}` : `Back to ${activeStoreName}`}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
        <div>
          <h1 className="text-xl font-extrabold text-[#1E3A8A]">
            {isKn ? 'ಆರ್ಡರ್ ದೃಢೀಕರಿಸಿ' : 'Confirm Your Order'}
          </h1>
          <p className="text-xs text-slate-600">
            {isKn
              ? 'ಕೆಳಗಿನ 3 ಸುಲಭ ಹಂತಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ ಆರ್ಡರ್ ಕಳುಹಿಸಿ.'
              : 'Complete the 3 simple steps below to send your order to the store.'}
          </p>
        </div>

        {freeDeliveryGap > 0 && (
          <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
            {isKn ? (
              <>
                ಇನ್ನೂ <strong>INR {freeDeliveryGap}</strong> ಸಾಮಾನು ಸೇರಿಸಿದರೆ{' '}
                <strong>ಉಚಿತ ಮನೆ ಡೆಲಿವರಿ</strong> ಸಿಗುತ್ತದೆ!
              </>
            ) : (
              <>
                Add items worth <strong>INR {freeDeliveryGap}</strong> more to unlock{' '}
                <strong>FREE store delivery</strong>!
              </>
            )}
          </div>
        )}

        {/* Items Summary */}
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">
            {isKn ? `ಆಯ್ಕೆ ಮಾಡಿದ ಸಾಮಾನುಗಳು (${activeStoreName})` : `Items from ${activeStoreName}`}
          </h2>
          {cart.items.map((item) => (
            <div key={item.storeItemId} className="flex items-center justify-between text-xs">
              <span className="text-slate-700">
                <strong>{item.qty}x</strong>{' '}
                {(isKn ? item.name.kn : item.name.en) || item.name.en} ({item.unit})
              </span>
              <span className="font-bold text-slate-900">INR {item.sellingPrice * item.qty}</span>
            </div>
          ))}
        </div>

        {/* Promotional Coupon Code Box */}
        <CouponApplyBox
          subtotal={subtotal}
          deliveryFee={computedDeliveryFee}
          userId={user?.uid || null}
          pincode={pincode}
          appliedCoupon={appliedCoupon}
          onApply={(res) => setAppliedCoupon(res)}
          onClear={() => setAppliedCoupon(null)}
        />

        <form onSubmit={handlePlaceOrder} className="space-y-5">
          {/* Step 1: 3-Way Fulfillment Selector */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-[#1E3A8A]">
                {isKn ? 'ಹಂತ 1: ಸಾಮಾನು ಹೇಗೆ ತಲುಪಬೇಕು?' : 'Step 1: Choose Delivery or Pickup'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isKn ? 'ನಿಮಗೆ ಅನುಕೂಲವಾಗುವ ಒಂದು ವಿಧಾನವನ್ನು ಒತ್ತಿ:' : 'Select one option below:'}
              </p>
            </div>

            <div className="grid gap-2.5">
              {store?.hasOwnDelivery && (
                <label
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition ${
                    mode === 'STORE_DELIVERY'
                      ? 'border-[#1E3A8A] bg-[#1E3A8A]/5'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="mode"
                      checked={mode === 'STORE_DELIVERY'}
                      onChange={() => setMode('STORE_DELIVERY')}
                    />
                    <Truck className="h-4 w-4 text-[#1E3A8A]" />
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {isKn ? 'ಅಂಗಡಿಯವರಿಂದ ಮನೆಗೆ ಡೆಲಿವರಿ' : 'Store Home Delivery'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isKn
                          ? 'ಅಂಗಡಿಯ ಸಿಬ್ಬಂದಿಯೇ ನಿಮ್ಮ ಮನೆ ಬಾಗಿಲಿಗೆ ತಂದು ಕೊಡುತ್ತಾರೆ.'
                          : `Delivered directly to your doorstep by ${activeStoreName}.`}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-[#1E3A8A]">
                    {computedDeliveryFee === 0
                      ? isKn
                        ? 'ಉಚಿತ'
                        : 'FREE'
                      : `INR ${computedDeliveryFee}`}
                  </span>
                </label>
              )}

              <label
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition ${
                  mode === 'SELF_PICKUP'
                    ? 'border-[#10B981] bg-[#10B981]/5'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'SELF_PICKUP'}
                    onChange={() => setMode('SELF_PICKUP')}
                  />
                  <ShoppingBag className="h-4 w-4 text-[#10B981]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {isKn ? 'ನೀವೇ ಅಂಗಡಿಗೆ ಹೋಗಿ ತೆಗೆದುಕೊಳ್ಳಿ' : 'Self-Pickup at Store'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isKn
                        ? `~${store?.pickupPrepMinutes ?? 15} ನಿಮಿಷದಲ್ಲಿ ಪ್ಯಾಕ್ ಸಿದ್ಧವಾಗುತ್ತದೆ • 4-ಅಂಕಿಯ OTP ತೋರಿಸಿ ಪಡೆಯಿರಿ`
                        : `Ready in ~${store?.pickupPrepMinutes ?? 15} mins - collect at counter with 4-digit OTP`}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#10B981]">
                  {isKn ? 'ಉಚಿತ' : 'FREE'}
                </span>
              </label>

              <label
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition ${
                  mode === 'SYSTEM_DELIVERY'
                    ? 'border-[#F59E0B] bg-[#F59E0B]/10'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'SYSTEM_DELIVERY'}
                    onChange={() => setMode('SYSTEM_DELIVERY')}
                  />
                  <Truck className="h-4 w-4 text-[#F59E0B]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {isKn ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಡೆಲಿವರಿ' : 'HyloDirect Delivery'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isKn
                        ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ ನಮ್ಮ ಡೆಲಿವರಿ ಪಾರ್ಟ್‌ನರ್ ಮನೆಗೆ ತಲುಪಿಸುತ್ತಾರೆ.'
                        : 'Local delivery partner assigned once the store accepts.'}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#1E3A8A]">
                  INR {systemDeliveryFee}
                </span>
              </label>
            </div>
          </div>

          {/* Step 2: Contact & Address */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-[#1E3A8A]">
                {isKn ? 'ಹಂತ 2: ಫೋನ್ ನಂಬರ್ & ವಿಳಾಸ' : 'Step 2: Contact & Address'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isKn
                  ? 'ಅಂಗಡಿಯವರು ಸಂಪರ್ಕಿಸಲು ನಿಮ್ಮ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ನಂಬರ್ ನಮೂದಿಸಿ.'
                  : 'Enter your 10-digit mobile number so the store can reach you.'}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  {isKn ? '10-ಅಂಕಿಯ ಮೊಬೈಲ್ ನಂಬರ್ *' : '10-Digit Mobile Number *'}
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9845012345"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  {isKn ? 'ಪಿನ್‌ಕೋಡ್ *' : 'Pincode *'}
                </label>
                <input
                  required
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="581205"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {mode !== 'SELF_PICKUP' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {isKn ? 'ಮನೆ ವಿಳಾಸ / ಹತ್ತಿರದ ಗುರುತು *' : 'House Address & Landmark *'}
                  </label>
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={
                      isKn
                        ? 'ಉದಾ: ಬಸವೇಶ್ವರ ನಗರ, 2ನೇ ಕ್ರಾಸ್, ಶಿಗ್ಗಾಂವ್'
                        : 'House / Street / Landmark in Shiggaon'
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Step 3: Pay-After-Accept & Auto-Cancel Protection Notice */}
          <div className="space-y-2 rounded-2xl border border-[#1E3A8A]/15 bg-[#1E3A8A]/5 p-4 text-xs text-[#1E3A8A]">
            <div className="flex items-center gap-2 font-bold">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              <span>
                {isKn
                  ? 'ಗ್ರಾಹಕರ ಸುರಕ್ಷತೆ: ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ ಹಣ ಪಾವತಿಸಿ'
                  : 'Shopper Protection: Pay After Store Accepts'}
              </span>
            </div>
            <p className="flex items-start gap-1.5 text-slate-700">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
              <span>
                {isKn
                  ? `ಅಂಗಡಿಯವರು ${autoCancelMinutes} ನಿಮಿಷಗಳಲ್ಲಿ ಆರ್ಡರ್ ಒಪ್ಪದಿದ್ದರೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ರದ್ದಾಗುತ್ತದೆ.`
                  : `If the store does not accept within ${autoCancelMinutes} mins, the order auto-cancels.`}
              </span>
            </p>
          </div>

          {/* Total Breakdown & Submit */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex justify-between text-xs text-slate-600">
              <span>{isKn ? 'ಸಾಮಾನುಗಳ ಮೊತ್ತ' : 'Items Subtotal'}</span>
              <span className="font-bold text-slate-900">INR {subtotal}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-600">
              <span>{isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ' : 'Delivery Fee'}</span>
              <span className="font-bold text-slate-900">
                {effectiveDeliveryFee === 0
                  ? isKn
                    ? 'ಉಚಿತ'
                    : 'FREE'
                  : `INR ${effectiveDeliveryFee}`}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-xs text-[#10B981]">
                <span>
                  {isKn ? 'ಕೂಪನ್ ರಿಯಾಯಿತಿ' : 'Coupon Discount'} ({appliedCoupon?.code})
                </span>
                <span className="font-extrabold">- INR {discountAmount}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-extrabold text-[#1E3A8A]">
              <span>{isKn ? 'ಒಟ್ಟು ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ' : 'Total Payable'}</span>
              <span>INR {grandTotal}</span>
            </div>

            {error && <p className="pt-1 text-xs font-semibold text-rose-600">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="mt-3 w-full rounded-xl bg-[#1E3A8A] px-4 py-3 text-xs font-extrabold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
            >
              {submitting
                ? isKn
                  ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...'
                  : 'Placing Order...'
                : !user
                ? isKn
                  ? 'ಸೈನ್ ಇನ್ ಮಾಡಿ ಆರ್ಡರ್ ಕಳುಹಿಸಿ'
                  : 'Sign In to Place Order'
                : isKn
                ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಿ'
                : 'Place Order'}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
