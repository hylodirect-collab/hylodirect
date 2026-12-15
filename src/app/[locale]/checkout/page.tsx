'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Truck,
  ShoppingBag,
  Clock,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { StoreProfile } from '@/types/catalog';
import { LocalCartState } from '@/types/inventory';
import { FulfillmentMode } from '@/types/order';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, (u) => {
      setUser(u);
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
          setPincode(sData.pincodes?.[0] || '581205');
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
          {isKn
            ? '\u0CA8\u0CBF\u0CAE\u0CCD\u0CAE \u0CAC\u0CC1\u0C9F\u0CCD\u0C9F\u0CBF \u0C96\u0CBE\u0CB2\u0CBF\u0CAF\u0CBE\u0C97\u0CBF\u0CA6\u0CC6.'
            : 'Your HyloDirect cart is empty.'}
        </p>
        <Link
          href={`/${locale}`}
          className="rounded-xl bg-[#F59E0B] px-5 py-2.5 text-sm font-bold text-[#1E3A8A]"
        >
          {isKn
            ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA8\u0CCB\u0CA1\u0CBF'
            : 'Browse Stores'}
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

  const grandTotal = subtotal + computedDeliveryFee;
  const freeDeliveryGap =
    store && store.hasOwnDelivery && store.freeDeliveryMinCart > subtotal
      ? store.freeDeliveryMinCart - subtotal
      : 0;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user) {
      router.push(`/${locale}/login`);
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
          items: cart.items.map((i) => ({ storeItemId: i.storeItemId, qty: i.qty })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || (isKn ? '\u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0CB5\u0CBF\u0CAB\u0CB2\u0CB5\u0CBE\u0C97\u0CBF\u0CA6\u0CC6.' : 'Could not place order.'));
        return;
      }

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
            {isKn ? `\u0CB9\u0CBF\u0C82\u0CA6\u0C95\u0CCD\u0C95\u0CC6: ${activeStoreName}` : `Back to ${activeStoreName}`}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
        <div>
          <h1 className="text-xl font-extrabold text-[#1E3A8A]">
            {isKn
              ? '\u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0CA6\u0CC3\u0CA2\u0CC0\u0C95\u0CB0\u0CBF\u0CB8\u0CBF'
              : 'Confirm Your Order'}
          </h1>
          <p className="text-xs text-slate-600">
            {isKn
              ? '\u0C95\u0CC6\u0CB3\u0C97\u0CBF\u0CA8 3 \u0CB8\u0CC1\u0CB2\u0CAD \u0CB9\u0C82\u0CA4\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0CAA\u0CC2\u0CB0\u0CCD\u0CA3\u0C97\u0CCA\u0CB3\u0CBF\u0CB8\u0CBF \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0C95\u0CB3\u0CC1\u0CB9\u0CBF\u0CB8\u0CBF.'
              : 'Complete the 3 simple steps below to send your order to the store.'}
          </p>
        </div>

        {freeDeliveryGap > 0 && (
          <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
            {isKn ? (
              <>
                {'\u0C87\u0CA8\u0CCD\u0CA8\u0CC2 '}
                <strong>INR {freeDeliveryGap}</strong>
                {' \u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CC1 \u0CB8\u0CC7\u0CB0\u0CBF\u0CB8\u0CBF\u0CA6\u0CB0\u0CC6 '}
                <strong>{'\u0C89\u0C9A\u0CBF\u0CA4 \u0CAE\u0CA8\u0CC6 \u0CA1\u0CC6\u0CB2\u0CBF\u0CB5\u0CB0\u0CBF'}</strong>
                {' \u0CB8\u0CBF\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6!'}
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
            {isKn
              ? `\u0C86\u0CAF\u0CCD\u0C95\u0CC6 \u0CAE\u0CBE\u0CA1\u0CBF\u0CA6 \u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CC1\u0C97\u0CB3\u0CC1 (${activeStoreName})`
              : `Items from ${activeStoreName}`}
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

        <form onSubmit={handlePlaceOrder} className="space-y-5">
          {/* Step 1: 3-Way Fulfillment Selector */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-[#1E3A8A]">
                {isKn
                  ? '\u0CB9\u0C82\u0CA4 1: \u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CC1 \u0CB9\u0CC7\u0C97\u0CC6 \u0CA4\u0CB2\u0CC1\u0CAA\u0CAC\u0CC7\u0C95\u0CC1?'
                  : 'Step 1: Choose Delivery or Pickup'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isKn
                  ? '\u0CA8\u0CBF\u0CAE\u0C97\u0CC6 \u0C85\u0CA8\u0CC1\u0C95\u0CC2\u0CB2\u0CB5\u0CBE\u0C97\u0CC1\u0CB5 \u0C92\u0C82\u0CA6\u0CC1 \u0CB5\u0CBF\u0CA7\u0CBE\u0CA8\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0C92\u0CA4\u0CCD\u0CA4\u0CBF:'
                  : 'Select one option below:'}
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
                        {isKn
                          ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF\u0CB5\u0CB0\u0CBF\u0C82\u0CA6 \u0CAE\u0CA8\u0CC6\u0C97\u0CC6 \u0CA1\u0CC6\u0CB2\u0CBF\u0CB5\u0CB0\u0CBF'
                          : 'Store Home Delivery'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isKn
                          ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF \u0CB8\u0CBF\u0CAC\u0CCD\u0CAC\u0C82\u0CA6\u0CBF\u0CAF\u0CC7 \u0CA8\u0CBF\u0CAE\u0CCD\u0CAE \u0CAE\u0CA8\u0CC6 \u0CAC\u0CBE\u0C97\u0CBF\u0CB2\u0CBF\u0C97\u0CC6 \u0CA4\u0C82\u0CA6\u0CC1 \u0C95\u0CCA\u0CA1\u0CC1\u0CA4\u0CCD\u0CA4\u0CBE\u0CB0\u0CC6.'
                          : `Delivered directly to your doorstep by ${activeStoreName}.`}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-[#1E3A8A]">
                    {computedDeliveryFee === 0
                      ? isKn
                        ? '\u0C89\u0C9A\u0CBF\u0CA4'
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
                      {isKn
                        ? '\u0CA8\u0CC0\u0CB5\u0CC7 \u0C85\u0C82\u0C97\u0CA1\u0CBF\u0C97\u0CC6 \u0CB9\u0CCB\u0C97\u0CBF \u0CA4\u0CC6\u0C97\u0CC6\u0CA6\u0CC1\u0C95\u0CCA\u0CB3\u0CCD\u0CB3\u0CBF'
                        : 'Self-Pickup at Store'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isKn
                        ? `~${store?.pickupPrepMinutes ?? 15} \u0CA8\u0CBF\u0CAE\u0CBF\u0CB7\u0CA6\u0CB2\u0CCD\u0CB2\u0CBF \u0CAA\u0CCD\u0CAF\u0CBE\u0C95\u0CCD \u0CB8\u0CBF\u0CA6\u0CCD\u0CA7\u0CB5\u0CBE\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6 \u2022 4-\u0C85\u0C82\u0C95\u0CBF\u0CAF OTP \u0CA4\u0CCB\u0CB0\u0CBF\u0CB8\u0CBF \u0CAA\u0CA1\u0CC6\u0CAF\u0CBF\u0CB0\u0CBF`
                        : `Ready in ~${store?.pickupPrepMinutes ?? 15} mins - collect at counter with 4-digit OTP`}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#10B981]">
                  {isKn ? '\u0C89\u0C9A\u0CBF\u0CA4' : 'FREE'}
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
                      {isKn
                        ? '\u0CB9\u0CC8\u0CB2\u0CCB\u0CA1\u0CC8\u0CB0\u0CC6\u0C95\u0CCD\u0C9F\u0CCD \u0CA1\u0CC6\u0CB2\u0CBF\u0CB5\u0CB0\u0CBF'
                        : 'HyloDirect Delivery'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isKn
                        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0CA6 \u0CA8\u0C82\u0CA4\u0CB0 \u0CA8\u0CAE\u0CCD\u0CAE \u0CA1\u0CC6\u0CB2\u0CBF\u0CB5\u0CB0\u0CBF \u0CAA\u0CBE\u0CB0\u0CCD\u0C9F\u0CCD\u200C\u0CA8\u0CB0\u0CCD \u0CAE\u0CA8\u0CC6\u0C97\u0CC6 \u0CA4\u0CB2\u0CC1\u0CAA\u0CBF\u0CB8\u0CC1\u0CA4\u0CCD\u0CA4\u0CBE\u0CB0\u0CC6.'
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
                {isKn
                  ? '\u0CB9\u0C82\u0CA4 2: \u0CAB\u0CCB\u0CA8\u0CCD \u0CA8\u0C82\u0CAC\u0CB0\u0CCD & \u0CB5\u0CBF\u0CB3\u0CBE\u0CB8'
                  : 'Step 2: Contact & Address'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isKn
                  ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF\u0CB5\u0CB0\u0CC1 \u0CB8\u0C82\u0CAA\u0CB0\u0CCD\u0C95\u0CBF\u0CB8\u0CB2\u0CC1 \u0CA8\u0CBF\u0CAE\u0CCD\u0CAE 10-\u0C85\u0C82\u0C95\u0CBF\u0CAF \u0CAE\u0CCA\u0CAC\u0CC8\u0CB2\u0CCD \u0CA8\u0C82\u0CAC\u0CB0\u0CCD \u0CA8\u0CAE\u0CC2\u0CA6\u0CBF\u0CB8\u0CBF.'
                  : 'Enter your 10-digit mobile number so the store can reach you.'}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  {isKn
                    ? '10-\u0C85\u0C82\u0C95\u0CBF\u0CAF \u0CAE\u0CCA\u0CAC\u0CC8\u0CB2\u0CCD \u0CA8\u0C82\u0CAC\u0CB0\u0CCD *'
                    : '10-Digit Mobile Number *'}
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9845012345"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  {isKn ? '\u0CAA\u0CBF\u0CA8\u0CCD\u200C\u0C95\u0CCB\u0CA1\u0CCD *' : 'Pincode *'}
                </label>
                <input
                  required
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="581205"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {mode !== 'SELF_PICKUP' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {isKn
                      ? '\u0CAE\u0CA8\u0CC6 \u0CB5\u0CBF\u0CB3\u0CBE\u0CB8 / \u0CB9\u0CA4\u0CCD\u0CA4\u0CBF\u0CB0\u0CA6 \u0C97\u0CC1\u0CB0\u0CC1\u0CA4\u0CC1 *'
                      : 'House Address & Landmark *'}
                  </label>
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={
                      isKn
                        ? '\u0C89\u0CA6\u0CBE: \u0CAC\u0CB8\u0CB5\u0CC7\u0CB6\u0CCD\u0CB5\u0CB0 \u0CA8\u0C97\u0CB0, 2\u0CA8\u0CC7 \u0C95\u0CCD\u0CB0\u0CBE\u0CB8\u0CCD, \u0CB6\u0CBF\u0C97\u0CCD\u0C97\u0CBE\u0C82\u0CB5\u0CCD'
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
                  ? '\u0C97\u0CCD\u0CB0\u0CBE\u0CB9\u0C95\u0CB0 \u0CB8\u0CC1\u0CB0\u0C95\u0CCD\u0CB7\u0CA4\u0CC6: \u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0CA6 \u0CA8\u0C82\u0CA4\u0CB0\u0CB5\u0CC7 \u0CB9\u0CA3 \u0CAA\u0CBE\u0CB5\u0CA4\u0CBF\u0CB8\u0CBF'
                  : 'Shopper Protection: Pay After Store Accepts'}
              </span>
            </div>
            <p className="flex items-start gap-1.5 text-slate-700">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
              <span>
                {isKn
                  ? `\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF\u0CB5\u0CB0\u0CC1 ${autoCancelMinutes} \u0CA8\u0CBF\u0CAE\u0CBF\u0CB7\u0C97\u0CB3\u0CB2\u0CCD\u0CB2\u0CBF \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0C92\u0CAA\u0CCD\u0CAA\u0CA6\u0CBF\u0CA6\u0CCD\u0CA6\u0CB0\u0CC6 \u0C85\u0CA6\u0CC1 \u0CA4\u0CBE\u0CA8\u0CBE\u0C97\u0CBF\u0CAF\u0CC7 \u0CB0\u0CA6\u0CCD\u0CA6\u0CBE\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6.`
                  : `Pay directly to the store via UPI only after they accept. If unaccepted within ${autoCancelMinutes} minutes, the order auto-cancels.`}
              </span>
            </p>
            <p className="flex items-start gap-1.5 text-slate-700">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
              <span>
                {isKn
                  ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0C92\u0CAA\u0CCD\u0CAA\u0CBF \u0CAA\u0CCD\u0CAF\u0CBE\u0C95\u0CBF\u0C82\u0C97\u0CCD \u0CB6\u0CC1\u0CB0\u0CC1 \u0CAE\u0CBE\u0CA1\u0CBF\u0CA6 \u0CA8\u0C82\u0CA4\u0CB0 \u0CAC\u0CA6\u0CB2\u0CBE\u0CB5\u0CA3\u0CC6 \u0C85\u0CA5\u0CB5\u0CBE \u0CB0\u0CA6\u0CCD\u0CA6\u0CC1 \u0CAE\u0CBE\u0CA1\u0CB2\u0CC1 \u0CB8\u0CBE\u0CA7\u0CCD\u0CAF\u0CB5\u0CBF\u0CB2\u0CCD\u0CB2.'
                  : 'Once accepted or dispatched, item edits and cancellations lock so packing stays reliable.'}
              </span>
            </p>
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-600">{error}</p>
          )}

          {/* Total & Submit */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>{isKn ? '\u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CC1\u0C97\u0CB3 \u0CAE\u0CCA\u0CA4\u0CCD\u0CA4' : 'Items Subtotal'}</span>
              <span>INR {subtotal}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
              <span>{isKn ? '\u0CA1\u0CC6\u0CB2\u0CBF\u0CB5\u0CB0\u0CBF \u0CB6\u0CC1\u0CB2\u0CCD\u0C95' : 'Delivery Fee'}</span>
              <span>
                {computedDeliveryFee === 0
                  ? isKn
                    ? '\u0C89\u0C9A\u0CBF\u0CA4'
                    : 'FREE'
                  : `INR ${computedDeliveryFee}`}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-base font-extrabold text-[#1E3A8A]">
              <span>{isKn ? '\u0C92\u0C9F\u0CCD\u0C9F\u0CC1 \u0CAE\u0CCA\u0CA4\u0CCD\u0CA4' : 'Total Payable'}</span>
              <span>INR {grandTotal}</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-4 w-full rounded-xl bg-[#F59E0B] py-3.5 text-sm font-extrabold text-[#1E3A8A] shadow-xs hover:bg-[#F59E0B]/90 disabled:opacity-50"
            >
              {submitting
                ? isKn
                  ? '\u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0C95\u0CB3\u0CC1\u0CB9\u0CBF\u0CB8\u0CB2\u0CBE\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CBF\u0CA6\u0CC6...'
                  : 'Placing Order...'
                : isKn
                ? `\u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0C95\u0CB3\u0CC1\u0CB9\u0CBF\u0CB8\u0CBF \u2022 INR ${grandTotal}`
                : `Place Order \u2022 INR ${grandTotal}`}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}