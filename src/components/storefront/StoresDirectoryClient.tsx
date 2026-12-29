'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import {
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  Clock,
  LayoutGrid,
  MapPin,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart } from '@/components/customer/CartProvider';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { StatusPill } from '@/components/common/BrandUI';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloProductListingSkeleton } from '@/components/common/HyloSkeletons';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { apiFetch } from '@/lib/api/client';
import { getSwrCache, setSwrCache } from '@/lib/cache/client-swr-cache';
import {
  rankStoresForUser,
  type StoreRankingUserProfile,
} from '@/lib/ranking/storeRanking';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import type { CategoryConfig } from '@/types/admin';
import type { PublicStoreSummary } from '@/types/inventory';

export interface StoresDirectoryResponse {
  cityId: string;
  stores: PublicStoreSummary[];
  totalCount: number;
  nextCursor: string | null;
  hasMore: boolean;
  categories: Array<CategoryConfig & { itemCount?: number }>;
}

export function StoresDirectoryClient({
  initialData = null,
}: {
  initialData?: StoresDirectoryResponse | null;
}) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const { user } = useAuthSession();
  const { cart } = useCart();
  const activeCartStoreId = cart && cart.items.length > 0 ? cart.storeId : null;
  const { config } = usePublicConfig();

  const [cityId, setCityId] = useState(initialData?.cityId || 'shiggaon');
  const [categoryId, setCategoryId] = useState('all');
  const [openOnly, setOpenOnly] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [stores, setStores] = useState<PublicStoreSummary[]>(() => initialData?.stores || []);
  const [rankingState, setRankingState] = useState<{
    key: string;
    pastOrderedStoreIds: string[];
    userRankingProfile: StoreRankingUserProfile;
  } | null>(null);
  const [categories, setCategories] = useState<Array<CategoryConfig & { itemCount?: number }>>(
    () => initialData?.categories || []
  );
  const [totalCount, setTotalCount] = useState<number>(() => initialData?.totalCount || 0);
  const [nextCursor, setNextCursor] = useState<string | null>(() => initialData?.nextCursor || null);
  const [hasMore, setHasMore] = useState<boolean>(() => Boolean(initialData?.hasMore));
  const [loading, setLoading] = useState(!initialData);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const desktopSearchRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchRef = useRef<HTMLInputElement | null>(null);

  const handleSearchChange = useCallback((val: string) => {
    setSearchInput(val);
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    if (!val.trim()) {
      setDebouncedSearch('');
      return;
    }
    debounceTimerRef.current = window.setTimeout(() => {
      setDebouncedSearch(val.trim());
    }, 260);
  }, []);

  const handleClearSearch = useCallback((target: 'desktop' | 'mobile') => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    abortRef.current?.abort();
    setSearchInput('');
    setDebouncedSearch('');
    if (target === 'desktop') desktopSearchRef.current?.focus();
    else mobileSearchRef.current?.focus();
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    fetch('/api/v1/storefront/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'stores_directory' }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (initialData) {
      setSwrCache(`stores:${initialData.cityId}:all:0:`, initialData);
    }
  }, [initialData]);

  const loadStoresPage = useCallback(
    async (cursor?: string | null, append = false) => {
      const cacheKey = `stores:${cityId}:${categoryId}:${openOnly ? '1' : '0'}:${debouncedSearch}`;
      if (!append && !cursor) {
        const cached = getSwrCache<StoresDirectoryResponse>(cacheKey);
        if (cached.data) {
          setCategories(cached.data.categories || []);
          setTotalCount(cached.data.totalCount || 0);
          setNextCursor(cached.data.nextCursor || null);
          setHasMore(Boolean(cached.data.hasMore));
          setStores(cached.data.stores || []);
          setLoading(false);
          if (!cached.isStale) return;
        }
      }

      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg(null);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const qs = new URLSearchParams({
          cityId,
          categoryId,
          limit: '12',
        });
        if (openOnly) qs.set('openOnly', '1');
        if (debouncedSearch) qs.set('search', debouncedSearch);
        if (cursor) qs.set('cursor', cursor);

        const res = await fetch(`/api/v1/stores/public?${qs.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as StoresDirectoryResponse & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not load stores.');
        if (controller.signal.aborted) return;

        setCategories(data.categories || []);
        setTotalCount(data.totalCount || 0);
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
        setStores((prev) => {
          if (!append) return data.stores || [];
          const seen = new Set(prev.map((s) => s.id));
          return [...prev, ...(data.stores || []).filter((s) => !seen.has(s.id))];
        });

        if (!append && !cursor) {
          setSwrCache(cacheKey, data);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load neighborhood shops.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [cityId, categoryId, openOnly, debouncedSearch]
  );

  const initialConsumedRef = useRef(false);

  useEffect(() => {
    if (
      !initialConsumedRef.current &&
      initialData &&
      cityId === (initialData.cityId || 'shiggaon') &&
      categoryId === 'all' &&
      !openOnly &&
      debouncedSearch === ''
    ) {
      initialConsumedRef.current = true;
      return;
    }
    initialConsumedRef.current = true;

    const id = window.setTimeout(() => {
      void loadStoresPage(null, false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadStoresPage, initialData, cityId, categoryId, openOnly, debouncedSearch]);

  const rankingKey = user?.uid ? `${cityId}:${user.uid}` : '';

  const pastOrderedStoreIds = useMemo(
    () => (rankingKey && rankingState?.key === rankingKey ? rankingState.pastOrderedStoreIds : []),
    [rankingKey, rankingState]
  );

  const userRankingProfile =
    rankingKey && rankingState?.key === rankingKey ? rankingState.userRankingProfile : null;

  useEffect(() => {
    if (!rankingKey) return;
    let active = true;
    void apiFetch(`/api/v1/customer/recommendations?cityId=${encodeURIComponent(cityId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {
        pastOrderedStoreIds?: string[];
        userRankingProfile?: StoreRankingUserProfile;
      } | null) => {
        if (!active) return;
        setRankingState({
          key: rankingKey,
          pastOrderedStoreIds: Array.isArray(data?.pastOrderedStoreIds)
            ? data.pastOrderedStoreIds
            : [],
          userRankingProfile: data?.userRankingProfile ?? null,
        });
      })
      .catch(() => {
        if (active) {
          setRankingState({
            key: rankingKey,
            pastOrderedStoreIds: [],
            userRankingProfile: null,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [cityId, rankingKey]);

  const rankedStores = useMemo(
    () =>
      rankStoresForUser(
        stores,
        user ? (userRankingProfile ?? { uid: user.uid }) : null,
        {
          cityId,
          activeCartStoreId,
          pastOrderedStoreIds,
        }
      ),
    [stores, user, userRankingProfile, cityId, activeCartStoreId, pastOrderedStoreIds]
  );

  const catNameById = new Map(
    categories.map((c) => [c.id, (isKn ? c.name?.kn : c.name?.en) || c.name?.en || c.id])
  );
  const citiesList = Object.values(config.cities || {}).filter((c) => c.isActive);

  return (
    <div className="hd-smart-bg min-h-screen w-full max-w-full overflow-x-clip pb-32 text-slate-900 dark:text-slate-100 sm:pb-14">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={`/${locale}`}
              prefetch
              aria-label={isKn ? 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ' : 'Back to Home'}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{isKn ? 'ಮುಖಪುಟ' : 'Home'}</span>
            </Link>
            <Link href={`/${locale}`} prefetch className="flex min-w-0 items-center gap-2">
              <HyloDirectLogo className="h-8 w-8 shrink-0" />
              <span className="truncate text-sm font-extrabold tracking-tight text-[#1E3A8A] dark:text-blue-300 sm:text-base">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
            </Link>
          </div>

          <div className="relative hidden flex-1 md:block md:max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={desktopSearchRef}
              type="text"
              autoComplete="off"
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={isKn ? 'ಅಂಗಡಿ ಹೆಸರು ಹುಡುಕಿ...' : 'Search store name...'}
              aria-label={isKn ? 'ಅಂಗಡಿ ಹೆಸರು ಹುಡುಕಿ' : 'Search store name'}
              className="min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 pr-11 pl-9 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
            {searchInput && (
              <button
                type="button"
                aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear store search'}
                onClick={() => handleClearSearch('desktop')}
                className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={`/${locale}/categories`}
              prefetch
              className="hidden min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 md:inline-flex"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#F59E0B]" />
              <span>{isKn ? 'ವರ್ಗಗಳು' : 'Categories'}</span>
            </Link>
          </div>
        </div>

        {/* Mobile Full-Width Search Row */}
        <div className="mx-auto max-w-6xl px-3.5 pb-2.5 md:hidden">
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={mobileSearchRef}
              type="text"
              autoComplete="off"
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={isKn ? 'ಅಂಗಡಿ ಹೆಸರು ಹುಡುಕಿ...' : 'Search store name...'}
              aria-label={isKn ? 'ಅಂಗಡಿ ಹೆಸರು ಹುಡುಕಿ' : 'Search store name'}
              className="min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 pr-11 pl-9 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
            {searchInput && (
              <button
                type="button"
                aria-label={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear store search'}
                onClick={() => handleClearSearch('mobile')}
                className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-2.5 px-3 pt-2.5 sm:space-y-3.5 sm:px-6 sm:pt-4">
        <section className="rounded-2xl border border-line bg-surface p-3 sm:p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-xl">
                  {isKn ? 'ನಿಮ್ಮ ಊರಿನ ಎಲ್ಲಾ ಅಂಗಡಿಗಳು' : 'All Neighbourhood Shops'}
                </h1>
                <StatusPill tone="accent">
                  <Store className="h-3 w-3" aria-hidden="true" />
                  {totalCount} {isKn ? 'ಅಂಗಡಿಗಳು' : 'stores'}
                </StatusPill>
              </div>
              <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                {isKn
                  ? 'ಪರಿಶೀಲಿತ ಅಂಗಡಿಗಳು · ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿ'
                  : 'Verified local shops · pay via UPI only after store accepts'}
              </p>
            </div>

            {citiesList.length > 1 && (
              <BrandedSelectField
                aria-label={isKn ? 'ಪಟ್ಟಣ ಆಯ್ಕೆಮಾಡಿ' : 'Filter by town'}
                value={cityId}
                onChange={setCityId}
                title={isKn ? 'ಪಟ್ಟಣ ಆಯ್ಕೆಮಾಡಿ' : 'Filter by town'}
                searchable
                options={citiesList.map((city) => ({
                  value: city.id,
                  label: (isKn ? city.name.kn : city.name.en) || city.name.en,
                }))}
                className="min-h-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-800 dark:text-slate-200"
              />
            )}
          </div>

          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              aria-pressed={openOnly}
              onClick={() => setOpenOnly((prev) => !prev)}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-bold transition ${
                openOnly
                  ? 'border-[#10B981] bg-[#10B981] text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${openOnly ? 'bg-white dark:bg-slate-900' : 'bg-[#10B981]'}`}
                aria-hidden="true"
              />
              {isKn ? 'ಈಗ ತೆರೆದಿವೆ' : 'Open Now'}
            </button>

            <button
              type="button"
              onClick={() => setCategoryId('all')}
              className={`min-h-10 shrink-0 rounded-full border px-3 text-xs font-bold transition ${
                categoryId === 'all'
                  ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-[#F59E0B]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು' : 'All Categories'}
            </button>

            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(categoryId === c.id ? 'all' : c.id)}
                className={`min-h-10 shrink-0 rounded-full border px-3 text-xs font-bold transition ${
                  categoryId === c.id
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-[#F59E0B]'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {(isKn ? c.name?.kn : c.name?.en) || c.name?.en}
              </button>
            ))}
          </div>
        </section>

        {loading ? (
          <HyloProductListingSkeleton count={6} />
        ) : errorMsg ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-5 text-sm text-rose-800 dark:text-rose-300"
          >
            <div>
              <p className="font-bold">{isKn ? 'ಅಂಗಡಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ' : 'Could not load stores'}</p>
              <p className="mt-0.5 text-xs">{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadStoresPage(null, false)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-rose-700 dark:text-rose-300 shadow-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}</span>
            </button>
          </div>
        ) : rankedStores.length === 0 ? (
          <section className="rounded-2xl border border-line bg-surface p-8 text-center">
            <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {debouncedSearch
                ? isKn
                  ? `"${debouncedSearch}" ಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಅಂಗಡಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ`
                  : `No stores found matching "${debouncedSearch}"`
                : isKn
                  ? 'ಯಾವುದೇ ಅಂಗಡಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ'
                  : 'No stores match these filters'}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isKn
                ? 'ಫಿಲ್ಟರ್‌ಗಳನ್ನು ತೆರವುಗೊಳಿಸಿ ಮತ್ತೆ ನೋಡಿ.'
                : 'Reset search or filters to view all active neighbourhood shops.'}
            </p>
            <button
              type="button"
              onClick={() => {
                if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
                setSearchInput('');
                setDebouncedSearch('');
                setCategoryId('all');
                setOpenOnly(false);
              }}
              className="mt-4 min-h-11 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B]"
            >
              {isKn ? 'ಎಲ್ಲಾ ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ' : 'Clear all filters'}
            </button>
          </section>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3.5 lg:grid-cols-3">
              {rankedStores.map((store) => {
                const storeName = sanitizeCustomerDisplayLabel(
                  (isKn ? store.name.kn : store.name.en) || store.name.en,
                  isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
                );
                const storeAvail = evaluateStoreAvailability(store, locale);
                return (
                  <Link
                    key={store.id}
                    href={`/${locale}/store/${store.id}`}
                    prefetch
                    className="group block w-full min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                  >
                    <div
                      className="flex h-full flex-col justify-between rounded-2xl border border-line bg-surface p-3 transition hover:border-line-strong sm:p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            {store.logoUrl ? (
                              <img
                                src={store.logoUrl}
                                alt={storeName}
                                className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 object-cover"
                              />
                            ) : (
                              <div
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 dark:bg-blue-500/15 text-[#1E3A8A] dark:text-blue-300"
                                style={
                                  store.accentHex
                                    ? { backgroundColor: `${store.accentHex}18`, color: store.accentHex }
                                    : undefined
                                }
                              >
                                <Store className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <h2
                                title={storeName}
                                className="line-clamp-2 break-words text-sm font-extrabold leading-snug text-slate-950 dark:text-slate-50 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-300 sm:text-base"
                              >
                                {storeName}
                              </h2>
                              <p className="mt-0.5 flex items-center gap-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                                <MapPin className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                                <span className="truncate">
                                  {!storeAvail.isOpen && storeAvail.nextEventLabel
                                    ? storeAvail.nextEventLabel
                                    : `${store.addressLine || store.cityId} · ${store.itemCount || 0} ${
                                        isKn ? 'ಉತ್ಪನ್ನಗಳು' : 'items'
                                      }`}
                                </span>
                              </p>
                            </div>
                          </div>

                          <StatusPill tone={storeAvail.isOpen ? 'success' : 'accent'}>
                            {storeAvail.isOpen
                              ? isKn
                                ? 'ತೆರೆದಿದೆ'
                                : 'Open'
                              : isKn
                                ? 'ಮುಚ್ಚಿದೆ'
                                : 'Closed'}
                          </StatusPill>
                        </div>

                        {(store.maxDiscountPercent || 0) > 0 && (
                          <div className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                            <BadgePercent className="h-3 w-3 shrink-0 text-[#10B981]" aria-hidden="true" />
                            {isKn
                              ? `${store.maxDiscountPercent}% ವರೆಗೆ ಉಳಿತಾಯ`
                              : `Up to ${store.maxDiscountPercent}% OFF`}
                          </div>
                        )}

                        {store.topCategoryIds && store.topCategoryIds.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {store.topCategoryIds.slice(0, 3).map((cid) => (
                              <span
                                key={cid}
                                className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                              >
                                {catNameById.get(cid) || cid}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {store.hasOwnDelivery && (
                            <span className="inline-flex items-center gap-1">
                              <Truck className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                              {store.freeDeliveryMinCart > 0
                                ? isKn
                                  ? `₹${store.freeDeliveryMinCart}+ ಉಚಿತ ಡೆಲಿವರಿ`
                                  : `Free delivery ₹${store.freeDeliveryMinCart}+`
                                : isKn
                                  ? `ಡೆಲಿವರಿ ₹${store.deliveryFee}`
                                  : `Delivery ₹${store.deliveryFee}`}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
                            {isKn
                              ? `ಪಿಕಪ್ ~${store.pickupPrepMinutes ?? 15} ನಿ.`
                              : `Pickup ~${store.pickupPrepMinutes ?? 15}m`}
                          </span>
                          {store.minOrderValue > 0 && (
                            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              {isKn ? `ಕನಿಷ್ಠ ₹${store.minOrderValue}` : `Min ₹${store.minOrderValue}`}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                        <span className="truncate text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {store.itemCount ? `${store.itemCount} ${isKn ? 'ಉತ್ಪನ್ನಗಳು' : store.itemCount === 1 ? 'item' : 'items'}` : isKn ? 'ಅಂಗಡಿ' : 'Verified'}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 transition group-hover:translate-x-0.5">
                          <span>{isKn ? 'ಅಂಗಡಿ ತೆರೆಯಿರಿ' : 'Shop Store'}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            {hasMore && nextCursor && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadStoresPage(nextCursor, true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-white dark:bg-slate-900 px-5 py-2 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 shadow-2xs transition hover:bg-blue-50 dark:hover:bg-blue-900/45 disabled:opacity-50"
                >
                  {loadingMore
                    ? isKn
                      ? 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...'
                      : 'Loading more stores...'
                    : isKn
                      ? 'ಇನ್ನಷ್ಟು ಅಂಗಡಿಗಳನ್ನು ತೋರಿಸಿ'
                      : 'Load More Stores'}
                </button>
              </div>
            )}
          </>
        )}

        <HyloTrustFooter locale={locale} variant="customer" className="mt-8" />
      </main>

      <CustomerBottomDock locale={locale} activeTab="home" user={user} userRole={user?.role || 'customer'} />
    </div>
  );
}
