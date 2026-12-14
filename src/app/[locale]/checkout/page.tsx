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
        <p className="text-base font-bold text-[#1E3A8A]">Your HyloDirect cart is empty.</p>
        <Link
          href={`/${locale}`}
          className="rounded-xl bg-[#F59E0B] px-5 py-2.5 text-sm font-bold text-[#1E3A8A]"
        >
          Browse Shiggaon Stores
        </Link>
      </div>
    );
  }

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
        setError(data.error || 'Could not place order.');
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
            Back to {locale === 'kn' ? cart.storeName.kn : cart.storeName.en}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
        <h1 className="text-xl font-extrabold text-[#1E3A8A]">Checkout</h1>

        {/* Free Delivery Progress Nudge */}
        {freeDeliveryGap > 0 && (
          <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
            Add items worth <strong>INR {freeDeliveryGap}</strong> more to unlock{' '}
            <strong>FREE store delivery</strong>!
          </div>
        )}

        {/* Items Summary */}
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">
            Items from {locale === 'kn' ? cart.storeName.kn : cart.storeName.en}
          </h2>
          {cart.items.map((item) => (
            <div key={item.storeItemId} className="flex items-center justify-between text-xs">
              <span className="text-slate-700">
                <strong>{item.qty}x</strong> {locale === 'kn' ? item.name.kn : item.name.en} (
                {item.unit})
              </span>
              <span className="font-bold text-slate-900">INR {item.sellingPrice * item.qty}</span>
            </div>
          ))}
        </div>

        <form onSubmit={handlePlaceOrder} className="space-y-5">
          {/* 3-Way Fulfillment Selector */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#1E3A8A]">Choose Fulfillment Method</h2>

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
                      <p className="text-xs font-bold text-slate-900">Store Home Delivery</p>
                      <p className="text-[11px] text-slate-500">
                        Delivered directly by {store.name.en}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-[#1E3A8A]">
                    {computedDeliveryFee === 0 ? 'FREE' : `INR ${computedDeliveryFee}`}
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
                    <p className="text-xs font-bold text-slate-900">Self-Pickup at Store</p>
                    <p className="text-[11px] text-slate-500">
                      Ready in ~{store?.pickupPrepMinutes ?? 15} mins â€¢ Uses 4-digit Pickup OTP
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#10B981]">FREE</span>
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
                    <p className="text-xs font-bold text-slate-900">HyloDirect Delivery</p>
                    <p className="text-[11px] text-slate-500">
                      Local delivery partner assigned once store accepts
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#1E3A8A]">
                  INR {systemDeliveryFee}
                </span>
              </label>
            </div>
          </div>

          {/* Contact & Address */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#1E3A8A]">Contact & Address</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit Mobile Number *"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="Pincode (e.g. 581205)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              {mode !== 'SELF_PICKUP' && (
                <input
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House / Street / Landmark in Shiggaon *"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                />
              )}
            </div>
          </div>

          {/* Pay-After-Accept & Auto-Cancel Protection Notice */}
          <div className="space-y-2 rounded-2xl border border-[#1E3A8A]/15 bg-[#1E3A8A]/5 p-4 text-xs text-[#1E3A8A]">
            <div className="flex items-center gap-2 font-bold">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              <span>Shopper Protection: Pay After Store Accepts</span>
            </div>
            <p className="flex items-start gap-1.5 text-slate-700">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
              <span>
                You pay directly to the store via UPI only after they accept your order. If the store does not accept within <strong>{autoCancelMinutes} minutes</strong>, the order auto-cancels cleanly.
              </span>
            </p>
            <p className="flex items-start gap-1.5 text-slate-700">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
              <span>
                Once the store accepts or dispatches your order, item edits and cancellations lock so packing and delivery stay reliable.
              </span>
            </p>
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-600">{error}</p>
          )}

          {/* Total & Submit */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Items Subtotal</span>
              <span>INR {subtotal}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
              <span>Delivery Fee</span>
              <span>{computedDeliveryFee === 0 ? 'FREE' : `INR ${computedDeliveryFee}`}</span>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-base font-extrabold text-[#1E3A8A]">
              <span>Total Payable</span>
              <span>INR {grandTotal}</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-4 w-full rounded-xl bg-[#F59E0B] py-3 text-sm font-bold text-[#1E3A8A] shadow-xs hover:bg-[#F59E0B]/90 disabled:opacity-50"
            >
              {submitting ? 'Placing Order...' : `Place Order â€¢ INR ${grandTotal}`}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}