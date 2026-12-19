'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { doc, getDoc, collection, getDocs, limit, query, where } from 'firebase/firestore';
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
import { StoreItem } from '@/types/inventory';
import type { SellerOfferBanner, StoreBundle } from '@/types/phase4';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloCategorySkeleton, HyloProductListingSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { useCart } from '@/components/customer/CartProvider';
import { StickyCartBar } from '@/components/storefront/StickyCartBar';
import { SellerBannersCarousel } from '@/components/storefront/SellerBannersCarousel';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { DEFAULT_STORE_THEME, getStoreFontClass } from '@/lib/store/theme-guardrails';

export default function StorefrontPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const params = useParams<{ storeId: string }>();
  const storeId = params.storeId;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { cart, getItemQty: getGlobalItemQty, addItem, updateQty } = useCart();

  const [store, setStore] = useState<StoreProfile | null>(null);
  const [items, setItems] = useState<StoreItem[]>([]);
  const [bundles, setBundles] = useState<StoreBundle[]>([]);
  const [banners, setBanners] = useState<SellerOfferBanner[]>([]);
  const [expandedBundles, setExpandedBundles] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const filterText = searchParams.get('q') || '';
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');

  useEffect(() => {
    if (!storeId) return;
    const loadStorefront = async () => {
      setLoading(true);
      const [storeSnap, itemsSnap, bundlesSnap, bannersRes] = await Promise.all([
        getDoc(doc(clientDb, 'stores', storeId)),
        getDocs(query(collection(clientDb, 'store_items'), where('storeId', '==', storeId), limit(50))),
        getDocs(
          query(
            collection(clientDb, 'store_bundles'),
            where('storeId', '==', storeId),
            where('status', '==', 'APPROVED'),
            limit(20)
          )
        ).catch(() => null),
        fetch(`/api/v1/storefront/banners?storeId=${encodeURIComponent(storeId)}`)
          .then((r) => (r.ok ? r.json() : { banners: [] }))
          .catch(() => ({ banners: [] })),
      ]);

      if (storeSnap.exists()) {
        setStore({ id: storeSnap.id, ...storeSnap.data() } as StoreProfile);
      }

      const itemList = itemsSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as StoreItem))
        .filter((it) => it.isAvailable !== false)
        .sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable));
      setItems(itemList);

      if (bundlesSnap) {
        const itemMap = new Map(itemList.map((i) => [i.id, i]));
        const loadedBundles = bundlesSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as StoreBundle))
          .filter((b) => !b.isDeleted && b.isAvailable !== false)
          .map((b) => {
            let minStock = Infinity;
            for (const c of b.constituents || []) {
              const docItem = itemMap.get(c.storeItemId);
              if (!docItem || docItem.isAvailable === false) {
                minStock = 0;
                break;
              }
              const s = typeof docItem.stockQty === 'number' ? Math.max(0, docItem.stockQty) : 50;
              minStock = Math.min(minStock, Math.floor(s / Math.max(1, c.qtyPerBundle || 1)));
            }
            return { ...b, availableStock: Number.isFinite(minStock) ? minStock : 0 };
          });
        setBundles(loadedBundles);
      }

      setBanners((bannersRes as { banners?: SellerOfferBanner[] })?.banners || []);
      setLoading(false);
    };

    void loadStorefront();
  }, [storeId]);

  const getItemQty = (storeItemId: string): number => {
    if (!cart || cart.storeId !== storeId) return 0;
    return getGlobalItemQty(storeItemId);
  };

  const updateItemQty = (item: StoreItem, delta: number) => {
    if (!store) return;
    if (delta > 0 && getItemQty(item.id) === 0) {
      addItem({
        storeItemId: item.id,
        masterItemId: item.masterItemId,
        storeId: store.id,
        storeName: store.name,
        cityId: store.cityId,
        name: item.name,
        unit: item.unit,
        imageUrl: item.imageUrl,
        mrp: item.mrp,
        sellingPrice: item.sellingPrice,
        stockQty: item.stockQty,
      });
      return;
    }
    updateQty(item.id, delta);
  };

  const storeCategories = useMemo(() => {
    const ids = new Set<string>();
    for (const item of items) {
      if (item.categoryId) ids.add(item.categoryId);
    }
    return [...ids];
  }, [items]);

  const visibleItems = useMemo(() => {
    let list = items;
    if (selectedCategoryId !== 'all') {
      list = list.filter((i) => i.categoryId === selectedCategoryId);
    }
    if (!filterText.trim()) return list;
    const q = filterText.toLowerCase();
    return list.filter(
      (i) =>
        i.name?.en?.toLowerCase().includes(q) ||
        i.name?.kn?.toLowerCase().includes(q) ||
        i.searchTokens?.some((t) => t.toLowerCase().includes(q))
    );
  }, [items, filterText, selectedCategoryId]);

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

  const storeAvailability = useMemo(
    () => evaluateStoreAvailability(store, locale),
    [store, locale]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--hd-canvas)] pb-24" aria-busy="true">
        <div className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-5xl px-4 py-4">
            <div className="hd-skeleton h-14 rounded-2xl bg-slate-100" />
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
        <p className="text-sm font-semibold text-slate-700">
          {isKn ? 'ಅಂಗಡಿ ಕಂಡುಬಂದಿಲ್ಲ.' : 'Store not found.'}
        </p>
        <Link href={`/${locale}`} className="text-xs font-bold text-[#1E3A8A] underline">
          {isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to Market'}
        </Link>
      </div>
    );
  }

  if (!store.isApproved || store.isPausedForDues) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6 text-center">
        <p className="text-sm font-semibold text-slate-700">
          {isKn
            ? 'ಈ ಅಂಗಡಿ ಈಗ ಗ್ರಾಹಕರಿಗೆ ಲಭ್ಯವಿಲ್ಲ.'
            : 'This store is not currently available to shoppers.'}
        </p>
        <Link href={`/${locale}`} className="text-xs font-bold text-[#1E3A8A] underline">
          {isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to market'}
        </Link>
      </div>
    );
  }

  const activeTheme =
    store?.theme && store.theme.status === 'APPROVED' ? store.theme : DEFAULT_STORE_THEME;
  const themeAccent = activeTheme.accentHex || '#1E3A8A';
  const themeAccentFg = activeTheme.accentForegroundHex || '#FFFFFF';
  const themeLogo = activeTheme.logoUrl || store?.logoUrl || '';
  const themeCover = activeTheme.coverBannerUrl || store?.bannerUrl || '';

  return (
    <div className={`min-h-screen bg-[#F5F7FB] pb-32 ${getStoreFontClass(activeTheme.fontPreset)}`}>
      <header
        className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md"
        style={{ borderBottomColor: `${themeAccent}33` }}
      >
        <div className="mx-auto max-w-5xl space-y-3 px-4 py-4">
          <div className="flex items-center justify-between">
            <Link
              href={`/${locale}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold hover:underline"
              style={{ color: themeAccent }}
            >
              <ArrowLeft className="h-4 w-4" />
              {isKn ? 'ಎಲ್ಲಾ ಅಂಗಡಿಗಳು' : 'All Stores'}
            </Link>
            <LanguageSwitcher />
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {themeLogo && (
                <img
                  src={themeLogo}
                  alt={store.name.en}
                  className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-cover shadow-2xs"
                />
              )}
              <div>
                <h1 className="text-xl font-extrabold text-slate-900">
                  {isKn ? store.name.kn : store.name.en}
                </h1>
                <p className="text-xs text-slate-500">
                  {isKn ? store.name.en : store.name.kn} • {store.place?.addressLine}
                </p>
                {activeTheme.tagline && (
                  <p className="mt-0.5 text-xs font-semibold text-slate-700">{activeTheme.tagline}</p>
                )}
              </div>
            </div>

            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                storeAvailability.isOpen ? 'bg-[#10B981]/15 text-[#10B981]' : 'bg-red-100 text-red-700'
              }`}
            >
              {storeAvailability.isOpen
                ? isKn
                  ? 'ಈಗ ತೆರೆದಿದೆ'
                  : 'OPEN NOW'
                : isKn
                  ? 'ಮುಚ್ಚಿದೆ'
                  : 'CLOSED'}
            </span>
          </div>

          {!storeAvailability.isOpen && (
            <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                {isKn
                  ? `ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ (${storeAvailability.nextEventLabel || store.closedNote || 'ಶೀಘ್ರದಲ್ಲೇ ತೆರೆಯುತ್ತದೆ'}).`
                  : `This store is currently closed (${storeAvailability.nextEventLabel || store.closedNote || 'Check back soon'}). Ordering is paused.`}
              </span>
            </div>
          )}

          {/* 3-Way Fulfillment Summary Strip */}
          <div className="flex flex-wrap gap-2 pt-0.5 text-xs font-semibold">
            {store.hasOwnDelivery ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A]/10 px-3 py-1.5 text-[#1E3A8A]">
                <Truck className="h-3.5 w-3.5" />
                {isKn ? `ಡೆಲಿವರಿ: ₹${store.deliveryFee}` : `Store Delivery: ₹${store.deliveryFee}`}
                {store.freeDeliveryMinCart > 0 &&
                  (isKn
                    ? ` • ₹${store.freeDeliveryMinCart}+ ಉಚಿತ`
                    : ` • Free above ₹${store.freeDeliveryMinCart}`)}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B]/20 px-3 py-1.5 text-[#1E3A8A]">
                <Truck className="h-3.5 w-3.5" />
                {isKn ? 'ರನ್ನರ್ ಡೆಲಿವರಿ ಲಭ್ಯ' : 'HyloDirect Runner Delivery'}
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981]/15 px-3 py-1.5 text-[#10B981]">
              <ShoppingBag className="h-3.5 w-3.5" />
              {isKn
                ? `ಉಚಿತ ಪಿಕಪ್ (~${store.pickupPrepMinutes} ನಿ.)`
                : `Free Self-Pickup (~${store.pickupPrepMinutes} mins)`}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-slate-700">
              <Clock className="h-3.5 w-3.5" />
              {isKn ? `ಕನಿಷ್ಠ ಆರ್ಡರ್: ₹${store.minOrderValue}` : `Min Order: ₹${store.minOrderValue}`}
            </span>
          </div>

          {/* In-Store Search & Category Pills */}
          <div className="space-y-2 pt-1">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                value={filterText}
                onChange={(e) => updateFilter(e.target.value)}
                placeholder={
                  isKn ? 'ಈ ಅಂಗಡಿಯಲ್ಲಿ ಉತ್ಪನ್ನಗಳನ್ನು ಹುಡುಕಿ...' : 'Search items in this store...'
                }
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-3 pl-9 text-xs focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
              />
            </div>

            {storeCategories.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('all')}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    selectedCategoryId === 'all'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {isKn ? 'ಎಲ್ಲಾ' : 'All'} ({items.length})
                </button>
                {storeCategories.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => setSelectedCategoryId(cid)}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold capitalize transition ${
                      selectedCategoryId === cid
                        ? 'bg-[#1E3A8A] text-white'
                        : 'border border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {cid}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
        {(themeCover || activeTheme.story || activeTheme.highlightBadges.length > 0) && (
          <section
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
            style={
              activeTheme.layoutTemplate === 'featured_hero'
                ? { backgroundColor: activeTheme.softSurfaceHex || '#FFFFFF' }
                : undefined
            }
          >
            {themeCover && (
              <HyloShimmerImage
                src={themeCover}
                alt={`${store.name.en} cover`}
                className="aspect-[5/2] max-h-52 w-full"
                imgClassName="object-cover"
              />
            )}
            {(activeTheme.highlightBadges.length > 0 || activeTheme.story) && (
              <div className="space-y-2 p-3.5 sm:p-4">
                {activeTheme.highlightBadges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeTheme.highlightBadges.map((badge) => (
                      <span
                        key={badge}
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                        style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                )}
                {activeTheme.story && (
                  <p className="text-xs leading-relaxed text-slate-700">{activeTheme.story}</p>
                )}
              </div>
            )}
          </section>
        )}

        {banners.length > 0 && (
          <SellerBannersCarousel
            banners={banners}
            locale={locale}
            accentHex={themeAccent}
            accentForegroundHex={themeAccentFg}
          />
        )}

        {bundles.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {isKn ? 'ವಿಶೇಷ ಕಾಂಬೊ & ಬಂಡಲ್‌ಗಳು' : 'Combos & Value Kits'}
              </h2>
              <span className="text-xs font-bold text-slate-500">
                {bundles.length} {isKn ? 'ಕಾಂಬೊಗಳು' : 'bundles'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {bundles.map((bundle) => {
                const bQty = getItemQty(bundle.id);
                const stock = bundle.availableStock ?? 0;
                const canOrderBundle = storeAvailability.isOpen && stock > 0;
                const expanded = Boolean(expandedBundles[bundle.id]);
                const disc =
                  bundle.mrp > bundle.bundlePrice && bundle.mrp > 0
                    ? Math.round(((bundle.mrp - bundle.bundlePrice) / bundle.mrp) * 100)
                    : 0;
                return (
                  <div
                    id={`combo-${bundle.id}`}
                    key={bundle.id}
                    className="flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex items-start gap-3">
                      <HyloShimmerImage
                        src={bundle.imageUrl}
                        alt={bundle.name.en}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-100 bg-slate-50"
                        imgClassName="object-contain p-1"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                            style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                          >
                            COMBO · {bundle.constituents.length} items
                          </span>
                          {disc > 0 && (
                            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                              {disc}% OFF
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-sm font-extrabold text-slate-900">
                          {isKn ? bundle.name.kn : bundle.name.en}
                        </p>
                        {bundle.description && (
                          <p className="line-clamp-1 text-[11px] text-slate-600">{bundle.description}</p>
                        )}
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBundles((p) => ({ ...p, [bundle.id]: !p[bundle.id] }))
                        }
                        className="text-[11px] font-bold underline-offset-2 hover:underline"
                        style={{ color: themeAccent }}
                      >
                        {expanded
                          ? isKn
                            ? 'ವಿವರ ಮುಚ್ಚಿ'
                            : 'Hide bundle items'
                          : isKn
                            ? `${bundle.constituents.length} ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ`
                            : `Show ${bundle.constituents.length} included items`}
                      </button>
                      {expanded && (
                        <ul className="mt-1.5 space-y-0.5 rounded-xl bg-slate-50 p-2 text-[11px] text-slate-700">
                          {bundle.constituents.map((c) => (
                            <li key={c.storeItemId}>
                              • {c.qtyPerBundle}× {(isKn ? c.name.kn : c.name.en) || c.name.en} ({c.unit})
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-base font-extrabold tabular-nums" style={{ color: themeAccent }}>
                          ₹{bundle.bundlePrice}
                        </span>
                        {bundle.mrp > bundle.bundlePrice && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            ₹{bundle.mrp}
                          </span>
                        )}
                      </div>
                      {!canOrderBundle ? (
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                          {!storeAvailability.isOpen ? (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed') : isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of Stock'}
                        </span>
                      ) : bQty === 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            addItem({
                              storeItemId: bundle.id,
                              masterItemId: bundle.id,
                              storeId: store.id,
                              storeName: store.name,
                              cityId: store.cityId,
                              name: bundle.name,
                              unit: `Combo (${bundle.constituents.length} items)`,
                              imageUrl: bundle.imageUrl,
                              mrp: bundle.mrp,
                              sellingPrice: bundle.bundlePrice,
                              stockQty: stock,
                              isCombo: true,
                              bundleId: bundle.id,
                              bundleConstituents: bundle.constituents,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-2xs"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {isKn ? 'ಸೇರಿಸಿ' : 'Add Combo'}
                        </button>
                      ) : (
                        <div
                          className="inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <button
                            type="button"
                            onClick={() => updateQty(bundle.id, -1)}
                            aria-label="Decrease bundle quantity"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-4 text-center text-xs font-bold tabular-nums">{bQty}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(bundle.id, 1)}
                            aria-label="Increase bundle quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {visibleItems.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {isKn ? 'ಈ ಅಂಗಡಿಯಲ್ಲಿ ಇನ್ನೂ ಸಾಮಾನುಗಳಿಲ್ಲ.' : 'No items match your filter in this store.'}
          </p>
        ) : (
          <div
            className={
              activeTheme.layoutTemplate === 'compact_list'
                ? 'grid grid-cols-1 gap-2.5'
                : 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'
            }
          >
            {visibleItems.map((item) => {
              const qty = getItemQty(item.id);
              const canOrder =
                store.isApproved && !store.isPausedForDues && storeAvailability.isOpen && item.isAvailable;
              const discountPct =
                item.mrp > item.sellingPrice && item.mrp > 0
                  ? Math.round(((item.mrp - item.sellingPrice) / item.mrp) * 100)
                  : 0;

              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border bg-white p-3.5 shadow-2xs transition hover:border-[#F59E0B] ${
                    canOrder ? 'border-slate-200' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative shrink-0">
                      <img
                        src={item.imageUrl || '/assets/placeholders/products/default-product.svg'}
                        alt={item.name?.en || 'Product'}
                        className="h-16 w-16 rounded-xl border border-slate-100 bg-slate-50 object-contain p-1"
                        onError={(event) => {
                          event.currentTarget.src = '/assets/placeholders/products/default-product.svg';
                        }}
                      />
                      <WishlistButton
                        itemId={item.id}
                        locale={locale}
                        className="absolute -top-2 -left-2 h-7 w-7"
                      />
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/${locale}/store/${store.id}/product/${item.id}?returnTo=${encodeURIComponent(getStoreReturnPath())}`}
                        className="block truncate text-sm font-extrabold text-slate-900 hover:text-[#1E3A8A] hover:underline"
                      >
                        {isKn ? item.name?.kn : item.name?.en}
                      </Link>
                      <p className="truncate text-xs text-slate-500">
                        {isKn ? item.name?.en : item.name?.kn} • {item.unit}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-[#1E3A8A] tabular-nums">
                          ₹{item.sellingPrice}
                        </span>
                        {item.mrp > item.sellingPrice && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            ₹{item.mrp}
                          </span>
                        )}
                        {discountPct > 0 && (
                          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                            {discountPct}% OFF
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {!item.isAvailable ? (
                    <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">
                      {isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of Stock'}
                    </span>
                  ) : !storeAvailability.isOpen ? (
                    <span className="shrink-0 rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">
                      {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                    </span>
                  ) : qty === 0 ? (
                    <button
                      type="button"
                      onClick={() => updateItemQty(item, 1)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#F59E0B] px-3.5 py-2 text-xs font-extrabold text-[#1E3A8A] hover:bg-amber-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {isKn ? 'ಸೇರಿಸಿ' : 'Add'}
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
                      <span className="min-w-4 text-center text-xs font-bold tabular-nums">
                        {qty}
                      </span>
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
        <HyloTrustFooter locale={locale} variant="customer" className="mt-8" />
      </main>

      <StickyCartBar locale={locale} />
    </div>
  );
}
