'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ChevronRight,
  Filter,
  LayoutGrid,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { useCart } from '@/components/customer/CartProvider';
import { GlowBadge, GlowSection } from '@/components/common/GlowSystem';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloProductListingSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { DiscoveryProductCard } from '@/components/storefront/DiscoveryProductCard';
import { QuickProductPreviewModal } from '@/components/storefront/QuickProductPreviewModal';
import { StickyCartBar } from '@/components/storefront/StickyCartBar';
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
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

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
    setMobileDrawerOpen(false);
    if (nextSlug === 'all') {
      router.push(`/${locale}/categories`);
    } else {
      router.push(`/${locale}/categories/${encodeURIComponent(nextSlug)}`);
    }
  };

  return (
    <div className="hd-smart-bg min-h-screen w-full max-w-full overflow-x-clip pb-32 text-slate-900 sm:pb-14">
      {/* Top Header with Search Access */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={`/${locale}`}
              prefetch
              aria-label={isKn ? 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ' : 'Back to home'}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-[#1E3A8A] hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{isKn ? 'ಮುಖಪುಟ' : 'Home'}</span>
            </Link>
            <Link href={`/${locale}`} prefetch className="flex min-w-0 items-center gap-2">
              <HyloDirectLogo className="h-8 w-8 shrink-0" />
              <span className="truncate text-sm font-extrabold tracking-tight text-[#1E3A8A] sm:text-base">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
            </Link>
          </div>

          <div className="relative hidden flex-1 md:block md:max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ...' : 'Search items across categories...'}
              aria-label={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ' : 'Search items across categories'}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-8 pl-9 text-xs font-semibold text-slate-900 placeholder:text-slate-500 focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
            {searchInput && (
              <button
                type="button"
                aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                onClick={() => setSearchInput('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href={`/${locale}/stores`}
              prefetch
              className="hidden min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#1E3A8A] hover:bg-slate-50 md:inline-flex"
            >
              <Store className="h-3.5 w-3.5 text-[#F59E0B]" />
              <span>{isKn ? 'ಅಂಗಡಿಗಳು' : 'All Stores'}</span>
            </Link>
            <Link
              href={`/${locale}/checkout`}
              aria-label={isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
              className="hidden min-h-10 items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3 text-xs font-extrabold text-[#14295F] sm:inline-flex"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {cartCount > 0 ? `${cartCount} · ₹${cartSubtotal}` : isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
              </span>
            </Link>
            <LanguageSwitcher />
          </div>
        </div>

        {/* Mobile Full-Width Search Row */}
        <div className="mx-auto max-w-6xl px-3.5 pb-2.5 md:hidden">
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ...' : 'Search items across categories...'}
              aria-label={isKn ? 'ವರ್ಗಗಳಲ್ಲಿ ಉತ್ಪನ್ನ ಹುಡುಕಿ' : 'Search items across categories'}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-8 pl-9 text-xs font-semibold text-slate-900 placeholder:text-slate-500 focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
            {searchInput && (
              <button
                type="button"
                aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear search'}
                onClick={() => setSearchInput('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-3.5 pt-4 sm:px-6">
        {/* Breadcrumbs & Mobile Category Drawer Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Link href={`/${locale}`} className="hover:text-[#1E3A8A] hover:underline">
              {isKn ? 'ಮುಖಪುಟ' : 'Home'}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link
              href={`/${locale}/categories`}
              className={slug === 'all' ? 'font-extrabold text-[#1E3A8A]' : 'hover:text-[#1E3A8A] hover:underline'}
            >
              {isKn ? 'ವರ್ಗಗಳು' : 'Categories'}
            </Link>
            {slug !== 'all' && (
              <>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span aria-current="page" className="font-extrabold text-[#1E3A8A]">
                  {activeTitle}
                </span>
              </>
            )}
          </nav>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen((o) => !o)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#1E3A8A] shadow-2xs lg:hidden"
          >
            <Filter className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>{isKn ? 'ವರ್ಗ ಆರಿಸಿ' : 'Browse Categories'}</span>
          </button>
        </div>

        {/* Mobile Horizontal Category Pill Rail + Collapsible Panel */}
        <div className="space-y-2 lg:hidden">
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => navigateToCategory('all')}
              aria-current={slug === 'all' ? 'page' : undefined}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition ${
                slug === 'all'
                  ? 'border-[#1E3A8A] bg-[#1E3A8A] text-[#F59E0B]'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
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
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition ${
                    active
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-[#F59E0B]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <span>{(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en}</span>
                  {typeof cat.itemCount === 'number' && (
                    <span className="opacity-75 tabular-nums">({cat.itemCount})</span>
                  )}
                </button>
              );
            })}
          </div>

          {mobileDrawerOpen && (
            <GlowSection variant="prominent" className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
              {categories.map((cat) => {
                const active = cat.id.toLowerCase() === slug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => navigateToCategory(cat.id)}
                    className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs font-bold ${
                      active
                        ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <HyloShimmerImage
                      src={cat.imageUrl || DEFAULT_CATEGORY_PLACEHOLDER}
                      fallbackSrc={DEFAULT_CATEGORY_PLACEHOLDER}
                      alt={(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en || ''}
                      className="h-8 w-8 shrink-0 rounded-lg bg-slate-50"
                      imgClassName="object-contain p-1"
                    />
                    <span className="line-clamp-2 flex-1">
                      {(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en}
                    </span>
                  </button>
                );
              })}
            </GlowSection>
          )}
        </div>

        {/* Main Split Layout: Sticky Left Category Dock + Right Item Grid */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          {/* Desktop / Tablet Persistent Left Category Dock */}
          <aside
            aria-label={isKn ? 'ವರ್ಗ ಪಟ್ಟಿ' : 'Categories sidebar'}
            className="hidden shrink-0 lg:block lg:w-64 lg:sticky lg:top-20"
          >
            <GlowSection variant="subtle" className="max-h-[calc(100svh-7rem)] overflow-y-auto p-3">
              <div className="mb-2 flex items-center justify-between px-2">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  {isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು' : 'Categories'}
                </h2>
                <span className="text-xs font-bold text-[#1E3A8A] tabular-nums">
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
                      ? 'border-[1.5px] border-[#1E3A8A] bg-blue-50/90 text-[#1E3A8A] shadow-[var(--glow-shadow-sm)]'
                      : 'text-slate-700 hover:bg-slate-50'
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
                          ? 'border-[1.5px] border-[#1E3A8A] bg-blue-50/90 text-[#1E3A8A] shadow-[var(--glow-shadow-sm)]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <HyloShimmerImage
                          src={cat.imageUrl || DEFAULT_CATEGORY_PLACEHOLDER}
                          fallbackSrc={DEFAULT_CATEGORY_PLACEHOLDER}
                          alt={catName}
                          className="h-8 w-8 shrink-0 rounded-lg border border-slate-100 bg-white"
                          imgClassName="object-contain p-1"
                        />
                        <span className="line-clamp-2">{catName}</span>
                      </span>
                      {typeof cat.itemCount === 'number' && (
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600 tabular-nums">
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
          <div className="min-w-0 flex-1 space-y-4">
            <GlowSection variant="prominent" className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <GlowBadge tone="brand">
                    {storesCount} {isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು' : 'local stores'}
                  </GlowBadge>
                  <h1 className="mt-2 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
                    {activeTitle}
                  </h1>
                  <p className="mt-0.5 text-xs font-medium text-slate-700">
                    {isKn
                      ? `${totalCount} ಉತ್ಪನ್ನಗಳು ಲಭ್ಯವಿವೆ`
                      : `${totalCount} available items across verified neighbourhood stores`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {citiesList.length > 1 && (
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
                      className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800"
                    />
                  )}

                  <BrandedSelectField
                    aria-label={isKn ? 'ವಿಂಗಡಿಸಿ' : 'Sort items'}
                    value={sort}
                    onChange={(value) => setSort(value as SortMode)}
                    title={isKn ? 'ವಿಂಗಡಿಸಿ' : 'Sort items'}
                    options={[
                      { value: 'relevance', label: isKn ? 'ಪ್ರಸ್ತುತತೆ' : 'Sort: Popular' },
                      { value: 'discount', label: isKn ? 'ಹೆಚ್ಚು ರಿಯಾಯಿತಿ' : 'Best Discount' },
                      { value: 'price_asc', label: isKn ? 'ಕಡಿಮೆ ಬೆಲೆ' : 'Price: Low to High' },
                      { value: 'price_desc', label: isKn ? 'ಹೆಚ್ಚು ಬೆಲೆ' : 'Price: High to Low' },
                    ]}
                    className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800"
                  />
                </div>
              </div>
            </GlowSection>

            {loading ? (
              <HyloProductListingSkeleton count={8} />
            ) : errorMsg ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800"
              >
                <div>
                  <p className="font-bold">{isKn ? 'ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ' : 'Could not load items'}</p>
                  <p className="mt-0.5 text-xs">{errorMsg}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchCategoryPage(null, false)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-rose-700 shadow-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}</span>
                </button>
              </div>
            ) : items.length === 0 ? (
              <GlowSection variant="subtle" className="p-8 text-center">
                <p className="text-sm font-extrabold text-slate-800">
                  {isKn ? 'ಯಾವುದೇ ಉತ್ಪನ್ನಗಳು ಕಂಡುಬಂದಿಲ್ಲ' : 'No matching items found'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {isKn
                    ? 'ಬೇರೆ ವರ್ಗ ಅಥವಾ ಹುಡುಕಾಟ ಪದವನ್ನು ಪ್ರಯತ್ನಿಸಿ.'
                    : 'Try clearing your search or choosing another category.'}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {debouncedSearch && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      className="min-h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-[#1E3A8A]"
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
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {items.map((item) => (
                    <DiscoveryProductCard
                      key={item.id}
                      item={item}
                      locale={locale}
                      cityId={cityId}
                      returnTo={returnTo}
                      onQuickPreview={(selected) => setPreviewItem(selected)}
                    />
                  ))}
                </div>

                {hasMore && nextCursor && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void fetchCategoryPage(nextCursor, true)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1E3A8A]/25 bg-white px-5 py-2 text-xs font-extrabold text-[#1E3A8A] shadow-2xs transition hover:bg-blue-50 disabled:opacity-50"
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

      <StickyCartBar locale={locale} />

      <CustomerBottomDock
        locale={locale}
        activeTab="categories"
        user={user}
        userRole={user?.role || 'customer'}
      />
    </div>
  );
}
