'use client';

import { VoiceSearchButton } from '@/components/storefront/VoiceSearchButton';
import { formatStandardUnit, shouldShowUnitLabel } from '@/lib/catalog/display-helpers';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpDown,
  Clock3,
  Eye,
  Flame,
  Search,
  Sparkles,
  Store,
  Tag,
  X,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { DiscoveryProductCard } from '@/components/storefront/DiscoveryProductCard';
import {
  clearRecentSearchesForUser,
  clearRecentlyViewed,
  RECENT_SEARCHES_EVENT,
  RECENTLY_VIEWED_EVENT,
  readRecentSearches,
  readRecentlyViewed,
  recordRecentSearch,
  removeRecentlyViewed,
  type RecentlyViewedEntry,
} from '@/lib/customer/recentlyViewed';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import type { CategoryConfig } from '@/types/admin';
import type { CatalogSearchItem, PublicStoreSummary } from '@/types/inventory';

type SortOption = 'relevance' | 'price_asc' | 'price_desc' | 'discount_desc';

interface Props {
  locale: 'en' | 'kn';
  cityId: string;
  returnTo: string;
  queryText: string;
  onQueryChange: (nextQuery: string) => void;
  searchHits: CatalogSearchItem[];
  allItems: CatalogSearchItem[];
  stores?: PublicStoreSummary[];
  categories: CategoryConfig[];
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  onQuickPreview?: (item: CatalogSearchItem) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export const StorefrontSearchBar = memo(function StorefrontSearchBar({
  locale,
  cityId,
  returnTo,
  queryText,
  onQueryChange,
  onClearImmediate,
  allItems,
  stores = [],
  categories,
  selectedCategory,
  onSelectCategory,
  inputRef,
  placeholder,
}: Omit<Props, 'searchHits' | 'onQuickPreview'> & {
  onClearImmediate?: () => void;
  placeholder?: string;
}) {
  const isKn = locale === 'kn';
  const { user, ready: authReady } = useAuthSession();
  const uid = authReady ? user?.uid : undefined;
  const [focused, setFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [recentlyViewedEntries, setRecentlyViewedEntries] = useState<RecentlyViewedEntry[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedInputRef = inputRef ?? localInputRef;

  useEffect(() => {
    const syncStorage = () => {
      setRecentSearches(readRecentSearches(uid));
      setRecentlyViewedEntries(readRecentlyViewed(uid));
    };
    queueMicrotask(syncStorage);
    window.addEventListener(RECENTLY_VIEWED_EVENT, syncStorage);
    window.addEventListener(RECENT_SEARCHES_EVENT, syncStorage);
    window.addEventListener('storage', syncStorage);
    return () => {
      window.removeEventListener(RECENTLY_VIEWED_EVENT, syncStorage);
      window.removeEventListener(RECENT_SEARCHES_EVENT, syncStorage);
      window.removeEventListener('storage', syncStorage);
    };
  }, [uid]);

  useEffect(() => {
    if (!focused) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
        resolvedInputRef.current?.blur();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocused(false);
        resolvedInputRef.current?.blur();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [focused, resolvedInputRef]);

  const persistRecentSearch = (term: string) => {
    const next = recordRecentSearch(uid, term);
    setRecentSearches(next);
  };

  const clearRecentSearches = () => {
    clearRecentSearchesForUser(uid);
    setRecentSearches([]);
  };

  const itemById = useMemo(() => {
    const map = new Map<string, CatalogSearchItem>();
    for (const item of allItems) {
      map.set(item.id, item);
    }
    return map;
  }, [allItems]);

  const resolvedRecentlyViewed = useMemo(() => {
    return recentlyViewedEntries
      .map((entry) => {
        const live = itemById.get(entry.itemId);
        return {
          entry,
          live,
          name: sanitizeCustomerDisplayLabel(
            (isKn ? live?.nameKn || entry.nameKn : live?.nameEn || entry.nameEn) || entry.nameEn,
            isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
          ),
          imageUrl: live?.imageUrl ? resolveProductImage(live.imageUrl, 'thumbnail') : '',
          sellingPrice: live?.sellingPrice ?? null,
          isAvailable: live ? live.storeIsOpen : true,
        };
      })
      .filter((x) => Boolean(x.name))
      .slice(0, 8);
  }, [itemById, isKn, recentlyViewedEntries]);

  // Popular searches derived strictly from real top-selling/viewed items in this city
  const popularTerms = useMemo(() => {
    const ranked = [...allItems]
      .sort(
        (a, b) =>
          b.salesCount * 5 +
          b.recentSalesCount * 6 +
          b.cartAddCount * 2 +
          b.viewCount +
          b.discountPercent -
          (a.salesCount * 5 +
            a.recentSalesCount * 6 +
            a.cartAddCount * 2 +
            a.viewCount +
            a.discountPercent)
      )
      .slice(0, 12);

    const seen = new Set<string>();
    const terms: string[] = [];
    for (const item of ranked) {
      const label = sanitizeCustomerDisplayLabel(
        ((isKn ? item.nameKn : item.nameEn) || item.nameEn).trim(),
        isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
      );
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      terms.push(label);
      if (terms.length >= 6) break;
    }
    return terms;
  }, [allItems, isKn]);

  // Instant store matches while typing (case-insensitive substring on name EN/KN, category, address)
  const matchingStoreSuggestions = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q || stores.length === 0) return [];
    return stores
      .filter((st) => {
        const hay = `${st.name.en} ${st.name.kn || ''} ${st.storeCategory || ''} ${st.addressLine || ''} ${st.landmark || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => Number(b.isOpen) - Number(a.isOpen))
      .slice(0, 5);
  }, [stores, queryText]);

  // Autocomplete product name matches while typing
  const autocompleteSuggestions = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    return allItems
      .filter((item) => {
        const en = item.nameEn.toLowerCase();
        const kn = item.nameKn.toLowerCase();
        return en.includes(q) || kn.includes(q) || item.searchTokensText.toLowerCase().includes(q);
      })
      .slice(0, 5);
  }, [allItems, queryText]);

  const showSuggestions =
    focused &&
    (matchingStoreSuggestions.length > 0 ||
      autocompleteSuggestions.length > 0 ||
      recentSearches.length > 0 ||
      resolvedRecentlyViewed.length > 0 ||
      popularTerms.length > 0);

  return (
    <div ref={containerRef} className="relative w-full">
      {showSuggestions && (
        <div
          aria-hidden="true"
          onClick={() => {
            setFocused(false);
            resolvedInputRef.current?.blur();
          }}
          className="fixed inset-0 z-30 bg-slate-950/15"
        />
      )}
      <div className="relative z-40">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            persistRecentSearch(queryText);
            setFocused(false);
          }}
          className="relative flex h-11 items-center rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 shadow-sm transition-colors focus-within:border-[#1E3A8A]/60 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:ring-2 focus-within:ring-[#1E3A8A]/10"
        >
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={resolvedInputRef}
            type="text"
            autoComplete="off"
            value={queryText}
            onFocus={() => setFocused(true)}
            onChange={(e) => {
              onQueryChange(e.target.value);
              setFocused(true);
            }}
            placeholder={
              placeholder ||
              (isKn
                ? 'ಅಂಗಡಿ ಅಥವಾ ಉತ್ಪನ್ನ ಹುಡುಕಿ...'
                : 'Search stores or products...')
            }
            aria-label={isKn ? 'ಅಂಗಡಿಗಳು, ಹೋಟೆಲ್ ಅಥವಾ ಉತ್ಪನ್ನ ಹುಡುಕಿ' : 'Search stores, hotels, items, or categories'}
            className="h-full w-full min-w-0 border-0 bg-transparent py-1.5 pr-22 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-ellipsis placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => {
                if (onClearImmediate) onClearImmediate();
                else onQueryChange('');
                setFocused(true);
                resolvedInputRef.current?.focus();
              }}
              aria-label={isKn ? 'ಹುಡುಕಾಟ ಅಳಿಸಿ' : 'Clear search'}
              className="absolute top-1/2 right-11 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:text-slate-100 focus-visible:outline-2"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <div className="absolute top-1/2 right-1.5 -translate-y-1/2">
            <VoiceSearchButton
              locale={locale}
              onTranscript={(text) => {
                onQueryChange(text);
                persistRecentSearch(text);
                setFocused(true);
                resolvedInputRef.current?.focus();
              }}
            />
          </div>
        </form>
      </div>

      {showSuggestions && (
        <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[72svh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xl">
          {matchingStoreSuggestions.length > 0 && (
            <div className="mb-3">
              <p className="mb-1.5 text-xs font-extrabold tracking-wider text-slate-400 uppercase">
                {isKn ? 'ಹೊಂದಾಣಿಕೆಯಾಗುವ ಅಂಗಡಿಗಳು' : 'Matching Stores'}
              </p>
              <div className="space-y-1.5">
                {matchingStoreSuggestions.map((st) => {
                  const sName = sanitizeCustomerDisplayLabel(
                    (isKn ? st.name.kn : st.name.en) || st.name.en,
                    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
                  );
                  return (
                    <Link
                      key={st.id}
                      href={`/${locale}/store/${encodeURIComponent(st.id)}`}
                      onClick={() => {
                        persistRecentSearch(queryText);
                        setFocused(false);
                      }}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/70 px-2.5 py-2 transition hover:border-[#1E3A8A]/40 hover:bg-blue-50/50"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A]/10 dark:bg-blue-500/15 text-[#1E3A8A] dark:text-blue-300">
                          <Store className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                            {sName}
                          </span>
                          <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {st.storeCategory || st.addressLine || cityId}
                          </span>
                        </span>
                      </span>
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          st.isOpen
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/80 dark:ring-emerald-800/60'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {st.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {autocompleteSuggestions.length > 0 && (
            <div className="mb-3">
              <p className="mb-1.5 text-xs font-extrabold tracking-wider text-slate-400 uppercase">
                {isKn ? 'ತ್ವರಿತ ಸಲಹೆಗಳು' : 'Instant Suggestions'}
              </p>
              <div className="space-y-1">
                {autocompleteSuggestions.map((item) => {
                  const label = sanitizeCustomerDisplayLabel(
                    (isKn ? item.nameKn : item.nameEn) || item.nameEn,
                    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onQueryChange(label);
                        persistRecentSearch(label);
                        setFocused(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{label}</span>
                        {shouldShowUnitLabel(label, item.unit) && (
                          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                            ({formatStandardUnit(item.unit)})
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                        ₹{item.sellingPrice}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!queryText.trim() && recentSearches.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold tracking-wider text-slate-400 uppercase">
                  <Clock3 className="h-3 w-3" />
                  {isKn ? 'ಇತ್ತೀಚಿನ ಹುಡುಕಾಟಗಳು' : 'Recent Searches'}
                </span>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="text-xs font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {isKn ? 'ತೆರವುಗೊಳಿಸಿ' : 'Clear'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      onQueryChange(term);
                      setFocused(false);
                    }}
                    className="rounded-full border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-[#1E3A8A] dark:hover:border-blue-400 hover:text-[#1E3A8A] dark:hover:text-blue-300"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!queryText.trim() && resolvedRecentlyViewed.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold tracking-wider text-slate-400 uppercase">
                  <Eye className="h-3 w-3 text-[#1E3A8A] dark:text-blue-300" />
                  {isKn ? 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದ ಉತ್ಪನ್ನಗಳು' : 'Recently Viewed'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearRecentlyViewed(uid);
                    setRecentlyViewedEntries([]);
                  }}
                  className="text-xs font-bold text-slate-400 hover:text-rose-600"
                >
                  {isKn ? 'ಎಲ್ಲಾ ಅಳಿಸಿ' : 'Clear all'}
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {resolvedRecentlyViewed.map(({ entry, name, imageUrl, sellingPrice, isAvailable }) => {
                  const href = `/${locale}/store/${encodeURIComponent(entry.storeId)}/product/${encodeURIComponent(entry.itemId)}?city=${encodeURIComponent(cityId)}&returnTo=${encodeURIComponent(returnTo)}`;
                  return (
                    <div
                      key={`${entry.storeId}:${entry.itemId}`}
                      className="group relative flex w-44 shrink-0 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-2 transition hover:border-[#1E3A8A]/40 hover:bg-white dark:hover:bg-slate-800"
                    >
                      <Link
                        href={href}
                        onClick={() => setFocused(false)}
                        className="flex min-w-0 flex-1 items-center gap-2 pr-4"
                      >
                        <HyloShimmerImage
                          src={imageUrl}
                          fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
                          alt={name}
                          className="h-10 w-10 shrink-0 rounded-lg bg-white dark:bg-slate-900"
                          imgClassName="object-contain p-0.5"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-300">
                            {name}
                          </p>
                          <p className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                            {sellingPrice !== null
                              ? `₹${sellingPrice}`
                              : isKn
                                ? 'ಬೆಲೆ ನೋಡಿ'
                                : 'View item'}
                            {!isAvailable && (
                              <span className="ml-1 text-xs font-semibold text-rose-600">
                                {isKn ? '• ಲಭ್ಯವಿಲ್ಲ' : '• Unavail'}
                              </span>
                            )}
                          </p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        aria-label={isKn ? `${name} ತೆಗೆಯಿರಿ` : `Remove ${name}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setRecentlyViewedEntries(
                            removeRecentlyViewed(uid, entry.storeId, entry.itemId)
                          );
                        }}
                        className="absolute top-1.5 right-1.5 rounded-md p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {popularTerms.length > 0 && (
            <div className="mb-3">
              <p className="mb-1.5 inline-flex items-center gap-1 text-xs font-extrabold tracking-wider text-slate-400 uppercase">
                <Flame className="h-3 w-3 text-[#F59E0B]" />
                {isKn ? 'ಜನಪ್ರಿಯ ಹುಡುಕಾಟಗಳು' : 'Popular Nearby'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {popularTerms.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      onQueryChange(term);
                      persistRecentSearch(term);
                      setFocused(false);
                    }}
                    className="rounded-full border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/35 px-3 py-1 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {categories.length > 0 && (
            <div>
              <p className="mb-1.5 inline-flex items-center gap-1 text-xs font-extrabold tracking-wider text-slate-400 uppercase">
                <Tag className="h-3 w-3 text-[#1E3A8A] dark:text-blue-300" />
                {isKn ? 'ವರ್ಗಗಳಿಂದ ಹುಡುಕಿ' : 'Suggested Categories'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {categories.slice(0, 6).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onSelectCategory(selectedCategory === cat.id ? '' : cat.id);
                      setFocused(false);
                    }}
                    className="rounded-full bg-blue-50 dark:bg-blue-950/45 px-3 py-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-100"
                  >
                    {(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export function StorefrontSearchResults({
  locale,
  cityId,
  returnTo,
  queryText,
  onQueryChange,
  searchHits,
  allItems,
  stores = [],
  categories,
  selectedCategory,
  onSelectCategory,
  onQuickPreview,
}: Omit<Props, 'inputRef'>) {
  const isKn = locale === 'kn';
  const [sortBy, setSortBy] = useState<SortOption>('relevance');
  const [openStoresOnly, setOpenStoresOnly] = useState(false);

  const matchingStores = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q || stores.length === 0) return [];
    return stores
      .filter((s) => {
        if (openStoresOnly && !s.isOpen) return false;
        const hay = `${s.name.en} ${s.name.kn} ${s.storeCategory || ''} ${s.addressLine || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 6);
  }, [stores, queryText, openStoresOnly]);

  const filteredAndSortedHits = useMemo(() => {
    let list = [...searchHits];
    if (selectedCategory !== 'all') {
      list = list.filter((i) => i.categoryId === selectedCategory);
    }
    if (openStoresOnly) {
      list = list.filter((i) => i.storeIsOpen);
    }
    if (sortBy === 'price_asc') {
      list.sort((a, b) => a.sellingPrice - b.sellingPrice);
    } else if (sortBy === 'price_desc') {
      list.sort((a, b) => b.sellingPrice - a.sellingPrice);
    } else if (sortBy === 'discount_desc') {
      list.sort((a, b) => b.discountPercent - a.discountPercent || b.savingsInr - a.savingsInr);
    }
    return list;
  }, [openStoresOnly, searchHits, selectedCategory, sortBy]);

  const fallbackPicks = useMemo(
    () =>
      [...allItems]
        .sort((a, b) => b.salesCount + b.discountPercent - (a.salesCount + a.discountPercent))
        .slice(0, 4),
    [allItems]
  );

  return (
    <section className="space-y-4 rounded-3xl border border-[#1E3A8A]/15 dark:border-blue-800/50 bg-white dark:bg-slate-900 p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[#1E3A8A] dark:text-blue-300 sm:text-lg">
            {isKn
              ? `"${queryText}" ಗಾಗಿ ಫಲಿತಾಂಶಗಳು (${filteredAndSortedHits.length})`
              : `Results for "${queryText}" (${filteredAndSortedHits.length})`}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => onQueryChange('')}
          className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {isKn ? 'ಹುಡುಕಾಟ ಮುಚ್ಚಿ' : 'Clear search'}
        </button>
      </div>

      {/* Mobile-friendly Sort & Filter strip */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400">
          <ArrowUpDown className="h-3.5 w-3.5" />
          {isKn ? 'ವಿಂಗಡಿಸಿ:' : 'Sort:'}
        </span>
        {(
          [
            { id: 'relevance', en: 'Relevance', kn: 'ಸೂಕ್ತತೆ' },
            { id: 'discount_desc', en: 'Best Discount', kn: 'ಹೆಚ್ಚು ರಿಯಾಯಿತಿ' },
            { id: 'price_asc', en: 'Price: Low to High', kn: 'ಕಡಿಮೆ ಬೆಲೆ' },
            { id: 'price_desc', en: 'Price: High to Low', kn: 'ಹೆಚ್ಚು ಬೆಲೆ' },
          ] as Array<{ id: SortOption; en: string; kn: string }>
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setSortBy(opt.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
              sortBy === opt.id
                ? 'bg-[#1E3A8A] text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {isKn ? opt.kn : opt.en}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setOpenStoresOnly((v) => !v)}
          className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
            openStoresOnly
              ? 'bg-[#10B981] text-white'
              : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          {isKn ? 'ತೆರೆದಿರುವ ಅಂಗಡಿಗಳು ಮಾತ್ರ' : 'Open Stores Only'}
        </button>
      </div>

      {matchingStores.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isKn ? 'ಹೊಂದಾಣಿಕೆಯಾಗುವ ಮಳಿಗೆಗಳು' : 'Matching Stores & Hotels'}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {matchingStores.map((st) => (
              <Link
                key={st.id}
                href={`/${locale}/store/${encodeURIComponent(st.id)}`}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 transition hover:border-[#1E3A8A] dark:hover:border-blue-400"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                    {(isKn ? st.name.kn : st.name.en) || st.name.en}
                  </p>
                  <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                    {st.storeCategory || st.addressLine || cityId} · ~{st.pickupPrepMinutes ?? 15}m pickup
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-extrabold ${
                    st.isOpen ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {filteredAndSortedHits.length === 0 ? (
        <div className="space-y-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-5">
          <div className="text-center">
            <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {isKn
                ? `"${queryText}" ಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಉತ್ಪನ್ನಗಳು ಸಿಗಲಿಲ್ಲ.`
                : `No exact matches for "${queryText}"`}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isKn
                ? 'ಈ ಜನಪ್ರಿಯ ಆಯ್ಕೆಗಳು ಅಥವಾ ವರ್ಗಗಳನ್ನು ಪ್ರಯತ್ನಿಸಿ:'
                : 'Try clearing filters or explore these popular local picks instead:'}
            </p>
            {categories.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {categories.slice(0, 5).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onQueryChange('');
                      onSelectCategory(cat.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 ring-1 ring-slate-200 dark:ring-slate-700 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                  >
                    <Sparkles className="h-3 w-3 text-[#F59E0B]" />
                    {(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en}
                  </button>
                ))}
              </div>
            )}
          </div>

          {fallbackPicks.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {fallbackPicks.map((item) => (
                <DiscoveryProductCard
                  key={item.id}
                  item={item}
                  locale={locale}
                  cityId={cityId}
                  returnTo={returnTo}
                  onQuickPreview={onQuickPreview}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {filteredAndSortedHits.map((hit) => (
            <DiscoveryProductCard
              key={hit.id}
              item={hit}
              locale={locale}
              cityId={cityId}
              returnTo={returnTo}
              onQuickPreview={onQuickPreview}
            />
          ))}
        </div>
      )}
    </section>
  );
}
