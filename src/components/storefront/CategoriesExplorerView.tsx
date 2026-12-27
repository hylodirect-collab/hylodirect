'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  ChevronRight,
  LayoutGrid,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Tag,
  X,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { useCart } from '@/components/customer/CartProvider';
import { GlowSection } from '@/components/common/GlowSystem';
import { HyloProductListingSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { DiscoveryProductCard } from '@/components/storefront/DiscoveryProductCard';
import { QuickProductPreviewModal } from '@/components/storefront/QuickProductPreviewModal';
import { getSwrCache, setSwrCache } from '@/lib/cache/client-swr-cache';
import { DEFAULT_CATEGORY_PLACEHOLDER } from '@/lib/media/product-images';
import type { CategoryConfig } from '@/types/admin';
import type { CatalogSearchItem } from '@/types/inventory';

type CategoryWithCount = CategoryConfig & { itemCount?: number };
type SortMode = 'relevance' | 'discount' | 'price_asc' | 'price_desc';

export interface CategoriesApiResponse {
  cityId: string;
  categories: CategoryWithCount[];
  activeCategory: CategoryWithCount | null;
  items: CatalogSearchItem[];
  totalCount: number;
  nextCursor: string | null;
  hasMore: boolean;
  storesCount: number;
}

export function CategoriesExplorerView({
  initialSlug = 'all',
  initialData = null,
}: {
  initialSlug?: string;
  initialData?: CategoriesApiResponse | null;
}) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const { user } = useAuthSession();
  const { config } = usePublicConfig();
  const { totalCount: cartCount, subtotal: cartSubtotal } = useCart();

  const [cityId, setCityId] = useState(initialData?.cityId || 'shiggaon');
  const [sort, setSort] = useState<SortMode>('relevance');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [onlyOpenStores, setOnlyOpenStores] = useState(false);
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);

  const [categories, setCategories] = useState<CategoryWithCount[]>(
    () => initialData?.categories || []
  );
  const [activeCategory, setActiveCategory] = useState<CategoryWithCount | null>(
    () => initialData?.activeCategory || null
  );
  const [items, setItems] = useState<CatalogSearchItem[]>(() => initialData?.items || []);
  const [totalCount, setTotalCount] = useState<number>(() => initialData?.totalCount || 0);
  const [nextCursor, setNextCursor] = useState<string | null>(() => initialData?.nextCursor || null);
  const [hasMore, setHasMore] = useState<boolean>(() => Boolean(initialData?.hasMore));
  const [storesCount, setStoresCount] = useState<number>(() => initialData?.storesCount || 0);

  const [loading, setLoading] = useState(!initialData);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<CatalogSearchItem | null>(null);

  const slug = (initialSlug || 'all').trim().toLowerCase();

  useEffect(() => {
    if (initialData) {
      setSwrCache(`cats:${initialData.cityId}:${slug}:relevance:`, initialData);
    }
  }, [initialData, slug]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    fetch('/api/v1/storefront/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'category_browse' }),
      keepalive: true,
    }).catch(() => undefined);
  }, [slug]);

  const fetchCategoryPage = useCallback(
    async (cursor?: string | null, append = false) => {
      const cacheKey = `cats:${cityId}:${slug}:${sort}:${debouncedSearch}`;
      if (!append && !cursor) {
        const cached = getSwrCache<CategoriesApiResponse>(cacheKey);
        if (cached.data) {
          setCategories(cached.data.categories || []);
          setActiveCategory(cached.data.activeCategory || null);
          setTotalCount(cached.data.totalCount || 0);
          setNextCursor(cached.data.nextCursor || null);
          setHasMore(Boolean(cached.data.hasMore));
          setStoresCount(cached.data.storesCount || 0);
          setItems(cached.data.items || []);
          setLoading(false);
          if (!cached.isStale) return;
        }
      }

      if (append) setLoadingMore(true);
      else if (items.length === 0) setLoading(true);
      setErrorMsg(null);
      try {
        const qs = new URLSearchParams({
          cityId,
          slug,
          sort,
          limit: '24',
        });
        if (debouncedSearch) qs.set('search', debouncedSearch);
        if (cursor) qs.set('cursor', cursor);

        const res = await fetch(`/api/v1/catalog/categories?${qs.toString()}`);
        const data = (await res.json()) as CategoriesApiResponse & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not load categories.');

        setCategories(data.categories || []);
        setActiveCategory(data.activeCategory || null);
        setTotalCount(data.totalCount || 0);
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
        setStoresCount(data.storesCount || 0);
        setItems((prev) => {
          if (!append) return data.items || [];
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...(data.items || []).filter((i) => !seen.has(i.id))];
        });

        if (!append && !cursor) {
          setSwrCache(cacheKey, data);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load category items.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [cityId, slug, sort, debouncedSearch, items.length]
  );

  useEffect(() => {
    const isInitialDefault =
      Boolean(initialData) &&
      cityId === (initialData?.cityId || 'shiggaon') &&
      sort === 'relevance' &&
      debouncedSearch === '';
    if (isInitialDefault) return;

    const id = window.setTimeout(() => {
      void fetchCategoryPage(null, false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [fetchCategoryPage, initialData, cityId, sort, debouncedSearch]);

  const returnTo = slug === 'all' ? `/${locale}/categories` : `/${locale}/categories/${encodeURIComponent(slug)}`;
  const activeTitle =
    slug === 'all'
      ? isKn
        ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು ಮತ್ತು ಉತ್ಪನ್ನಗಳು'
        : 'All Categories & Items'
      : (isKn ? activeCategory?.name?.kn : activeCategory?.name?.en) ||
        activeCategory?.name?.en ||
        slug;

  const citiesList = Object.values(config.cities || {}).filter((c) => c.isActive);

  const navigateToCategory = (nextSlug: string) => {
    setFilterSheetOpen(false);
    if (nextSlug === 'all') {
      router.push(`/${locale}/categories`);
    } else {
      router.push(`/${locale}/categories/${encodeURIComponent(nextSlug)}`);
    }
  };

  const displayedItems = useMemo(() => {
    return items.filter((item) => {
      if (onlyInStock && item.inStock === false) return false;
      if (onlyOpenStores && !item.storeIsOpen) return false;
      if (onlyDiscounted && !(item.discountPercent > 0)) return false;
      return true;
    });
  }, [items, onlyInStock, onlyOpenStores, onlyDiscounted]);

  const activeFilterCount =
    Number(onlyInStock) + Number(onlyOpenStores) + Number(onlyDiscounted) + Number(slug !== 'all');

  const sortLabels: Record<SortMode, { en: string; kn: string }> = {
    relevance: { en: 'Popular', kn: 'ಜನಪ್ರಿಯ' },
    discount: { en: 'Discount', kn: 'ರಿಯಾಯಿತಿ' },
    price_asc: { en: 'Price ↑', kn: 'ಕಡಿಮೆ ಬೆಲೆ' },
    price_desc: { en: 'Price ↓', kn: 'ಹೆಚ್ಚು ಬೆಲೆ' },
  };

  const resultDisplayCount =
    onlyInStock || onlyOpenStores || onlyDiscounted ? displayedItems.length : totalCount;

  return (
    <div className="hd-smart-bg min-h-screen w-full max-w-full overflow-x-clip pb-28 text-slate-900 dark:text-slate-100 sm:pb-14">
      {/* Slim Sticky Header + Collapsible Category Pills + Single Sort/Filter Action Row */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 sm:h-14 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={`/${locale}`}
              prefetch
              aria-label={isKn ? 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ' : 'Back to home'}
              className="hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{isKn ? 'ಮುಖಪುಟ' : 'Home'}</span>
            </Link>
            <h1 className="truncate text-sm font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-base">
              {slug === 'all' ? (isKn ? 'ವರ್ಗಗಳು' : 'Categories') : activeTitle}
            </h1>
          </div>

          <div className="relative hidden h-10 flex-1 items-center rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 shadow-2xs transition-colors focus-within:border-[#1E3A8A]/60 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:ring-2 focus-within:ring-[#1E3A8A]/10 md:flex md:max-w-md">
            <Search
              className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ...' : 'Search items across categories...'}
              aria-label={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ' : 'Search items across categories'}
              className="h-full min-w-0 flex-1 border-0 bg-transparent pr-2 pl-2 text-xs font-medium text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
            />
            {searchInput && (
              <button
                type="button"
                aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                onClick={() => setSearchInput('')}
                className="mr-1.5 shrink-0 rounded-full p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              aria-label={isKn ? 'ಹುಡುಕಿ' : 'Toggle search'}
              aria-expanded={mobileSearchOpen}
              className={`hd-hit-expand inline-flex h-8 w-8 items-center justify-center rounded-full border transition md:hidden ${
                mobileSearchOpen || searchInput
                  ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <Link
              href={`/${locale}/stores`}
              prefetch
              className="hidden min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 md:inline-flex"
            >
              <Store className="h-3.5 w-3.5 text-[#F59E0B]" />
              <span>{isKn ? 'ಅಂಗಡಿಗಳು' : 'All Stores'}</span>
            </Link>
            <Link
              href={`/${locale}/cart`}
              aria-label={isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
              className="hidden min-h-9 items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3 text-xs font-extrabold text-[#14295F] sm:inline-flex"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {cartCount > 0 ? `${cartCount} · ₹${cartSubtotal}` : isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
              </span>
            </Link>
            <LanguageSwitcher compact />
          </div>
        </div>

        {/* Expandable Mobile Search Bar */}
        {(mobileSearchOpen || searchInput) && (
          <div className="mx-auto max-w-6xl px-3 pb-2 md:hidden">
            <div className="flex h-11 w-full items-center rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 shadow-sm transition-colors focus-within:border-[#1E3A8A]/60 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:ring-2 focus-within:ring-[#1E3A8A]/10">
              <Search
                className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                autoFocus={mobileSearchOpen}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ...' : 'Search items across categories...'}
                aria-label={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ' : 'Search items across categories'}
                className="h-full min-w-0 flex-1 border-0 bg-transparent pr-2 pl-2 text-base font-medium text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 sm:text-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                  onClick={() => setSearchInput('')}
                  className="mr-1.5 shrink-0 rounded-full p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Slim Horizontal Category Icon Pills (Mobile/Tablet) */}
        <div className="border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 lg:hidden">
          <div className="mx-auto flex max-w-6xl gap-1.5 overflow-x-auto px-3 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => navigateToCategory('all')}
              aria-current={slug === 'all' ? 'page' : undefined}
              className={`hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-extrabold transition ${
                slug === 'all'
                  ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-[#F59E0B]'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300'
              }`}
            >
              <LayoutGrid className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{isKn ? 'ಎಲ್ಲಾ' : 'All'}</span>
            </button>
            {categories.map((cat) => {
              const active = cat.id.toLowerCase() === slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigateToCategory(cat.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-extrabold transition ${
                    active
                      ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-[#F59E0B]'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span>{(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en}</span>
                  {typeof cat.itemCount === 'number' && (
                    <span className={`text-[10px] tabular-nums ${active ? 'text-white/80' : 'text-slate-400'}`}>
                      {cat.itemCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Single Clean Action Row: Sort Pill + Filters Pill (w/ count badge) + Compact Result Count */}
        <div className="border-t border-slate-100 dark:border-slate-800 bg-[#F8FAFC]/95 dark:bg-slate-900/95">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSortSheetOpen(true)}
                className={`hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-extrabold transition ${
                  sort !== 'relevance'
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                }`}
              >
                <ArrowUpDown className="h-3 w-3 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                <span>{isKn ? sortLabels[sort].kn : sortLabels[sort].en}</span>
              </button>

              <button
                type="button"
                onClick={() => setFilterSheetOpen(true)}
                className={`hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-extrabold transition ${
                  activeFilterCount > 0
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                }`}
              >
                <SlidersHorizontal
                  className={`h-3 w-3 shrink-0 ${activeFilterCount > 0 ? 'text-[#F59E0B]' : 'text-[#1E3A8A] dark:text-blue-300'}`}
                  aria-hidden="true"
                />
                <span>{isKn ? 'ಫಿಲ್ಟರ್' : 'Filters'}</span>
                {activeFilterCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] font-extrabold text-[#14295F] tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {(onlyInStock || onlyOpenStores || onlyDiscounted) && (
                <button
                  type="button"
                  onClick={() => {
                    setOnlyInStock(false);
                    setOnlyOpenStores(false);
                    setOnlyDiscounted(false);
                  }}
                  className="whitespace-nowrap px-1.5 text-[11px] font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
                >
                  {isKn ? 'ತೆರವು' : 'Clear'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {citiesList.length > 1 && (
                <div className="hidden sm:block">
                  <BrandedSelectField
                    aria-label={isKn ? 'ಪಟ್ಟಣ ಆಯ್ಕೆಮಾಡಿ' : 'Select town'}
                    value={cityId}
                    onChange={setCityId}
                    title={isKn ? 'ಪಟ್ಟಣ ಆಯ್ಕೆಮಾಡಿ' : 'Select town'}
                    searchable
                    options={citiesList.map((city) => ({
                      value: city.id,
                      label: (isKn ? city.name.kn : city.name.en) || city.name.en,
                    }))}
                    className="h-8 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-bold text-slate-800 dark:text-slate-200"
                  />
                </div>
              )}
              <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {isKn
                  ? `${resultDisplayCount} ವಸ್ತುಗಳು`
                  : `${resultDisplayCount} ${resultDisplayCount === 1 ? 'item' : 'items'}`}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-2.5 px-2.5 pt-2 sm:px-6 sm:pt-3">
        {/* Desktop Breadcrumb Row */}
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 lg:flex">
          <Link href={`/${locale}`} className="hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline">
            {isKn ? 'ಮುಖಪುಟ' : 'Home'}
          </Link>
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
          <Link
            href={`/${locale}/categories`}
            className={slug === 'all' ? 'font-bold text-[#1E3A8A] dark:text-blue-300' : 'hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline'}
          >
            {isKn ? 'ವರ್ಗಗಳು' : 'Categories'}
          </Link>
          {slug !== 'all' && (
            <>
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
              <span aria-current="page" className="truncate font-bold text-[#1E3A8A] dark:text-blue-300">
                {activeTitle}
              </span>
            </>
          )}
          <span className="ml-2 text-slate-400 tabular-nums">
            · {storesCount} {storesCount === 1 ? 'store' : 'stores'}
          </span>
        </nav>

        {/* Main Split Layout: Sticky Left Category Dock + Right 3-Col Dense Item Grid */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          {/* Desktop / Tablet Persistent Left Category Dock */}
          <aside
            aria-label={isKn ? 'ವರ್ಗ ಪಟ್ಟಿ' : 'Categories sidebar'}
            className="hidden shrink-0 lg:block lg:w-64 lg:sticky lg:top-20"
          >
            <GlowSection variant="subtle" className="max-h-[calc(100svh-7rem)] overflow-y-auto p-3">
              <div className="mb-2 flex items-center justify-between px-2">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು' : 'Categories'}
                </h2>
                <span className="text-xs font-bold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                  {categories.length}
                </span>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => navigateToCategory('all')}
                  aria-current={slug === 'all' ? 'page' : undefined}
                  className={`flex min-h-11 w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-bold transition ${
                    slug === 'all'
                      ? 'border-[1.5px] border-[#1E3A8A] dark:border-blue-400 bg-blue-50/90 dark:bg-blue-950/60 text-[#1E3A8A] dark:text-blue-200 shadow-[var(--glow-shadow-sm)]'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E3A8A] text-[#F59E0B]">
                      <LayoutGrid className="h-4 w-4" />
                    </span>
                    <span>{isKn ? 'ಎಲ್ಲಾ ಉತ್ಪನ್ನಗಳು' : 'All Items'}</span>
                  </span>
                </button>

                {categories.map((cat) => {
                  const active = cat.id.toLowerCase() === slug;
                  const catName = (isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en || cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => navigateToCategory(cat.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition ${
                        active
                          ? 'border-[1.5px] border-[#1E3A8A] dark:border-blue-400 bg-blue-50/90 dark:bg-blue-950/60 text-[#1E3A8A] dark:text-blue-200 shadow-[var(--glow-shadow-sm)]'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <HyloShimmerImage
                          src={cat.imageUrl || DEFAULT_CATEGORY_PLACEHOLDER}
                          fallbackSrc={DEFAULT_CATEGORY_PLACEHOLDER}
                          alt={catName}
                          className="h-8 w-8 shrink-0 rounded-lg border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900"
                          imgClassName="object-contain p-1"
                        />
                        <span className="line-clamp-2">{catName}</span>
                      </span>
                      {typeof cat.itemCount === 'number' && (
                        <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                          {cat.itemCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </GlowSection>
          </aside>

          {/* Right Product Shelf */}
          <div className="min-w-0 flex-1 space-y-3">
            {loading ? (
              <HyloProductListingSkeleton count={8} />
            ) : errorMsg ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-5 text-sm text-rose-800 dark:text-rose-300"
              >
                <div>
                  <p className="font-bold">{isKn ? 'ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ' : 'Could not load items'}</p>
                  <p className="mt-0.5 text-xs">{errorMsg}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchCategoryPage(null, false)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-rose-700 dark:text-rose-300 shadow-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}</span>
                </button>
              </div>
            ) : displayedItems.length === 0 ? (
              <GlowSection variant="subtle" className="p-8 text-center">
                <p className="text-sm font-extrabold text-slate-800 dark:text-slate-200">
                  {isKn ? 'ಯಾವುದೇ ಉತ್ಪನ್ನಗಳು ಕಂಡುಬಂದಿಲ್ಲ' : 'No matching items found'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {isKn
                    ? 'ಬೇರೆ ವರ್ಗ ಅಥವಾ ಹುಡುಕಾಟ ಪದವನ್ನು ಪ್ರಯತ್ನಿಸಿ.'
                    : 'Try clearing your filters, search, or choosing another category.'}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {(onlyInStock || onlyOpenStores || onlyDiscounted) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOnlyInStock(false);
                        setOnlyOpenStores(false);
                        setOnlyDiscounted(false);
                      }}
                      className="min-h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300"
                    >
                      {isKn ? 'ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ' : 'Clear filters'}
                    </button>
                  )}
                  {debouncedSearch && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      className="min-h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300"
                    >
                      {isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                    </button>
                  )}
                  {slug !== 'all' && (
                    <button
                      type="button"
                      onClick={() => navigateToCategory('all')}
                      className="min-h-10 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-bold text-[#F59E0B]"
                    >
                      {isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳನ್ನು ನೋಡಿ' : 'Show All Categories'}
                    </button>
                  )}
                </div>
              </GlowSection>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-3 lg:grid-cols-4">
                  {displayedItems.map((item) => (
                    <DiscoveryProductCard
                      key={item.id}
                      item={item}
                      locale={locale}
                      cityId={cityId}
                      returnTo={returnTo}
                      onQuickPreview={(selected) => setPreviewItem(selected)}
                      hideStoreSelector={false}
                      compactGrid
                    />
                  ))}
                </div>

                {hasMore && nextCursor && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void fetchCategoryPage(nextCursor, true)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-white dark:bg-slate-900 px-5 py-2 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 shadow-2xs transition hover:bg-blue-50 dark:hover:bg-blue-900/45 disabled:opacity-50"
                    >
                      {loadingMore
                        ? isKn
                          ? 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...'
                          : 'Loading more...'
                        : isKn
                          ? 'ಇನ್ನಷ್ಟು ಉತ್ಪನ್ನಗಳನ್ನು ತೋರಿಸಿ'
                          : 'Load More Products'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <HyloTrustFooter locale={locale} variant="customer" className="mt-8" />
      </main>

      <QuickProductPreviewModal
        item={previewItem}
        locale={locale}
        cityId={cityId}
        returnTo={returnTo}
        onClose={() => setPreviewItem(null)}
      />

      {/* Sort Bottom Sheet */}
      {sortSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isKn ? 'ವಿಂಗಡಿಸಿ' : 'Sort items'}
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={() => setSortSheetOpen(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                {isKn ? 'ವಿಂಗಡಿಸಿ' : 'Sort By'}
              </h2>
              <button
                type="button"
                aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                onClick={() => setSortSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  { id: 'relevance', en: 'Popular & Relevant', kn: 'ಜನಪ್ರಿಯ ಮತ್ತು ಪ್ರಸ್ತುತ' },
                  { id: 'discount', en: 'Highest Discount', kn: 'ಹೆಚ್ಚಿನ ರಿಯಾಯಿತಿ' },
                  { id: 'price_asc', en: 'Price: Low to High', kn: 'ಬೆಲೆ: ಕಡಿಮೆಯಿಂದ ಹೆಚ್ಚು' },
                  { id: 'price_desc', en: 'Price: High to Low', kn: 'ಬೆಲೆ: ಹೆಚ್ಚಿನಿಂದ ಕಡಿಮೆ' },
                ] as const
              ).map((opt) => {
                const selected = sort === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSort(opt.id);
                      setSortSheetOpen(false);
                    }}
                    className={`flex min-h-[46px] w-full items-center justify-between px-2 text-left text-sm font-bold transition hover:bg-slate-50 dark:hover:bg-slate-800 ${
                      selected ? 'text-[#1E3A8A] dark:text-blue-300' : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>{isKn ? opt.kn : opt.en}</span>
                    {selected && <Check className="h-4 w-4 text-[#10B981]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Filters Bottom Sheet / Drawer */}
      {filterSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isKn ? 'ಫಿಲ್ಟರ್‌ಗಳು' : 'Filters'}
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            className="flex max-h-[82svh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3">
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                {isKn ? 'ಫಿಲ್ಟರ್‌ಗಳು' : 'Filters'}
              </h2>
              <button
                type="button"
                aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                onClick={() => setFilterSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              {/* Quick toggles */}
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isKn ? 'ತ್ವರಿತ ಫಿಲ್ಟರ್‌ಗಳು' : 'Quick Filters'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={onlyOpenStores}
                    onClick={() => setOnlyOpenStores((v) => !v)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-xs font-extrabold transition ${
                      onlyOpenStores
                        ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                    <span>{isKn ? 'ತೆರೆದ ಅಂಗಡಿಗಳು' : 'Open Stores Only'}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={onlyInStock}
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-xs font-extrabold transition ${
                      onlyInStock
                        ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isKn ? 'ಸ್ಟಾಕ್ ಇರುವವು' : 'In Stock Only'}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={onlyDiscounted}
                    onClick={() => setOnlyDiscounted((v) => !v)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-xs font-extrabold transition ${
                      onlyDiscounted
                        ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isKn ? 'ರಿಯಾಯಿತಿ ಆಫರ್‌ಗಳು' : 'Offers & Discounts'}</span>
                  </button>
                </div>
              </div>

              {/* Town selector if multiple */}
              {citiesList.length > 1 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isKn ? 'ಪಟ್ಟಣ' : 'Town'}
                  </p>
                  <BrandedSelectField
                    aria-label={isKn ? 'ಪಟ್ಟಣ ಆಯ್ಕೆಮಾಡಿ' : 'Select town'}
                    value={cityId}
                    onChange={setCityId}
                    title={isKn ? 'ಪಟ್ಟಣ ಆಯ್ಕೆಮಾಡಿ' : 'Select town'}
                    searchable
                    options={citiesList.map((city) => ({
                      value: city.id,
                      label: (isKn ? city.name.kn : city.name.en) || city.name.en,
                    }))}
                    className="hd-field w-full px-3 text-sm font-bold"
                  />
                </div>
              )}

              {/* Categories Grid */}
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isKn ? 'ವರ್ಗಗಳು' : 'Browse by Category'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {categories.map((cat) => {
                    const active = cat.id.toLowerCase() === slug;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => navigateToCategory(cat.id)}
                        className={`flex min-h-[44px] items-center gap-2 rounded-xl border p-2 text-left text-xs font-bold ${
                          active
                            ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <HyloShimmerImage
                          src={cat.imageUrl || DEFAULT_CATEGORY_PLACEHOLDER}
                          fallbackSrc={DEFAULT_CATEGORY_PLACEHOLDER}
                          alt={(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en || ''}
                          className="h-7 w-7 shrink-0 rounded-lg bg-slate-50 dark:bg-slate-800/80"
                          imgClassName="object-contain p-0.5"
                        />
                        <span className="line-clamp-2 flex-1">
                          {(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  setOnlyInStock(false);
                  setOnlyOpenStores(false);
                  setOnlyDiscounted(false);
                  if (slug !== 'all') navigateToCategory('all');
                }}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                {isKn ? 'ಎಲ್ಲವನ್ನೂ ತೆರವು' : 'Reset All'}
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl bg-[#1E3A8A] text-xs font-extrabold text-[#F59E0B]"
              >
                {isKn
                  ? `${resultDisplayCount} ಫಲಿತಾಂಶ ನೋಡಿ`
                  : `Show ${resultDisplayCount} Items`}
              </button>
            </div>
          </div>
        </div>
      )}

      <CustomerBottomDock
        locale={locale}
        activeTab="categories"
        user={user}
        userRole={user?.role || 'customer'}
      />
    </div>
  );
}
