'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpDown,
  BadgePercent,
  Check,
  ChevronRight,
  LayoutGrid,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { useCart } from '@/components/customer/CartProvider';
import { HyloProductListingSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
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
  const hd = useTranslations('homeDiscovery');
  const router = useRouter();
  const { user } = useAuthSession();
  const { config } = usePublicConfig();
  const { totalCount: cartCount, subtotal: cartSubtotal } = useCart();

  const citiesList = Object.values(config.cities || {}).filter((c) => c.isActive);
  const [cityId, setCityId] = useState(initialData?.cityId || citiesList[0]?.id || '');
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
  const rightPaneRef = useRef<HTMLDivElement | null>(null);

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
      cityId === (initialData?.cityId || '') &&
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

  const navigateToCategory = (nextSlug: string) => {
    setFilterSheetOpen(false);
    if (nextSlug === 'all') {
      router.push(`/${locale}/categories`, { scroll: false });
    } else {
      router.push(`/${locale}/categories/${encodeURIComponent(nextSlug)}`, { scroll: false });
    }
    rightPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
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

  const activeCityEntry = citiesList.find((c) => c.id === cityId) || citiesList[0];
  const activeTownName =
    (activeCityEntry ? (isKn ? activeCityEntry.name.kn : activeCityEntry.name.en) || activeCityEntry.name.en : '') ||
    (isKn ? 'ನಿಮ್ಮ ಪಟ್ಟಣ' : 'your town');

  const visibleCategories = useMemo(
    () =>
      categories
        .filter((cat) => cat.isActive !== false)
        .sort((a, b) => {
          const aStocked = (a.itemCount ?? 0) > 0 ? 0 : 1;
          const bStocked = (b.itemCount ?? 0) > 0 ? 0 : 1;
          if (aStocked !== bStocked) return aStocked - bStocked;
          return (a.sortOrder ?? 99) - (b.sortOrder ?? 99);
        }),
    [categories]
  );

  const resultDisplayCount =
    onlyInStock || onlyOpenStores || onlyDiscounted ? displayedItems.length : totalCount;

  return (
    <div className="bg-canvas text-ink min-h-screen w-full max-w-full overflow-x-clip pb-24 sm:pb-14">
      {/* Slim Sticky Header + Single Sort/Filter Action Row */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 sm:h-14 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={`/${locale}`}
              prefetch
              aria-label={isKn ? 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ' : 'Back to home'}
              className="hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xs font-bold text-brand hover:bg-surface-subtle dark:text-info"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{isKn ? 'ಮುಖಪುಟ' : 'Home'}</span>
            </Link>
            <h1 className="truncate text-sm font-bold tracking-tight text-ink sm:text-base">
              {slug === 'all' ? (isKn ? 'ವರ್ಗಗಳು' : 'Categories') : activeTitle}
            </h1>
          </div>

          <div className="relative hidden h-10 flex-1 items-center rounded-xl bg-surface-subtle transition-colors focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand/20 md:flex md:max-w-md dark:focus-within:ring-accent/25">
            <Search
              className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ...' : 'Search items across categories...'}
              aria-label={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ' : 'Search items across categories'}
              className="h-full min-w-0 flex-1 border-0 bg-transparent pr-2 pl-2 text-xs font-medium text-ink outline-none placeholder:text-muted focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
            />
            {searchInput && (
              <button
                type="button"
                aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                onClick={() => setSearchInput('')}
                className="mr-1.5 shrink-0 rounded-full p-1 text-muted hover:bg-line/50 hover:text-ink"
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
              className={`hd-hit-expand inline-flex h-8 w-8 items-center justify-center rounded-full transition md:hidden ${
                mobileSearchOpen || searchInput
                  ? 'bg-info-surface text-brand dark:text-info'
                  : 'bg-surface-subtle text-ink-secondary'
              }`}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <Link
              href={`/${locale}/stores`}
              prefetch
              className="hidden min-h-9 items-center gap-1.5 rounded-xl bg-surface-subtle px-3 text-xs font-semibold text-brand hover:bg-info-surface dark:text-info md:inline-flex"
            >
              <Store className="h-3.5 w-3.5 text-accent" />
              <span>{isKn ? 'ಅಂಗಡಿಗಳು' : 'All Stores'}</span>
            </Link>
            <Link
              href={`/${locale}/cart`}
              aria-label={isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
              className="hidden min-h-9 items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-bold text-white sm:inline-flex dark:bg-accent dark:text-canvas"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {cartCount > 0 ? `${cartCount} · ₹${cartSubtotal}` : isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
              </span>
            </Link>
          </div>
        </div>

        {/* Expandable Mobile Search Bar */}
        {(mobileSearchOpen || searchInput) && (
          <div className="mx-auto max-w-6xl px-3 pb-2 md:hidden">
            <div className="flex h-11 w-full items-center rounded-xl bg-surface-subtle transition-colors focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand/20 dark:focus-within:ring-accent/25">
              <Search
                className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                autoFocus={mobileSearchOpen}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ...' : 'Search items across categories...'}
                aria-label={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ' : 'Search items across categories'}
                className="h-full min-w-0 flex-1 border-0 bg-transparent pr-2 pl-2 text-base font-medium text-ink outline-none placeholder:text-muted focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 sm:text-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                  onClick={() => setSearchInput('')}
                  className="mr-1.5 shrink-0 rounded-full p-1.5 text-muted hover:bg-line/50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Single Clean Action Row: Sort Pill + Filters Pill + Result Count */}
        <div className="bg-canvas/95">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSortSheetOpen(true)}
                className={`hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold transition ${
                  sort !== 'relevance'
                    ? 'bg-info-surface text-brand dark:text-info'
                    : 'bg-surface text-ink-secondary shadow-2xs'
                }`}
              >
                <ArrowUpDown className="h-3 w-3 shrink-0 text-brand dark:text-info" aria-hidden="true" />
                <span>{isKn ? sortLabels[sort].kn : sortLabels[sort].en}</span>
              </button>

              <button
                type="button"
                onClick={() => setFilterSheetOpen(true)}
                className={`hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold transition ${
                  activeFilterCount > 0
                    ? 'bg-brand text-white dark:bg-info dark:text-canvas'
                    : 'bg-surface text-ink-secondary shadow-2xs'
                }`}
              >
                <SlidersHorizontal
                  className={`h-3 w-3 shrink-0 ${activeFilterCount > 0 ? 'text-accent dark:text-canvas' : 'text-brand dark:text-info'}`}
                  aria-hidden="true"
                />
                <span>{isKn ? 'ಫಿಲ್ಟರ್' : 'Filters'}</span>
                {activeFilterCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-xs font-bold text-brand tabular-nums dark:text-canvas">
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
                  className="whitespace-nowrap px-1.5 text-xs font-semibold text-brand hover:underline dark:text-info"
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
                    className="h-8 rounded-full bg-surface px-2.5 text-xs font-semibold text-ink shadow-2xs"
                  />
                </div>
              )}
              <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-muted tabular-nums">
                {isKn
                  ? `${resultDisplayCount} ವಸ್ತುಗಳು`
                  : `${resultDisplayCount} ${resultDisplayCount === 1 ? 'item' : 'items'}`}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-3 sm:px-6 sm:pt-3">
        {/* Desktop Breadcrumb Row */}
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1 px-1 text-xs font-medium text-muted lg:flex">
          <Link href={`/${locale}`} className="hover:text-brand hover:underline dark:hover:text-info">
            {isKn ? 'ಮುಖಪುಟ' : 'Home'}
          </Link>
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
          <Link
            href={`/${locale}/categories`}
            className={slug === 'all' ? 'font-bold text-brand dark:text-info' : 'hover:text-brand hover:underline dark:hover:text-info'}
          >
            {isKn ? 'ವರ್ಗಗಳು' : 'Categories'}
          </Link>
          {slug !== 'all' && (
            <>
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
              <span aria-current="page" className="truncate font-bold text-brand dark:text-info">
                {activeTitle}
              </span>
            </>
          )}
          <span className="ml-2 text-muted tabular-nums">
            · {storesCount} {storesCount === 1 ? 'store' : 'stores'}
          </span>
        </nav>

        {/* Two-Column Vertical Split-Pane Layout (25% Left Rail / 75% Right Pane on Mobile & Desktop) */}
        <div className="flex min-w-0 items-start gap-0 sm:gap-3">
          {/* Left Vertical Category Rail (sticky & independently scrollable) */}
          <aside
            aria-label={isKn ? 'ವರ್ಗ ಪಟ್ಟಿ' : 'Categories sidebar'}
            className="sticky top-[88px] w-[25%] min-w-[84px] max-w-[232px] shrink-0 self-start sm:top-[96px] sm:w-52 lg:w-60"
          >
            <nav
              className="max-h-[calc(100svh-10rem)] overflow-y-auto overscroll-contain bg-surface-subtle/80 py-1 [scrollbar-width:none] sm:rounded-2xl sm:p-1.5 [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                onClick={() => navigateToCategory('all')}
                aria-current={slug === 'all' ? 'page' : undefined}
                className={`relative flex min-h-[64px] w-full flex-col items-center justify-center gap-1 border-l-[3px] px-1.5 py-2 text-center transition sm:min-h-[48px] sm:flex-row sm:justify-start sm:gap-2.5 sm:rounded-r-xl sm:px-2.5 sm:text-left ${
                  slug === 'all'
                    ? 'border-brand bg-brand/10 text-brand dark:border-accent dark:bg-indigo-500/20 dark:text-white'
                    : 'border-transparent text-ink-secondary hover:bg-surface/60 hover:text-ink'
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand text-white dark:bg-indigo-700 dark:text-white">
                  <LayoutGrid className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className={`line-clamp-2 min-w-0 text-xs leading-[1.3] ${slug === 'all' ? 'font-bold' : 'font-medium'}`}>
                  {isKn ? 'ಎಲ್ಲಾ' : 'All'}
                </span>
              </button>

              {visibleCategories.map((cat) => {
                const active = cat.id.toLowerCase() === slug;
                const catName = (isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en || cat.id;
                const isSoon = (cat.itemCount ?? 0) === 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => navigateToCategory(cat.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex min-h-[68px] w-full flex-col items-center justify-center gap-1 border-l-[3px] px-1 py-2 text-center transition sm:min-h-[50px] sm:flex-row sm:justify-between sm:gap-2 sm:rounded-r-xl sm:px-2.5 sm:text-left ${
                      active
                        ? 'border-brand bg-brand/10 text-brand dark:border-accent dark:bg-indigo-500/20 dark:text-white'
                        : 'border-transparent text-ink-secondary hover:bg-surface/60 hover:text-ink'
                    }`}
                  >
                    <span className="flex min-w-0 flex-col items-center gap-1 sm:flex-row sm:gap-2.5">
                      <HyloShimmerImage
                        src={cat.imageUrl || DEFAULT_CATEGORY_PLACEHOLDER}
                        fallbackSrc={DEFAULT_CATEGORY_PLACEHOLDER}
                        alt={catName}
                        className={`h-9 w-9 shrink-0 rounded-xl bg-surface p-0.5 sm:h-8 sm:w-8 ${isSoon && !active ? 'opacity-65' : ''}`}
                        imgClassName="object-contain"
                      />
                      <span className={`line-clamp-2 min-w-0 text-xs leading-[1.25] ${active ? 'font-bold' : isSoon ? 'font-medium text-muted' : 'font-medium'}`}>
                        {catName}
                      </span>
                    </span>
                    {isSoon ? (
                      <span className="rounded-full bg-surface-subtle px-1.5 py-0.5 text-xs font-medium leading-[1.15] text-muted sm:shrink-0">
                        {isKn ? 'ಶೀಘ್ರ' : 'Soon'}
                      </span>
                    ) : typeof cat.itemCount === 'number' ? (
                      <span className="hidden shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-semibold text-muted tabular-nums sm:inline-flex">
                        {cat.itemCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Right Content Pane (75% width, section title + 3-col tonal grid + product shelf) */}
          <div
            ref={rightPaneRef}
            className="min-w-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-surface px-2.5 py-3 sm:max-h-[calc(100svh-8rem)] sm:rounded-2xl sm:p-4 sm:shadow-2xs"
          >
            <div className="flex min-w-0 items-center justify-between gap-2">
              <h2 className="truncate text-sm font-bold leading-[1.45] text-ink sm:text-base">
                {slug === 'all' ? (isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು' : 'All Categories') : activeTitle}
              </h2>
              <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-semibold text-muted tabular-nums">
                {resultDisplayCount}
              </span>
            </div>

            {/* 3-Column Sub-Category Grid (All) OR Compact Horizontal Pill Chips (Category View) */}
            {slug === 'all' && visibleCategories.length > 0 ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                {visibleCategories.map((cat) => {
                  const catName = (isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en || cat.id;
                  const isSoon = (cat.itemCount ?? 0) === 0;
                  return (
                    <button
                      key={`tile-${cat.id}`}
                      type="button"
                      onClick={() => navigateToCategory(cat.id)}
                      className="group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl bg-surface-subtle/75 p-2 text-center transition duration-150 ease-out hover:bg-info-surface/70 active:scale-[0.96]"
                    >
                      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-surface p-1.5">
                        <HyloShimmerImage
                          src={cat.imageUrl || DEFAULT_CATEGORY_PLACEHOLDER}
                          fallbackSrc={DEFAULT_CATEGORY_PLACEHOLDER}
                          alt={catName}
                          className={`h-full w-full ${isSoon ? 'opacity-65' : ''}`}
                          imgClassName="object-contain transition-transform duration-150 group-hover:scale-105"
                        />
                        {isSoon ? (
                          <span className="absolute right-0.5 bottom-0.5 rounded-md bg-surface-subtle px-1 py-0.5 text-xs font-medium leading-[1.1] text-muted">
                            {isKn ? 'ಶೀಘ್ರ' : 'Soon'}
                          </span>
                        ) : typeof cat.itemCount === 'number' && cat.itemCount > 0 ? (
                          <span className="absolute right-0.5 bottom-0.5 rounded-md bg-brand/90 px-1 py-0.5 text-xs font-bold leading-[1.1] text-white tabular-nums dark:bg-indigo-700">
                            {cat.itemCount}
                          </span>
                        ) : null}
                      </div>
                      <span className={`line-clamp-2 w-full text-xs font-medium leading-[1.3] ${isSoon ? 'text-muted' : 'text-ink'}`}>
                        {catName}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : slug !== 'all' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'live',
                      label: hd('badgeLive'),
                      icon: Zap,
                      active: onlyOpenStores,
                      toggle: () => setOnlyOpenStores((v) => !v),
                      idleTone: 'bg-success-surface text-success',
                    },
                    {
                      id: 'offers',
                      label: hd('badgeOffers'),
                      icon: BadgePercent,
                      active: onlyDiscounted,
                      toggle: () => setOnlyDiscounted((v) => !v),
                      idleTone: 'bg-accent-surface text-accent-ink',
                    },
                    {
                      id: 'popular',
                      label: hd('badgePopular'),
                      icon: Sparkles,
                      active: sort === 'relevance' && !onlyOpenStores && !onlyDiscounted,
                      toggle: () => {
                        setOnlyOpenStores(false);
                        setOnlyDiscounted(false);
                        setSort('relevance');
                      },
                      idleTone: 'bg-surface-subtle text-ink-secondary',
                    },
                  ] as const
                ).map((chip) => {
                  const Icon = chip.icon;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={chip.active}
                      onClick={chip.toggle}
                      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold leading-[1.35] transition active:scale-[0.96] ${
                        chip.active
                          ? 'bg-brand text-white dark:bg-indigo-700 dark:text-white'
                          : chip.idleTone
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${chip.active ? 'text-white' : ''}`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {loading ? (
              <HyloProductListingSkeleton count={6} />
            ) : errorMsg ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danger-surface p-4 text-sm text-danger"
              >
                <div>
                  <p className="font-bold">{isKn ? 'ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ' : 'Could not load items'}</p>
                  <p className="mt-0.5 text-xs">{errorMsg}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchCategoryPage(null, false)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface px-3.5 text-xs font-bold text-danger shadow-2xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}</span>
                </button>
              </div>
            ) : displayedItems.length === 0 ? (
              <section className="rounded-2xl bg-surface-subtle/70 p-6 text-center">
                <p className="text-sm font-bold text-ink">
                  {slug !== 'all' && totalCount === 0 && !debouncedSearch
                    ? isKn
                      ? `${activeTownName} ನಲ್ಲಿ ಶೀಘ್ರದಲ್ಲೇ ಬರಲಿದೆ`
                      : `Coming soon in ${activeTownName}`
                    : isKn
                      ? 'ಯಾವುದೇ ಉತ್ಪನ್ನಗಳು ಕಂಡುಬಂದಿಲ್ಲ'
                      : 'No matching items found'}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {slug !== 'all' && totalCount === 0 && !debouncedSearch
                    ? isKn
                      ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು ಈ ವರ್ಗಕ್ಕೆ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸುತ್ತಿದ್ದಂತೆ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.'
                      : 'Local shops are onboarding products in this category soon.'
                    : isKn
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
                      className="min-h-10 rounded-xl bg-surface px-3.5 text-xs font-bold text-brand shadow-2xs dark:text-info"
                    >
                      {isKn ? 'ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ' : 'Clear filters'}
                    </button>
                  )}
                  {debouncedSearch && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      className="min-h-10 rounded-xl bg-surface px-3.5 text-xs font-bold text-brand shadow-2xs dark:text-info"
                    >
                      {isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                    </button>
                  )}
                  {slug !== 'all' && (
                    <button
                      type="button"
                      onClick={() => navigateToCategory('all')}
                      className="min-h-10 rounded-xl bg-brand px-3.5 text-xs font-bold text-white dark:bg-accent dark:text-canvas"
                    >
                      {isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳನ್ನು ನೋಡಿ' : 'Show All Categories'}
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2.5 min-[390px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {displayedItems.map((item) => (
                    <DiscoveryProductCard
                      key={item.id}
                      item={item}
                      locale={locale}
                      cityId={cityId}
                      returnTo={returnTo}
                      onQuickPreview={(selected) => setPreviewItem(selected)}
                      hideStoreSelector={false}
                      hideShareButton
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
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface-subtle px-5 py-2 text-xs font-bold text-brand transition hover:bg-info-surface disabled:opacity-50 dark:text-info"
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

        <HyloTrustFooter locale={locale} variant="customer" className="mt-8 px-3 sm:px-0" />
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
            className="w-full max-w-sm overflow-hidden rounded-3xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold text-ink">
                {isKn ? 'ವಿಂಗಡಿಸಿ' : 'Sort By'}
              </h2>
              <button
                type="button"
                aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                onClick={() => setSortSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-line/60">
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
                    className={`flex min-h-[46px] w-full items-center justify-between px-2 text-left text-sm font-semibold transition hover:bg-surface-subtle ${
                      selected ? 'text-brand dark:text-info' : 'text-ink-secondary'
                    }`}
                  >
                    <span>{isKn ? opt.kn : opt.en}</span>
                    {selected && <Check className="h-4 w-4 text-success" />}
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
            className="flex max-h-[82svh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-surface shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line/60 px-4 py-3">
              <h2 className="text-sm font-bold text-ink">
                {isKn ? 'ಫಿಲ್ಟರ್‌ಗಳು' : 'Filters'}
              </h2>
              <button
                type="button"
                aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                onClick={() => setFilterSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
              {/* Quick toggles */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  {isKn ? 'ತ್ವರಿತ ಫಿಲ್ಟರ್‌ಗಳು' : 'Quick Filters'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={onlyOpenStores}
                    onClick={() => setOnlyOpenStores((v) => !v)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                      onlyOpenStores
                        ? 'bg-brand text-white dark:bg-info dark:text-canvas'
                        : 'bg-surface-subtle text-ink-secondary'
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-success" />
                    <span>{isKn ? 'ತೆರೆದ ಅಂಗಡಿಗಳು' : 'Open Stores Only'}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={onlyInStock}
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                      onlyInStock
                        ? 'bg-brand text-white dark:bg-info dark:text-canvas'
                        : 'bg-surface-subtle text-ink-secondary'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isKn ? 'ಸ್ಟಾಕ್ ಇರುವವು' : 'In Stock Only'}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={onlyDiscounted}
                    onClick={() => setOnlyDiscounted((v) => !v)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                      onlyDiscounted
                        ? 'bg-brand text-white dark:bg-info dark:text-canvas'
                        : 'bg-surface-subtle text-ink-secondary'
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
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">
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
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  {isKn ? 'ವರ್ಗಗಳು' : 'Browse by Category'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {visibleCategories.map((cat) => {
                    const active = cat.id.toLowerCase() === slug;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => navigateToCategory(cat.id)}
                        className={`flex min-h-[44px] items-center gap-2 rounded-xl p-2 text-left text-xs font-semibold ${
                          active
                            ? 'bg-info-surface text-brand dark:text-info'
                            : 'bg-surface-subtle text-ink-secondary'
                        }`}
                      >
                        <HyloShimmerImage
                          src={cat.imageUrl || DEFAULT_CATEGORY_PLACEHOLDER}
                          fallbackSrc={DEFAULT_CATEGORY_PLACEHOLDER}
                          alt={(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en || ''}
                          className="h-7 w-7 shrink-0 rounded-lg bg-surface"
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

            <div className="flex items-center gap-2 border-t border-line/60 bg-surface-subtle px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  setOnlyInStock(false);
                  setOnlyOpenStores(false);
                  setOnlyDiscounted(false);
                  if (slug !== 'all') navigateToCategory('all');
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-surface text-xs font-semibold text-ink-secondary shadow-2xs"
              >
                {isKn ? 'ಎಲ್ಲವನ್ನೂ ತೆರವು' : 'Reset All'}
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl bg-brand text-xs font-bold text-white dark:bg-accent dark:text-canvas"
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
