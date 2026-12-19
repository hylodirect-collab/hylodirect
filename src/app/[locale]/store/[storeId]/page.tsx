'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  LayoutGrid,
  LayoutList,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { StoreProfile } from '@/types/catalog';
import { StoreItem } from '@/types/inventory';
import type { SellerOfferBanner, StoreBundle } from '@/types/phase4';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloCategorySkeleton, HyloProductListingSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { useCart } from '@/components/customer/CartProvider';
import { VoiceSearchButton } from '@/components/storefront/VoiceSearchButton';
import { StickyCartBar } from '@/components/storefront/StickyCartBar';
import { SellerBannersCarousel } from '@/components/storefront/SellerBannersCarousel';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import {
  formatStandardUnit,
  getLowStockBadge,
  shouldShowUnitLabel,
} from '@/lib/catalog/display-helpers';
import { DEFAULT_STORE_THEME, getStoreFontClass } from '@/lib/store/theme-guardrails';
import { getStoreCatalogueHeading, getVerticalMeta, resolveStoreVertical } from '@/lib/store/verticals';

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
  const [selectedVariantByGroup, setSelectedVariantByGroup] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const urlQuery = searchParams.get('q') || '';
  const [filterText, setFilterText] = useState(urlQuery);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const headerSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = headerSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setHeaderCollapsed(!entry.isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [store?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem('hylodirect:store_view_mode');
      if (saved === 'grid' || saved === 'list') {
        setViewMode(saved);
      }
    } catch {
      // ignore storage access errors
    }
  }, []);

  const handleChangeViewMode = (nextMode: 'list' | 'grid') => {
    setViewMode(nextMode);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('hylodirect:store_view_mode', nextMode);
      } catch {
        // ignore storage access errors
      }
    }
  };

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    const loadStorefront = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/v1/stores/${encodeURIComponent(storeId)}?limit=24`);
        if (res.ok) {
          const data = (await res.json()) as {
            store?: StoreProfile | null;
            items?: StoreItem[];
            bundles?: StoreBundle[];
            banners?: SellerOfferBanner[];
            nextCursor?: string | null;
            hasMore?: boolean;
          };
          if (!active) return;
          if (data.store) setStore(data.store);
          setItems(Array.isArray(data.items) ? data.items : []);
          setBundles(Array.isArray(data.bundles) ? data.bundles : []);
          setBanners(Array.isArray(data.banners) ? data.banners : []);
          setNextCursor(data.nextCursor || null);
          setHasMore(Boolean(data.hasMore));
        }
      } catch {
        // Keep graceful error/empty fallback
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadStorefront();
    return () => {
      active = false;
    };
  }, [storeId]);

  const loadMoreItems = async () => {
    if (!storeId || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(
        `/api/v1/stores/${encodeURIComponent(storeId)}?limit=24&cursor=${encodeURIComponent(nextCursor)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          items?: StoreItem[];
          nextCursor?: string | null;
          hasMore?: boolean;
        };
        setItems((prev) => {
          const seen = new Set(prev.map((i) => i.id));
          const fresh = (data.items || []).filter((i) => !seen.has(i.id));
          return [...prev, ...fresh];
        });
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
      }
    } finally {
      setLoadingMore(false);
    }
  };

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

  const menuGroups = useMemo(() => {
    let list = items;
    if (selectedCategoryId === '__bestsellers') {
      list = list.filter((i) => i.mrp > i.sellingPrice || i.isAvailable);
    } else if (selectedCategoryId === '__combos') {
      list = [];
    } else if (selectedCategoryId !== 'all') {
      list = list.filter((i) => i.categoryId === selectedCategoryId);
    }

    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase();
      list = list.filter(
        (i) =>
          i.name?.en?.toLowerCase().includes(q) ||
          i.name?.kn?.toLowerCase().includes(q) ||
          i.brand?.toLowerCase().includes(q) ||
          i.unit?.toLowerCase().includes(q) ||
          i.searchTokens?.some((t) => t.toLowerCase().includes(q))
      );
    }

    // Group store items sharing a variantGroupId into single menu rows with inline size/pack pills
    const grouped = new Map<string, StoreItem[]>();
    for (const item of list) {
      const groupKey = item.variantGroupId ? `vg:${item.variantGroupId}` : `item:${item.id}`;
      const existing = grouped.get(groupKey);
      if (existing) existing.push(item);
      else grouped.set(groupKey, [item]);
    }
    return Array.from(grouped.entries()).map(([groupKey, variants]) => ({
      groupKey,
      variants: [...variants].sort(
        (a, b) => Number(b.isAvailable) - Number(a.isAvailable) || a.sellingPrice - b.sellingPrice
      ),
    }));
  }, [items, filterText, selectedCategoryId]);

  const visibleBundles = useMemo(() => {
    if (selectedCategoryId !== 'all' && selectedCategoryId !== '__combos') return [];
    if (!filterText.trim()) return bundles;
    const q = filterText.trim().toLowerCase();
    return bundles.filter(
      (b) =>
        b.name.en.toLowerCase().includes(q) ||
        b.name.kn.toLowerCase().includes(q) ||
        (b.description || '').toLowerCase().includes(q)
    );
  }, [bundles, filterText, selectedCategoryId]);

  const updateFilter = (value: string) => {
    setFilterText(value);
    if (typeof window !== 'undefined') {
      const nextParams = new URLSearchParams(window.location.search);
      if (value.trim()) nextParams.set('q', value.trim());
      else nextParams.delete('q');
      const query = nextParams.toString();
      window.history.replaceState(
        window.history.state,
        '',
        `/${locale}/store/${encodeURIComponent(storeId)}${query ? `?${query}` : ''}`
      );
    }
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
  const verticalMeta = getVerticalMeta(
    resolveStoreVertical({
      id: store.id,
      name: store.name,
      phone: store.phone,
      cityId: store.cityId,
      pincodes: store.pincodes,
      isOpen: storeAvailability.isOpen,
      closedNote: store.closedNote,
      hasOwnDelivery: store.hasOwnDelivery,
      deliveryFee: store.deliveryFee,
      freeDeliveryMinCart: store.freeDeliveryMinCart,
      minOrderValue: store.minOrderValue,
      selfPickupEnabled: store.selfPickupEnabled,
      pickupPrepMinutes: store.pickupPrepMinutes,
      systemDeliveryEnabled: store.systemDeliveryEnabled,
      searchBoostWeight: store.searchBoostWeight,
      addressLine: store.place?.addressLine || '',
      landmark: store.place?.landmark || '',
      openingHours: store.place?.openingHours || '',
      storeCategory: store.storeCategory,
      topCategoryIds: storeCategories,
    })
  );
  const storeDisplayName = (isKn ? store.name.kn : store.name.en) || store.name.en;

  return (
    <div className={`hd-smart-bg min-h-screen pb-28 sm:pb-24 ${getStoreFontClass(activeTheme.fontPreset)}`}>
      {/* Store Identity & Delivery Terms Header (Scrolls away cleanly to maximize catalogue space) */}
      <header className="border-b border-slate-100 bg-white">
        <div className="mx-auto max-w-4xl space-y-2.5 px-3.5 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={`/${locale}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-extrabold hover:underline"
              style={{ color: themeAccent }}
            >
              <ArrowLeft className="h-4 w-4" />
              {isKn ? 'ಎಲ್ಲಾ ಮಳಿಗೆಗಳು' : 'All Stores'}
            </Link>
            <LanguageSwitcher compact />
          </div>

          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              {themeLogo && (
                <img
                  src={themeLogo}
                  alt={storeDisplayName}
                  className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-cover shadow-2xs"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${verticalMeta.accentBg} ${verticalMeta.accentText}`}
                  >
                    {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      storeAvailability.isOpen
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {storeAvailability.isOpen
                      ? isKn
                        ? `ತೆರೆದಿದೆ · ${storeAvailability.nextEventLabel || ''}`
                        : `Open · ${storeAvailability.nextEventLabel || 'Accepting orders'}`
                      : isKn
                        ? `ಮುಚ್ಚಿದೆ · ${storeAvailability.nextEventLabel || ''}`
                        : `Closed · ${storeAvailability.nextEventLabel || 'Opens soon'}`}
                  </span>
                </div>
                <h1 className="mt-1 truncate text-lg font-extrabold text-slate-950 sm:text-xl">
                  {storeDisplayName}
                </h1>
                <p className="truncate text-xs text-slate-600">
                  {activeTheme.tagline || store.place?.addressLine}
                </p>
              </div>
            </div>
          </div>

          {!storeAvailability.isOpen && (
            <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                {isKn
                  ? `ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ (${storeAvailability.nextEventLabel || store.closedNote || 'ಶೀಘ್ರದಲ್ಲೇ ತೆರೆಯುತ್ತದೆ'}).`
                  : `Currently closed (${storeAvailability.nextEventLabel || store.closedNote || 'Check back soon'}). Ordering is paused.`}
              </span>
            </div>
          )}

          {/* Compact Pickup / Delivery Terms */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700">
            {store.hasOwnDelivery ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[#1E3A8A]">
                <Truck className="h-3.5 w-3.5" />
                {store.freeDeliveryMinCart > 0
                  ? isKn
                    ? `₹${store.freeDeliveryMinCart}+ ಉಚಿತ ಡೆಲಿವರಿ`
                    : `Free delivery ₹${store.freeDeliveryMinCart}+`
                  : isKn
                    ? `ಡೆಲಿವರಿ ₹${store.deliveryFee}`
                    : `Delivery ₹${store.deliveryFee}`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-amber-900">
                <Truck className="h-3.5 w-3.5" />
                {isKn ? 'ರನ್ನರ್ ಡೆಲಿವರಿ' : 'Runner Delivery'}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-800">
              <ShoppingBag className="h-3.5 w-3.5" />
              {isKn
                ? `ಉಚಿತ ಪಿಕಪ್ ~${store.pickupPrepMinutes} ನಿ.`
                : `~${store.pickupPrepMinutes}m free pickup`}
            </span>
            {store.minOrderValue > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                <Clock className="h-3.5 w-3.5" />
                {isKn ? `ಕನಿಷ್ಠ ₹${store.minOrderValue}` : `Min ₹${store.minOrderValue}`}
              </span>
            )}
          </div>
        </div>
      </header>

      <div ref={headerSentinelRef} aria-hidden="true" className="h-px w-full" />

      {/* Sticky Search Bar + Category Pills (Stays pinned when store details collapse) */}
      <div
        className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md shadow-2xs"
        style={{ borderBottomColor: `${themeAccent}33` }}
      >
        <div className="mx-auto max-w-4xl space-y-2 px-3.5 py-2 sm:px-6">
          {headerCollapsed && (
            <div className="flex items-center justify-between gap-2 motion-safe:transition-opacity">
              <div className="flex min-w-0 items-center gap-2">
                <Link
                  href={`/${locale}`}
                  aria-label={isKn ? 'ಎಲ್ಲಾ ಮಳಿಗೆಗಳು' : 'All Stores'}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#1E3A8A] hover:bg-slate-200"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Link>
                <span className="truncate text-xs font-extrabold text-slate-950">
                  {storeDisplayName}
                </span>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  storeAvailability.isOpen
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {storeAvailability.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
              </span>
            </div>
          )}

          {/* Sticky In-Store Search & Category Jump Bar */}
          <div className="space-y-2">
            <div className="hd-search-glow">
              <div className="relative rounded-[0.95rem] bg-white">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={filterText}
                  onChange={(e) => updateFilter(e.target.value)}
                  placeholder={
                    isKn
                      ? `${storeDisplayName} ನಲ್ಲಿ ಹುಡುಕಿ...`
                      : `Search in ${storeDisplayName}...`
                  }
                  aria-label={isKn ? `${storeDisplayName} ನಲ್ಲಿ ಹುಡುಕಿ` : `Search in ${storeDisplayName}`}
                  className="min-h-[44px] w-full rounded-[0.95rem] border border-slate-200 bg-slate-50/80 py-2 pr-20 pl-9 text-xs text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                />
                <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5">
                  {filterText && (
                    <button
                      type="button"
                      onClick={() => updateFilter('')}
                      aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear store search'}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <VoiceSearchButton
                    locale={locale}
                    onTranscript={(text) => updateFilter(text)}
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                  selectedCategoryId === 'all'
                    ? 'shadow-2xs'
                    : 'border border-slate-200 bg-white text-slate-700'
                }`}
                style={
                  selectedCategoryId === 'all'
                    ? { backgroundColor: themeAccent, color: themeAccentFg }
                    : undefined
                }
              >
                {isKn ? 'ಎಲ್ಲಾ' : 'All'} ({items.length})
              </button>
              {items.some((i) => i.mrp > i.sellingPrice) && (
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('__bestsellers')}
                  className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                    selectedCategoryId === '__bestsellers'
                      ? 'shadow-2xs'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                  style={
                    selectedCategoryId === '__bestsellers'
                      ? { backgroundColor: themeAccent, color: themeAccentFg }
                      : undefined
                  }
                >
                  {isKn ? 'ಜನಪ್ರಿಯ' : 'Bestsellers'}
                </button>
              )}
              {bundles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('__combos')}
                  className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                    selectedCategoryId === '__combos'
                      ? 'shadow-2xs'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                  style={
                    selectedCategoryId === '__combos'
                      ? { backgroundColor: themeAccent, color: themeAccentFg }
                      : undefined
                  }
                >
                  {isKn ? 'ಕಾಂಬೊಗಳು' : 'Combos & Bundles'} ({bundles.length})
                </button>
              )}
              {storeCategories.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => setSelectedCategoryId(cid)}
                  className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold capitalize transition ${
                    selectedCategoryId === cid
                      ? 'shadow-2xs'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                  style={
                    selectedCategoryId === cid
                      ? { backgroundColor: themeAccent, color: themeAccentFg }
                      : undefined
                  }
                >
                  {cid.replace(/[-_]/g, ' ')}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-4xl space-y-5 p-3.5 sm:p-6">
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

        {visibleBundles.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-base font-extrabold text-slate-950">
                <Sparkles className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                {isKn ? 'ವಿಶೇಷ ಕಾಂಬೊ & ಬಂಡಲ್‌ಗಳು' : 'Combos & Value Bundles'}
              </h2>
              <span className="text-xs font-bold text-slate-500">
                {visibleBundles.length} {isKn ? 'ಕಾಂಬೊಗಳು' : 'combos'}
              </span>
            </div>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
              {visibleBundles.map((bundle) => {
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
                    className={`flex items-start justify-between gap-3.5 p-4 ${
                      canOrderBundle ? '' : 'opacity-65'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                          Combo · {bundle.constituents.length} items
                        </span>
                        {disc > 0 && (
                          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                            {disc}% OFF
                          </span>
                        )}
                      </div>

                      <h3 className="line-clamp-2 text-sm font-extrabold text-slate-950 sm:text-base">
                        {(isKn ? bundle.name.kn : bundle.name.en) || bundle.name.en}
                      </h3>

                      {bundle.description && (
                        <p className="line-clamp-2 text-xs text-slate-600">{bundle.description}</p>
                      )}

                      <div className="flex items-baseline gap-2">
                        <span className="text-base font-extrabold tabular-nums" style={{ color: themeAccent }}>
                          ₹{bundle.bundlePrice}
                        </span>
                        {bundle.mrp > bundle.bundlePrice && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            ₹{bundle.mrp}
                          </span>
                        )}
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
                              : 'Hide included items'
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
                    </div>

                    <div className="flex w-24 shrink-0 flex-col items-center gap-2">
                      <HyloShimmerImage
                        src={bundle.imageUrl}
                        alt={bundle.name.en}
                        className="h-24 w-24 rounded-2xl border border-slate-100 bg-slate-50"
                        imgClassName="object-contain p-1.5"
                      />
                      {!canOrderBundle ? (
                        <span className="w-full rounded-xl bg-slate-100 py-2 text-center text-[11px] font-bold text-slate-600">
                          {!storeAvailability.isOpen ? (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed') : isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of stock'}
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
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-xl text-xs font-extrabold shadow-xs active:scale-95"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {isKn ? 'ಸೇರಿಸಿ' : 'Add'}
                        </button>
                      ) : (
                        <div
                          className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 shadow-xs"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <button
                            type="button"
                            onClick={() => updateQty(bundle.id, -1)}
                            aria-label="Decrease bundle quantity"
                            className="flex h-9 w-7 items-center justify-center"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="text-xs font-extrabold tabular-nums">{bQty}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(bundle.id, 1)}
                            aria-label="Increase bundle quantity"
                            className="flex h-9 w-7 items-center justify-center"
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

        {/* Store-Type Aware Menu / Catalogue Section */}
        {menuGroups.length === 0 && visibleBundles.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {isKn ? 'ಈ ಅಂಗಡಿಯಲ್ಲಿ ಹೊಂದಿಕೆಯಾಗುವ ಉತ್ಪನ್ನಗಳಿಲ್ಲ.' : 'No items match your filter in this store.'}
          </p>
        ) : menuGroups.length > 0 && (
          <section aria-label={getStoreCatalogueHeading({ storeCategory: store.storeCategory, name: store.name, topCategoryIds: storeCategories }, locale)} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="truncate text-base font-extrabold text-slate-950">
                  {getStoreCatalogueHeading(
                    { storeCategory: store.storeCategory, name: store.name, topCategoryIds: storeCategories },
                    locale
                  )}
                </h2>
                <span className="shrink-0 text-xs font-bold text-slate-500 tabular-nums">
                  ({menuGroups.length})
                </span>
              </div>

              {/* SSR-Safe List | Grid View Toggle */}
              <div
                role="group"
                aria-label={isKn ? 'ಪಟ್ಟಿ ಅಥವಾ ಗ್ರಿಡ್ ನೋಟ' : 'Switch product view'}
                className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-white p-0.5 shadow-2xs"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => handleChangeViewMode('list')}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-[11px] font-extrabold transition ${
                    viewMode === 'list'
                      ? 'bg-[#1E3A8A] text-[#F59E0B]'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isKn ? 'ಪಟ್ಟಿ' : 'List'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => handleChangeViewMode('grid')}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-[11px] font-extrabold transition ${
                    viewMode === 'grid'
                      ? 'bg-[#1E3A8A] text-[#F59E0B]'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isKn ? 'ಗ್ರಿಡ್' : 'Grid'}</span>
                </button>
              </div>
            </div>

            {viewMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
                {menuGroups.map(({ groupKey, variants }) => {
                  const selectedId = selectedVariantByGroup[groupKey];
                  const activeItem = variants.find((v) => v.id === selectedId) || variants[0];
                  const qty = getItemQty(activeItem.id);
                  const stockOut =
                    !activeItem.isAvailable ||
                    (typeof activeItem.stockQty === 'number' && activeItem.stockQty <= 0);
                  const canOrder = storeAvailability.isOpen && !stockOut;
                  const discountPct =
                    activeItem.mrp > activeItem.sellingPrice && activeItem.mrp > 0
                      ? Math.round(((activeItem.mrp - activeItem.sellingPrice) / activeItem.mrp) * 100)
                      : 0;
                  const itemName = (isKn ? activeItem.name?.kn : activeItem.name?.en) || activeItem.name?.en;
                  const formattedUnit = formatStandardUnit(activeItem.unit);
                  const stockBadge = getLowStockBadge(activeItem.stockQty, !stockOut, locale);

                  return (
                    <div
                      key={groupKey}
                      className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs transition hover:border-[#1E3A8A]/40 ${
                        stockOut ? 'opacity-70' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-2">
                        <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
                          <Link
                            href={`/${locale}/store/${store.id}/product/${activeItem.id}?returnTo=${encodeURIComponent(getStoreReturnPath())}`}
                            className="block h-full w-full"
                          >
                            <HyloShimmerImage
                              src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                              fallbackSrc="/assets/placeholders/products/default-product.svg"
                              alt={itemName || 'Product'}
                              className="h-full w-full"
                              imgClassName="object-contain p-2"
                            />
                          </Link>
                          <WishlistButton
                            itemId={activeItem.id}
                            locale={locale}
                            className="absolute top-1.5 right-1.5 h-8 w-8 bg-white/95"
                          />
                          {discountPct > 0 && (
                            <span className="absolute top-1.5 left-1.5 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow-2xs">
                              {discountPct}% OFF
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <Link
                            href={`/${locale}/store/${store.id}/product/${activeItem.id}?returnTo=${encodeURIComponent(getStoreReturnPath())}`}
                            className="line-clamp-2 min-h-[2.25rem] text-xs font-extrabold leading-snug text-slate-950 hover:text-[#1E3A8A] hover:underline"
                          >
                            {itemName}
                          </Link>

                          <div className="flex flex-wrap items-center gap-1">
                            {variants.length > 1 ? (
                              variants.length <= 3 ? (
                                <div
                                  role="radiogroup"
                                  aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆ' : 'Choose variant'}
                                  className="flex flex-wrap gap-1"
                                >
                                  {variants.map((v) => {
                                    const active = v.id === activeItem.id;
                                    const label = formatStandardUnit(
                                      (isKn ? v.variantLabel?.kn : v.variantLabel?.en) || v.unit
                                    );
                                    return (
                                      <button
                                        key={v.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        onClick={() =>
                                          setSelectedVariantByGroup((prev) => ({
                                            ...prev,
                                            [groupKey]: v.id,
                                          }))
                                        }
                                        className={`min-h-7 rounded-md border px-1.5 text-[10px] font-extrabold transition ${
                                          active
                                            ? 'shadow-2xs'
                                            : 'border-slate-200 bg-slate-50 text-slate-700'
                                        }`}
                                        style={
                                          active
                                            ? {
                                                backgroundColor: themeAccent,
                                                borderColor: themeAccent,
                                                color: themeAccentFg,
                                              }
                                            : undefined
                                        }
                                      >
                                        {label}
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <select
                                  aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆ' : 'Select pack size'}
                                  value={activeItem.id}
                                  onChange={(e) =>
                                    setSelectedVariantByGroup((prev) => ({
                                      ...prev,
                                      [groupKey]: e.target.value,
                                    }))
                                  }
                                  className="min-h-7 w-full rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-extrabold text-[#1E3A8A]"
                                >
                                  {variants.map((v) => {
                                    const label = formatStandardUnit(
                                      (isKn ? v.variantLabel?.kn : v.variantLabel?.en) || v.unit
                                    );
                                    return (
                                      <option key={v.id} value={v.id}>
                                        {label} · ₹{v.sellingPrice}
                                      </option>
                                    );
                                  })}
                                </select>
                              )
                            ) : (
                              formattedUnit && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                  {formattedUnit}
                                </span>
                              )
                            )}

                            {stockBadge && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums ${
                                  stockBadge.tone === 'out'
                                    ? 'bg-rose-50 text-rose-700'
                                    : stockBadge.tone === 'critical'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {stockBadge.text}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-sm font-extrabold tabular-nums" style={{ color: themeAccent }}>
                            ₹{activeItem.sellingPrice}
                          </span>
                          {activeItem.mrp > activeItem.sellingPrice && (
                            <span className="text-[11px] text-slate-400 line-through tabular-nums">
                              ₹{activeItem.mrp}
                            </span>
                          )}
                        </div>

                        {stockOut ? (
                          <button
                            type="button"
                            disabled
                            className="min-h-11 w-full cursor-not-allowed rounded-xl bg-rose-50 py-2 text-center text-[11px] font-bold text-rose-700 opacity-85"
                          >
                            {isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of stock'}
                          </button>
                        ) : !storeAvailability.isOpen ? (
                          <span className="flex min-h-11 w-full items-center justify-center rounded-xl bg-rose-50 text-[11px] font-bold text-rose-700">
                            {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                          </span>
                        ) : qty === 0 ? (
                          <button
                            type="button"
                            disabled={!canOrder}
                            onClick={() => updateItemQty(activeItem, 1)}
                            className="inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-xl border border-[#1E3A8A]/20 text-xs font-extrabold shadow-xs transition active:scale-95"
                            style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {isKn ? 'ಸೇರಿಸಿ' : 'Add'}
                          </button>
                        ) : (
                          <div
                            className="inline-flex min-h-11 w-full items-center justify-between rounded-xl px-2 shadow-xs"
                            style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                          >
                            <button
                              type="button"
                              onClick={() => updateItemQty(activeItem, -1)}
                              aria-label="Decrease quantity"
                              className="flex h-9 w-8 items-center justify-center"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="text-xs font-extrabold tabular-nums">{qty}</span>
                            <button
                              type="button"
                              onClick={() => updateItemQty(activeItem, 1)}
                              aria-label="Increase quantity"
                              className="flex h-9 w-8 items-center justify-center"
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
            ) : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
              {menuGroups.map(({ groupKey, variants }) => {
                const selectedId = selectedVariantByGroup[groupKey];
                const activeItem = variants.find((v) => v.id === selectedId) || variants[0];
                const qty = getItemQty(activeItem.id);
                const stockOut =
                  !activeItem.isAvailable ||
                  (typeof activeItem.stockQty === 'number' && activeItem.stockQty <= 0);
                const canOrder =
                  store.isApproved && !store.isPausedForDues && storeAvailability.isOpen && !stockOut;
                const discountPct =
                  activeItem.mrp > activeItem.sellingPrice && activeItem.mrp > 0
                    ? Math.round(((activeItem.mrp - activeItem.sellingPrice) / activeItem.mrp) * 100)
                    : 0;
                const itemName = (isKn ? activeItem.name?.kn : activeItem.name?.en) || activeItem.name?.en;
                const formattedUnit = formatStandardUnit(activeItem.unit);
                const showStandaloneUnit =
                  variants.length <= 1 && shouldShowUnitLabel(itemName, formattedUnit);
                const stockBadge = getLowStockBadge(
                  activeItem.stockQty,
                  !stockOut,
                  locale
                );

                return (
                  <div
                    key={groupKey}
                    className={`flex items-start justify-between gap-3.5 p-4 transition hover:bg-slate-50/50 ${
                      stockOut ? 'opacity-65' : ''
                    }`}
                  >
                    {/* Left Side: Title (2 lines max), concise pack/desc, discount badge, price + MRP, inline variant pills */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Link
                        href={`/${locale}/store/${store.id}/product/${activeItem.id}?returnTo=${encodeURIComponent(getStoreReturnPath())}`}
                        className="line-clamp-2 text-sm font-extrabold leading-snug text-slate-950 hover:text-[#1E3A8A] hover:underline sm:text-base"
                      >
                        {itemName}
                      </Link>

                      {(activeItem.description || showStandaloneUnit) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {showStandaloneUnit && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                              {formattedUnit}
                            </span>
                          )}
                          {activeItem.description && (
                            <p className="line-clamp-2 text-xs text-slate-600">
                              {activeItem.description}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-base font-extrabold tabular-nums" style={{ color: themeAccent }}>
                          ₹{activeItem.sellingPrice}
                        </span>
                        {activeItem.mrp > activeItem.sellingPrice && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            ₹{activeItem.mrp}
                          </span>
                        )}
                        {discountPct > 0 && (
                          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                            {discountPct}% OFF
                          </span>
                        )}
                        {stockBadge && (
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                              stockBadge.tone === 'out'
                                ? 'bg-rose-50 text-rose-700'
                                : stockBadge.tone === 'critical'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {stockBadge.text}
                          </span>
                        )}
                      </div>

                      {variants.length > 1 && (
                        <div
                          role="radiogroup"
                          aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆ' : 'Choose variant'}
                          className="flex flex-wrap gap-1.5 pt-1"
                        >
                          {variants.map((v) => {
                            const active = v.id === activeItem.id;
                            const label = formatStandardUnit(
                              (isKn ? v.variantLabel?.kn : v.variantLabel?.en) || v.unit
                            );
                            return (
                              <button
                                key={v.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() =>
                                  setSelectedVariantByGroup((prev) => ({
                                    ...prev,
                                    [groupKey]: v.id,
                                  }))
                                }
                                className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-extrabold transition ${
                                  active
                                    ? 'shadow-2xs'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                                }`}
                                style={
                                  active
                                    ? {
                                        backgroundColor: themeAccent,
                                        borderColor: themeAccent,
                                        color: themeAccentFg,
                                      }
                                    : undefined
                                }
                              >
                                {label} · ₹{v.sellingPrice}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right Side: Crisp square thumbnail + anchored + Add / - 1 + stepper */}
                    <div className="relative flex w-24 shrink-0 flex-col items-center gap-2">
                      <div className="relative h-24 w-24">
                        <img
                          src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                          alt={itemName || 'Product'}
                          className="h-24 w-24 rounded-2xl border border-slate-100 bg-slate-50 object-contain p-1.5"
                          onError={(event) => {
                            event.currentTarget.src = '/assets/placeholders/products/default-product.svg';
                          }}
                        />
                        <WishlistButton
                          itemId={activeItem.id}
                          locale={locale}
                          className="absolute -top-2 -right-2 h-8 w-8 bg-white/95"
                        />
                      </div>

                      {stockOut ? (
                        <button
                          type="button"
                          disabled
                          className="w-full cursor-not-allowed rounded-xl bg-rose-50 py-2 text-center text-[11px] font-bold text-rose-700 opacity-85"
                        >
                          {isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of stock'}
                        </button>
                      ) : !storeAvailability.isOpen ? (
                        <span className="w-full rounded-xl bg-rose-50 py-2 text-center text-[11px] font-bold text-rose-700">
                          {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          disabled={!canOrder}
                          onClick={() => updateItemQty(activeItem, 1)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-xl border border-[#1E3A8A]/20 text-xs font-extrabold shadow-xs transition active:scale-95"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {isKn ? 'ಸೇರಿಸಿ' : 'Add'}
                        </button>
                      ) : (
                        <div
                          className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 shadow-xs"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <button
                            type="button"
                            onClick={() => updateItemQty(activeItem, -1)}
                            aria-label="Decrease quantity"
                            className="flex h-9 w-7 items-center justify-center"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="text-xs font-extrabold tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateItemQty(activeItem, 1)}
                            aria-label="Increase quantity"
                            className="flex h-9 w-7 items-center justify-center"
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
            )}
            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMoreItems()}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white text-xs font-extrabold text-[#1E3A8A] shadow-2xs hover:bg-slate-50 disabled:opacity-50"
              >
                {loadingMore
                  ? isKn
                    ? 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...'
                    : 'Loading more items...'
                  : isKn
                    ? 'ಇನ್ನಷ್ಟು ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ'
                    : 'Load more items'}
              </button>
            )}
          </section>
        )}
        <HyloTrustFooter locale={locale} variant="customer" className="mt-8" />
      </main>

      <StickyCartBar locale={locale} hasBottomDock={false} />
    </div>
  );
}
