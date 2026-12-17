'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { doc, getDoc, collection, getDocs, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Truck,
  ShoppingBag,
  Clock,
  Plus,
  Minus,
  Search,
  AlertCircle,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { StoreProfile } from '@/types/catalog';
import { LocalCartState, StoreItem } from '@/types/inventory';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloCategorySkeleton, HyloProductListingSkeleton } from '@/components/common/HyloSkeletons';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { readCart, writeCart } from '@/lib/cart/storage';
import { HyloToast } from '@/components/common/HyloMessaging';
import { getHyloMessage } from '@/lib/messages/catalog';

export default function StorefrontPage() {
  const locale = useLocale() as 'en' | 'kn';
  const params = useParams<{ storeId: string }>();
  const storeId = params.storeId;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready: authReady } = useAuthSession();

  const [store, setStore] = useState<StoreProfile | null>(null);
  const [items, setItems] = useState<StoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const filterText = searchParams.get('q') || '';
  const [cart, setCart] = useState<LocalCartState | null>(() => {
    return readCart(null);
  });
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    const uid = user?.uid;
    queueMicrotask(() => setCart(readCart(uid)));
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!storeId) return;
    const loadStorefront = async () => {
      setLoading(true);
      const [storeSnap, itemsSnap] = await Promise.all([
        getDoc(doc(clientDb, 'stores', storeId)),
        getDocs(query(collection(clientDb, 'store_items'), where('storeId', '==', storeId))),
      ]);

      if (storeSnap.exists()) {
        setStore({ id: storeSnap.id, ...storeSnap.data() } as StoreProfile);
      }

      const itemList = itemsSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as StoreItem))
        .sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable));
      setItems(itemList);
      setLoading(false);
    };

    loadStorefront();
  }, [storeId]);

  const saveCart = (nextCart: LocalCartState | null) => {
    setCart(nextCart);
    writeCart(user?.uid, nextCart);
    if (nextCart?.items.length) {
      setCartNotice(getHyloMessage('cart', 'success', locale));
    }
  };

  const getItemQty = (storeItemId: string): number => {
    if (!cart || cart.storeId !== storeId) return 0;
    return cart.items.find((i) => i.storeItemId === storeItemId)?.qty ?? 0;
  };

  const updateItemQty = (item: StoreItem, delta: number) => {
    if (!store) return;

    // Enforce single-store cart rule cleanly
    const baseCart: LocalCartState =
      cart && cart.storeId === store.id
        ? { ...cart, items: [...cart.items] }
        : {
            storeId: store.id,
            storeName: store.name,
            cityId: store.cityId,
            items: [],
            updatedAt: new Date().toISOString(),
          };

    if (cart && cart.storeId !== store.id && cart.items.length > 0) {
      const ok = window.confirm(
        `Your cart currently has items from ${cart.storeName.en}. Clear it and start a new cart from ${store.name.en}?`
      );
      if (!ok) return;
    }

    const idx = baseCart.items.findIndex((i) => i.storeItemId === item.id);
    if (idx >= 0) {
      const nextQty = baseCart.items[idx].qty + delta;
      if (nextQty <= 0) baseCart.items.splice(idx, 1);
      else baseCart.items[idx] = { ...baseCart.items[idx], qty: nextQty };
    } else if (delta > 0) {
      baseCart.items.push({
        storeItemId: item.id,
        masterItemId: item.masterItemId,
        name: item.name,
        unit: item.unit,
        imageUrl: item.imageUrl,
        mrp: item.mrp,
        sellingPrice: item.sellingPrice,
        qty: delta,
      });
    }

    baseCart.updatedAt = new Date().toISOString();
    saveCart(baseCart.items.length > 0 ? baseCart : null);
  };

  const visibleItems = useMemo(() => {
    if (!filterText.trim()) return items;
    const q = filterText.toLowerCase();
    return items.filter(
      (i) =>
        i.name?.en?.toLowerCase().includes(q) ||
        i.name?.kn?.toLowerCase().includes(q) ||
        i.searchTokens?.some((t) => t.includes(q))
    );
  }, [items, filterText]);

  const updateFilter = (value: string) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (value.trim()) nextParams.set('q', value.trim());
    else nextParams.delete('q');
    const query = nextParams.toString();
    router.replace(
      `/${locale}/store/${encodeURIComponent(storeId)}${query ? `?${query}` : ''}`,
      { scroll: false }
    );
  };

  const getStoreReturnPath = () => {
    const query = searchParams.toString();
    return `/${locale}/store/${encodeURIComponent(storeId)}${query ? `?${query}` : ''}`;
  };

  const activeStoreCart = cart && cart.storeId === storeId ? cart : null;
  const totalCount = activeStoreCart?.items.reduce((sum, i) => sum + i.qty, 0) ?? 0;
  const subtotal =
    activeStoreCart?.items.reduce((sum, i) => sum + i.sellingPrice * i.qty, 0) ?? 0;

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--hd-canvas)] pb-24" aria-busy="true">
        <div className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-5xl px-4 py-4">
            <div className="h-14 rounded-2xl bg-slate-100 hd-skeleton" />
          </div>
        </div>
        <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
          <HyloCategorySkeleton count={8} />
          <HyloProductListingSkeleton count={8} />
        </main>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6">
        <p className="text-sm font-semibold text-slate-700">Store not found.</p>
        <Link href={`/${locale}`} className="text-xs font-bold text-[#1E3A8A] underline">
          Back to Market
        </Link>
      </div>
    );
  }

  if (!store.isApproved || store.isPausedForDues) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6 text-center">
        <p className="text-sm font-semibold text-slate-700">
          {locale === 'kn' ? 'ಈ ಅಂಗಡಿ ಈಗ ಗ್ರಾಹಕರಿಗೆ ಲಭ್ಯವಿಲ್ಲ.' : 'This store is not currently available to shoppers.'}
        </p>
        <Link href={`/${locale}`} className="text-xs font-bold text-[#1E3A8A] underline">
          {locale === 'kn' ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to market'}
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl space-y-3 px-4 py-4">
          <div className="flex items-center justify-between">
            <Link
              href={`/${locale}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E3A8A] hover:underline"
            >
              <ArrowLeft className="h-4 w-4" />
              All Stores
            </Link>
            <LanguageSwitcher />
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                {locale === 'kn' ? store.name.kn : store.name.en}
              </h1>
              <p className="text-xs text-slate-500">
                {locale === 'kn' ? store.name.en : store.name.kn} â€¢ {store.place?.addressLine}
              </p>
            </div>

            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                store.isOpen ? 'bg-[#10B981]/15 text-[#10B981]' : 'bg-red-100 text-red-700'
              }`}
            >
              {store.isOpen ? 'OPEN NOW' : 'CLOSED'}
            </span>
          </div>

          {!store.isOpen && (
            <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                This store is currently closed ({store.closedNote || 'Check back soon'}). Ordering is paused.
              </span>
            </div>
          )}

          {/* 3-Way Fulfillment Summary Strip */}
          <div className="flex flex-wrap gap-2 pt-1 text-xs font-semibold">
            {store.hasOwnDelivery ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A]/10 px-3 py-1.5 text-[#1E3A8A]">
                <Truck className="h-3.5 w-3.5" />
                Store Delivery: INR {store.deliveryFee}
                {store.freeDeliveryMinCart > 0 && ` â€¢ Free above INR ${store.freeDeliveryMinCart}`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B]/20 px-3 py-1.5 text-[#1E3A8A]">
                <Truck className="h-3.5 w-3.5" />
                HyloDirect Runner Delivery Available
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981]/15 px-3 py-1.5 text-[#10B981]">
              <ShoppingBag className="h-3.5 w-3.5" />
              Free Self-Pickup (~{store.pickupPrepMinutes} mins)
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-slate-700">
              <Clock className="h-3.5 w-3.5" />
              Min Order: INR {store.minOrderValue}
            </span>
          </div>

          {/* In-Store Search */}
          <div className="relative pt-1">
            <Search className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-slate-400" />
            <input
              value={filterText}
              onChange={(e) => updateFilter(e.target.value)}
              placeholder="Search items in this store..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-3 pl-9 text-xs focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        {visibleItems.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No items listed in this store yet.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {visibleItems.map((item) => {
              const qty = getItemQty(item.id);
              const canOrder =
                store.isApproved && !store.isPausedForDues && store.isOpen && item.isAvailable;

              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border bg-white p-3.5 ${
                    canOrder ? 'border-slate-200' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <WishlistButton itemId={item.id} locale={locale} className="shrink-0" />
                  <div className="flex items-center gap-3 min-w-0">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name?.en}
                        className="h-14 w-14 shrink-0 rounded-xl border border-slate-100 object-cover"
                        onError={(event) => {
                          event.currentTarget.src = '/assets/placeholders/products/default-product.svg';
                        }}
                      />
                    ) : (
                      <img
                        src="/assets/placeholders/products/default-product.svg"
                        alt={item.name?.en || 'Product'}
                        className="h-14 w-14 shrink-0 rounded-xl border border-slate-100 object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <Link
                        href={`/${locale}/store/${store.id}/product/${item.id}?returnTo=${encodeURIComponent(getStoreReturnPath())}`}
                        className="block truncate text-sm font-bold text-slate-900 hover:text-[#1E3A8A] hover:underline"
                      >
                        {locale === 'kn' ? item.name?.kn : item.name?.en}
                      </Link>
                      <p className="truncate text-xs text-slate-500">
                        {locale === 'kn' ? item.name?.en : item.name?.kn} â€¢ {item.unit}
                      </p>
                      <p className="mt-1 text-sm font-extrabold text-[#1E3A8A]">
                        INR {item.sellingPrice}
                        {item.mrp > item.sellingPrice && (
                          <span className="ml-1.5 text-xs font-normal text-slate-400 line-through">
                            INR {item.mrp}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {!item.isAvailable ? (
                    <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">
                      Out of Stock
                    </span>
                  ) : !store.isOpen ? (
                    <span className="shrink-0 rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">
                      Closed
                    </span>
                  ) : qty === 0 ? (
                    <button
                      type="button"
                      onClick={() => updateItemQty(item, 1)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#F59E0B] px-3.5 py-2 text-xs font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  ) : (
                    <div className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#1E3A8A] px-2.5 py-1.5 text-white">
                      <button
                        type="button"
                        onClick={() => updateItemQty(item, -1)}
                        aria-label="Decrease quantity"
                        className="p-0.5 hover:text-[#F59E0B]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-4 text-center text-xs font-bold">{qty}</span>
                      <button
                        type="button"
                        onClick={() => updateItemQty(item, 1)}
                        aria-label="Increase quantity"
                        className="p-0.5 hover:text-[#F59E0B]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Sticky Bottom Cart Bar */}
      {totalCount > 0 && (
        <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white p-3 shadow-lg">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-500">
                {totalCount} {totalCount === 1 ? 'item' : 'items'} in cart
              </p>
              <p className="text-base font-extrabold text-[#1E3A8A]">Subtotal: INR {subtotal}</p>
            </div>
            <Link
              href={`/${locale}/checkout`}
              className="rounded-xl bg-[#10B981] px-5 py-3 text-sm font-bold text-white shadow-xs hover:bg-[#10B981]/90"
            >
              Proceed to Checkout (Week 6)
            </Link>
          </div>
        </div>
      )}
      {cartNotice && (
        <HyloToast tone="success" message={cartNotice} onDismiss={() => setCartNotice(null)} />
      )}
    </div>
  );
}