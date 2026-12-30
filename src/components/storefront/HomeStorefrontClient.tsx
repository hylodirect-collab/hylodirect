'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { isTopRated, resolveOrderRatingCount } from '@/lib/ratings/constants';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Apple,
  ArrowRight,
  Baby,
  BadgePercent,
  BookOpen,
  CakeSlice,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flower2,
  Gamepad2,
  Gift,
  Home,
  LayoutGrid,
  LogOut,
  MapPin,
  Megaphone,
  PawPrint,
  PencilLine,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sprout,
  Star,
  Store,
  Tag,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import {
  resolveStoreVertical,
  type StoreVerticalId,
} from '@/lib/store/verticals';
import {
  buildHomeCategoryTiles,
  type HomeCategoryIconKey,
  type HomeCategoryLabels,
  type HomeCategoryTile,
} from '@/lib/catalog/home-category-tiles';
import { StoreDirectoryCard, type StorePopularPreview } from '@/components/storefront/StoreDirectoryCard';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart } from '@/components/customer/CartProvider';
import { apiFetch } from '@/lib/api/client';
import { fetchJsonWithTtlCache } from '@/lib/client/ttl-fetch-cache';
import { formatInr } from '@/lib/format/currency';
import { DEFAULT_MERCHANDISING_CONFIG } from '@/lib/merchandising/defaults';
import { consolidateCatalogItems } from '@/lib/catalog/consolidateCatalogItems';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import {
  RECENTLY_VIEWED_EVENT,
  readRecentlyViewed,
  recordRecentlyViewed,
} from '@/lib/customer/recentlyViewed';
import {
  readStoredWorkspace,
} from '@/lib/navigation/workspace';
import {
  createBilingualSearchIndex,
  fetchCityCatalogWithIndexedDB,
  invalidateCityCatalogCache,
  peekSyncCityCatalog,
  searchCatalogWithPlanBoost,
  seedCityCatalogMemoryCache,
} from '@/lib/search/cityCatalogSearch';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { CityConfig } from '@/types/admin';
import { CatalogSearchItem, CityCatalogBundle } from '@/types/inventory';
import type { PublicOfferCard } from '@/types/promotional-offers';
import type { SellerOfferBanner } from '@/types/phase4';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { NotificationsBellDrawer } from '@/components/common/NotificationsBellDrawer';
import { HeaderSettingsPopover } from '@/components/customer/HeaderSettingsPopover';
import { RoleExperienceSwitcher } from '@/components/common/RoleExperienceSwitcher';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import {
  HyloBannerSkeleton,
  HyloProductListingSkeleton,
} from '@/components/common/HyloSkeletons';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { CategoryDiscoveryStrip } from '@/components/storefront/CategoryDiscoveryStrip';
import { DealsAndOffersSection } from '@/components/storefront/DealsAndOffersSection';
import { DiscoveryProductCard } from '@/components/storefront/DiscoveryProductCard';
import { HowItWorksStrip } from '@/components/storefront/HowItWorksStrip';
import { ProductCarouselSection } from '@/components/storefront/ProductCarouselSection';
import {
  PersonalizedShelvesSection,
  type RecommendationsShelvesPayload,
} from '@/components/storefront/PersonalizedShelvesSection';
import { QuickProductPreviewModal } from '@/components/storefront/QuickProductPreviewModal';
import { GuestLoginPromptModal } from '@/components/storefront/GuestLoginPromptModal';
import {
  readSavedTownChoice,
  saveTownChoice,
  TownDetectionPrompt,
} from '@/components/storefront/TownDetectionPrompt';
import { trackProductInteraction } from '@/lib/ranking/personalizationTracker';
import {
  rankStoresForUser,
  type StoreRankingUserProfile,
} from '@/lib/ranking/storeRanking';
import {
  StorefrontSearchBar,
  StorefrontSearchResults,
} from '@/components/storefront/StorefrontSearchExperience';

interface HomeStorefrontClientProps {
  initialBundle?: CityCatalogBundle | null;
  initialOffers?: PublicOfferCard[];
}

export function HomeStorefrontClient({
  initialBundle = null,
  initialOffers = [],
}: HomeStorefrontClientProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';
  const hd = useTranslations('homeDiscovery');
  const router = useRouter();
  const searchParams = useSearchParams();

  const { user, ready: authReady, logout } = useAuthSession();
  const { cart, totalCount: cartCount, subtotal: cartSubtotal } = useCart();
  const activeCartStoreId = cart && cart.items.length > 0 ? cart.storeId : null;
  const userExperiences = user
    ? user.experiences ??
      {
        customer: Array.isArray(user.roles) ? user.roles.includes('customer') : user.role !== 'admin',
        storeOwner: Array.isArray(user.roles) ? user.roles.includes('vendor') : user.role === 'vendor',
        admin: Array.isArray(user.roles) ? user.roles.includes('admin') : user.role === 'admin',
      }
    : { customer: false, storeOwner: false, admin: false };

  const { config: publicConfig } = usePublicConfig();
  const cities = useMemo<CityConfig[]>(
    () =>
      Object.values(publicConfig.cities || {})
        .filter((c) => c.isActive)
        .map((c) => ({
          id: c.id,
          name: c.name,
          pincodes: c.pincodes,
          systemDeliveryFee: c.systemDeliveryFee,
          autoCancelMinutes: c.autoCancelMinutes,
          isActive: c.isActive,
          updatedAt: publicConfig.updatedAt || '',
        })),
    [publicConfig.cities, publicConfig.updatedAt]
  );
  const initialCityId = initialBundle?.cityId || '';
  const [selectedCityId, setSelectedCityId] = useState(initialCityId);
  useEffect(() => {
    const saved = readSavedTownChoice();
    if (saved?.cityId && cities.some((c) => c.id === saved.cityId)) {
      queueMicrotask(() => setSelectedCityId((prev) => (prev === saved.cityId ? prev : saved.cityId)));
      return;
    }
    if (!selectedCityId && cities[0]?.id) {
      const firstId = cities[0].id;
      queueMicrotask(() => setSelectedCityId((prev) => prev || firstId));
    }
  }, [cities, selectedCityId]);
  const [bundle, setBundle] = useState<CityCatalogBundle | null>(() => {
    if (initialBundle) return initialBundle;
    if (typeof window !== 'undefined' && initialCityId) {
      return peekSyncCityCatalog(initialCityId, publicConfig.configVersion);
    }
    return null;
  });
  const [loading, setLoading] = useState(!bundle);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const urlQuery = searchParams.get('q') || '';
  const selectedCategory = searchParams.get('category') || 'all';
  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery);
  const searchDebounceRef = useRef<number | null>(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [recommendedCategoryIds, setRecommendedCategoryIds] = useState<string[]>([]);
  const [recommendationShelves, setRecommendationShelves] =
    useState<RecommendationsShelvesPayload | null>(null);
  const [pastOrderedStoreIds, setPastOrderedStoreIds] = useState<string[]>([]);
  const [userRankingProfile, setUserRankingProfile] = useState<StoreRankingUserProfile>(null);
  const [isPersonalized, setIsPersonalized] = useState(false);
  const [publicOffers, setPublicOffers] = useState<PublicOfferCard[]>(initialOffers);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [previewItem, setPreviewItem] = useState<CatalogSearchItem | null>(null);
  const [sellerSpotlights, setSellerSpotlights] = useState<SellerOfferBanner[]>([]);
  const [selectedVertical, setSelectedVertical] = useState<StoreVerticalId>('all');
  const [quickFilters, setQuickFilters] = useState<{
    openNow: boolean;
    freeDelivery: boolean;
    fastPickup: boolean;
    topRated: boolean;
    offers: boolean;
  }>({
    openNow: false,
    freeDelivery: false,
    fastPickup: false,
    topRated: false,
    offers: false,
  });
  const [visibleStoreCount, setVisibleStoreCount] = useState(24);
  const [loadingMoreStores, setLoadingMoreStores] = useState(false);
  const [showClosedStores, setShowClosedStores] = useState(false);
  const [offersExpanded, setOffersExpanded] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  const [townPulse, setTownPulse] = useState<{
    townId: string;
    urgentAlertCount: number;
    activeUpdateCount: number;
    activeFlashDealsCount: number;
    updatedAt: string | null;
    severity: 'calm' | 'advisory' | 'urgent';
  } | null>(null);

  useEffect(() => {
    if (!selectedCityId) return;
    let active = true;
    fetchJsonWithTtlCache(
      `town-summary:${selectedCityId}`,
      async () => {
        const r = await fetch(`/api/v1/town-hub/summary?townId=${encodeURIComponent(selectedCityId)}`);
        return r.ok ? r.json() : null;
      },
      { ttlMs: 2 * 60_000 }
    )
      .then((d: {
        townId?: string;
        urgentAlertCount?: number;
        activeUpdateCount?: number;
        activeFlashDealsCount?: number;
        updatedAt?: string | null;
        severity?: 'calm' | 'advisory' | 'urgent';
      } | null) => {
        if (!active || !d || !d.townId) return;
        setTownPulse({
          townId: d.townId,
          urgentAlertCount: Math.max(0, Number(d.urgentAlertCount ?? 0)),
          activeUpdateCount: Math.max(0, Number(d.activeUpdateCount ?? 0)),
          activeFlashDealsCount: Math.max(0, Number(d.activeFlashDealsCount ?? 0)),
          updatedAt: d.updatedAt ?? null,
          severity:
            d.severity === 'urgent' || d.severity === 'advisory' || d.severity === 'calm'
              ? d.severity
              : 'calm',
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [selectedCityId]);

  useEffect(() => {
    if (!selectedCityId) return;
    let active = true;
    fetch(`/api/v1/storefront/banners?cityId=${encodeURIComponent(selectedCityId)}&placement=homepage_highlight`)
      .then((r) => (r.ok ? r.json() : { banners: [] }))
      .then((d: { banners?: SellerOfferBanner[] }) => {
        if (active) setSellerSpotlights(d.banners || []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [selectedCityId]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!authReady || !user || typeof window === 'undefined') return;
    // On a fresh PWA launch at Customer Home, return verified Admin/Seller users
    // to their persisted last workspace once per browser session.
    const RESTORE_FLAG = 'hylo:ws-restored-once';
    if (window.sessionStorage.getItem(RESTORE_FLAG) === '1') return;
    window.sessionStorage.setItem(RESTORE_FLAG, '1');
    if (window.location.search.trim()) return;
    const savedWs = readStoredWorkspace();
    if (savedWs === 'admin' && user.role === 'admin') {
      router.replace(`/${locale}/admin`);
    } else if (
      savedWs === 'seller' &&
      (user.role === 'vendor' || user.experiences?.storeOwner)
    ) {
      router.replace(`/${locale}/vendor/dashboard`);
    }
  }, [authReady, locale, router, user]);

  useEffect(() => {
    if (initialBundle?.cityId) {
      seedCityCatalogMemoryCache(initialBundle.cityId, initialBundle);
    }
  }, [initialBundle]);

  useEffect(() => {
    if (!authReady) return;
    const syncRecentlyViewed = () => {
      const entries = readRecentlyViewed(user?.uid, 8);
      setRecentlyViewedIds(entries.map((entry) => entry.itemId));
    };
    queueMicrotask(syncRecentlyViewed);
    window.addEventListener(RECENTLY_VIEWED_EVENT, syncRecentlyViewed);
    window.addEventListener('storage', syncRecentlyViewed);
    return () => {
      window.removeEventListener(RECENTLY_VIEWED_EVENT, syncRecentlyViewed);
      window.removeEventListener('storage', syncRecentlyViewed);
    };
  }, [authReady, user?.uid]);

  const getDiscoveryReturnPath = () => {
    const query = searchParams.toString();
    return `/${locale}${query ? `?${query}` : ''}`;
  };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setSearchQuery(urlQuery);
      setDebouncedQuery(urlQuery);
    });
    return () => {
      active = false;
    };
  }, [urlQuery]);

  const syncUrlQueryParam = useCallback(
    (value: string) => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      if (value) params.set('q', value);
      else params.delete('q');
      const query = params.toString();
      const nextUrl = `/${locale}${query ? `?${query}` : ''}`;
      window.history.replaceState(window.history.state, '', nextUrl);
    },
    [locale]
  );

  const handleSearchInputChange = useCallback(
    (val: string) => {
      setSearchQuery(val);
      if (searchDebounceRef.current) {
        window.clearTimeout(searchDebounceRef.current);
      }
      if (!val.trim()) {
        setDebouncedQuery('');
        syncUrlQueryParam('');
        return;
      }
      searchDebounceRef.current = window.setTimeout(() => {
        setDebouncedQuery(val);
        syncUrlQueryParam(val);
      }, 260);
    },
    [syncUrlQueryParam]
  );

  const handleClearSearchImmediate = useCallback(() => {
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setSearchQuery('');
    setDebouncedQuery('');
    syncUrlQueryParam('');
  }, [syncUrlQueryParam]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const updateDiscoveryParam = useCallback(
    (key: 'q' | 'category', value: string) => {
      if (key === 'q') {
        handleSearchInputChange(value);
        return;
      }
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(key, value);
      else params.delete(key);
      const query = params.toString();
      router.replace(`/${locale}${query ? `?${query}` : ''}`, { scroll: false });
    },
    [handleSearchInputChange, locale, router, searchParams]
  );

  useEffect(() => {
    if (cities.length > 0 && (!selectedCityId || !cities.some((c) => c.id === selectedCityId))) {
      const fallback = cities[0].id;
      queueMicrotask(() => setSelectedCityId(fallback));
    }
  }, [cities, selectedCityId]);

  const loadCatalog = async (cityId: string, force = false) => {
    setLoading(true);
    setCatalogError(null);
    try {
      const data = await fetchCityCatalogWithIndexedDB(cityId, force, publicConfig.configVersion);
      setBundle(data);
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : 'Could not load nearby stores.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedCityId) return;
    let active = true;
    const alreadyHasServerBundle =
      Boolean(initialBundle) &&
      selectedCityId === (initialBundle?.cityId || '') &&
      (!publicConfig.configVersion ||
        publicConfig.configVersion === '0' ||
        initialBundle?.configVersion === publicConfig.configVersion);

    if (!alreadyHasServerBundle) {
      void fetchCityCatalogWithIndexedDB(selectedCityId, false, publicConfig.configVersion)
        .then((data) => {
          if (active) {
            setBundle(data);
            setCatalogError(null);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setCatalogError(error instanceof Error ? error.message : 'Could not load nearby stores.');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      queueMicrotask(() => {
        if (active) setLoading(false);
      });
    }

    const onConfigUpdated = () => {
      void invalidateCityCatalogCache(selectedCityId).then(() =>
        fetchCityCatalogWithIndexedDB(selectedCityId, true, publicConfig.configVersion)
          .then((fresh) => {
            if (active) setBundle(fresh);
          })
          .catch(() => undefined)
      );
    };
    window.addEventListener('hylo:config-updated', onConfigUpdated);
    return () => {
      active = false;
      window.removeEventListener('hylo:config-updated', onConfigUpdated);
    };
  }, [selectedCityId, publicConfig.configVersion, initialBundle]);

  const activeCity = cities.find((c) => c.id === selectedCityId);
  const activeCityName =
    (isKn ? activeCity?.name?.kn : activeCity?.name?.en) ||
    activeCity?.name?.en ||
    activeCity?.id ||
    (isKn ? 'ನಿಮ್ಮ ಊರು' : 'Your town');
  const activePincode = activeCity?.pincodes?.[0] || '';

  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setPlaceholderIdx((prev) => (prev + 1) % 4);
    }, 3800);
    return () => window.clearInterval(id);
  }, []);
  const rotatingPlaceholders = [
    hd('searchPlaceholder1'),
    hd('searchPlaceholder2'),
    hd('searchPlaceholder3', { town: activeCityName }),
    hd('searchPlaceholder4'),
  ];
  const activeSearchPlaceholder = rotatingPlaceholders[placeholderIdx] || rotatingPlaceholders[0];

  useEffect(() => {
    if (!selectedCityId) return;
    let active = true;
    const recCacheKey = `rec:${selectedCityId}:${user?.uid || 'guest'}`;
    void fetchJsonWithTtlCache<{
      categoryIds?: string[];
      personalized?: boolean;
      shelves?: RecommendationsShelvesPayload;
      pastOrderedStoreIds?: string[];
      userRankingProfile?: StoreRankingUserProfile;
    }>(
      recCacheKey,
      async () => {
        const r = await apiFetch(
          `/api/v1/customer/recommendations?cityId=${encodeURIComponent(selectedCityId)}`
        );
        if (!r.ok) throw new Error('recommendations_failed');
        return r.json();
      },
      { ttlMs: 3 * 60_000 }
    )
      .then((data) => {
        if (!active) return;
        setRecommendedCategoryIds(Array.isArray(data.categoryIds) ? data.categoryIds : []);
        setRecommendationShelves(data.shelves ?? null);
        setPastOrderedStoreIds(
          Array.isArray(data.pastOrderedStoreIds) ? data.pastOrderedStoreIds : []
        );
        setUserRankingProfile(data.userRankingProfile ?? null);
        setIsPersonalized(Boolean(data.personalized));
      })
      .catch(() => {
        if (active) {
          setRecommendedCategoryIds([]);
          setRecommendationShelves(null);
          setPastOrderedStoreIds([]);
          setUserRankingProfile(null);
        }
      });

    const usingInitialOffers =
      initialOffers.length > 0 &&
      Boolean(initialBundle?.cityId) &&
      selectedCityId === initialBundle?.cityId;

    if (!usingInitialOffers) {
      void fetch(
        `/api/v1/offers/public?audience=customer&placement=customer_landing_carousel&locale=${locale}&pincode=${encodeURIComponent(activePincode)}`
      )
        .then((r) => r.json())
        .then((data: { offers?: PublicOfferCard[] }) => {
          if (active && Array.isArray(data.offers)) {
            setPublicOffers(data.offers);
          }
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [activePincode, locale, selectedCityId, user?.uid, initialOffers.length]);

  const consolidatedItems = useMemo(
    () => consolidateCatalogItems(bundle?.items || []),
    [bundle?.items]
  );

  const searchIndex = useMemo(() => {
    if (consolidatedItems.length === 0) return null;
    return createBilingualSearchIndex(consolidatedItems);
  }, [consolidatedItems]);

  const searchHits = useMemo(() => {
    if (!searchIndex || !debouncedQuery.trim()) return [];
    return searchCatalogWithPlanBoost(searchIndex, debouncedQuery);
  }, [searchIndex, debouncedQuery]);

  const merchandising = bundle?.merchandising || DEFAULT_MERCHANDISING_CONFIG;

  const dedupedSellerSpotlights = useMemo(() => {
    const seenIds = new Set<string>();
    const seenStores = new Set<string>();
    const dedupeByStore = merchandising.dedupeCarouselByStore !== false;
    const maxSlots = merchandising.carouselMaxBanners ?? 8;
    const out: SellerOfferBanner[] = [];
    for (const b of sellerSpotlights) {
      if (!b.id || seenIds.has(b.id)) continue;
      if (dedupeByStore && b.storeId && seenStores.has(b.storeId)) continue;
      seenIds.add(b.id);
      if (b.storeId) seenStores.add(b.storeId);
      out.push(b);
      if (out.length >= maxSlots) break;
    }
    return out;
  }, [sellerSpotlights, merchandising.dedupeCarouselByStore, merchandising.carouselMaxBanners]);

  const bannerBadgeByStoreId = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of dedupedSellerSpotlights) {
      if (b.storeId && (b.badgeText || b.title) && !map.has(b.storeId)) {
        map.set(b.storeId, b.badgeText || b.title);
      }
    }
    return map;
  }, [dedupedSellerSpotlights]);

  const storeCategoryMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    const seen = new Map<string, Set<string>>();
    for (const item of bundle?.items || []) {
      if (!item.storeId || !item.categoryId) continue;
      let set = seen.get(item.storeId);
      if (!set) {
        set = new Set<string>();
        seen.set(item.storeId, set);
      }
      if (!set.has(item.categoryId)) {
        set.add(item.categoryId);
        (map[item.storeId] ||= []).push(item.categoryId);
      }
    }
    return map;
  }, [bundle?.items]);

  const filteredStores = useMemo(() => {
    if (!bundle) return [];
    let list = bundle.stores;

    if (selectedCategory !== 'all') {
      const storeIdsWithCategory = new Set(
        bundle.items.filter((i) => i.categoryId === selectedCategory).map((i) => i.storeId)
      );
      list = list.filter((s) => storeIdsWithCategory.has(s.id));
    }

    if (selectedVertical !== 'all') {
      list = list.filter((s) => resolveStoreVertical(s) === selectedVertical);
    }

    if (quickFilters.openNow) {
      list = list.filter((s) => evaluateStoreAvailability(s, locale).isOpen);
    }
    if (quickFilters.freeDelivery) {
      list = list.filter(
        (s) => s.hasOwnDelivery && (s.deliveryFee === 0 || s.freeDeliveryMinCart > 0)
      );
    }
    if (quickFilters.fastPickup) {
      list = list.filter((s) => (s.pickupPrepMinutes ?? 15) <= 20);
    }
    if (quickFilters.topRated) {
      list = list.filter((s) => isTopRated(s.averageRating, resolveOrderRatingCount(s)));
    }
    if (quickFilters.offers) {
      list = list.filter(
        (s) => (s.maxDiscountPercent || 0) > 0 || bannerBadgeByStoreId.has(s.id)
      );
    }

    return rankStoresForUser(
      list,
      user ? (userRankingProfile ?? { uid: user.uid }) : null,
      {
        cityId: selectedCityId,
        activeCartStoreId,
        pastOrderedStoreIds,
        storeCategoryMap,
      }
    );
  }, [
    bundle,
    selectedCategory,
    selectedVertical,
    quickFilters,
    locale,
    bannerBadgeByStoreId,
    user,
    userRankingProfile,
    selectedCityId,
    activeCartStoreId,
    pastOrderedStoreIds,
    storeCategoryMap,
  ]);

  const paginatedStores = useMemo(
    () => filteredStores.slice(0, visibleStoreCount),
    [filteredStores, visibleStoreCount]
  );

  const openStores = useMemo(
    () => paginatedStores.filter((s) => evaluateStoreAvailability(s, locale).isOpen),
    [paginatedStores, locale]
  );

  const closedStores = useMemo(
    () => paginatedStores.filter((s) => !evaluateStoreAvailability(s, locale).isOpen),
    [paginatedStores, locale]
  );

  // Build in-memory popular item thumbnails per store from bundle.items (0 extra Firestore reads!)
  const popularPreviewsByStoreId = useMemo(() => {
    const map = new Map<string, StorePopularPreview[]>();
    const items = bundle?.items || [];
    for (const item of items) {
      if (!item.storeId || !item.imageUrl) continue;
      const list = map.get(item.storeId) || [];
      if (list.length >= 10) continue;
      if (list.some((x) => x.id === item.id)) continue;
      list.push({
        id: item.id,
        name: (isKn ? item.nameKn : item.nameEn) || item.nameEn,
        imageUrl: item.imageUrl,
        price: item.sellingPrice,
      });
      map.set(item.storeId, list);
    }
    return map;
  }, [bundle?.items, isKn]);

  const toggleQuickFilter = (key: keyof typeof quickFilters) => {
    setQuickFilters((prev) => ({ ...prev, [key]: !prev[key] }));
    setVisibleStoreCount(12);
  };

  const categoryFilteredItems = useMemo(() => {
    if (consolidatedItems.length === 0 || selectedCategory === 'all') return [];
    return consolidatedItems
      .filter((i) => i.categoryId === selectedCategory)
      .sort(
        (a, b) =>
          Number(b.storeIsOpen) - Number(a.storeIsOpen) ||
          b.discountPercent - a.discountPercent ||
          b.salesCount - a.salesCount
      );
  }, [consolidatedItems, selectedCategory]);

  const collections = useMemo(() => {
    const items = consolidatedItems;
    const openFirst = (a: CatalogSearchItem, b: CatalogSearchItem) =>
      Number(b.storeIsOpen) - Number(a.storeIsOpen);

    const pinnedBest = new Set(merchandising.pinnedBestValueIds || []);
    const bestValue = [...items]
      .filter(
        (i) =>
          pinnedBest.has(i.id) ||
          i.discountPercent >= merchandising.minDiscountForBestValue ||
          i.savingsInr >= 10
      )
      .sort(
        (a, b) =>
          (pinnedBest.has(b.id) ? 1 : 0) - (pinnedBest.has(a.id) ? 1 : 0) ||
          openFirst(a, b) ||
          b.discountPercent - a.discountPercent ||
          b.savingsInr - a.savingsInr
      );

    const pinnedTrend = new Set(merchandising.pinnedTrendingIds || []);
    const trendingNow = [...items]
      .filter(
        (i) =>
          pinnedTrend.has(i.id) ||
          i.recentSalesCount > 0 ||
          i.cartAddCount > 0 ||
          i.viewCount >= 3
      )
      .sort(
        (a, b) =>
          (pinnedTrend.has(b.id) ? 1 : 0) - (pinnedTrend.has(a.id) ? 1 : 0) ||
          openFirst(a, b) ||
          b.recentSalesCount * 5 +
            b.cartAddCount * 3 +
            b.viewCount -
            (a.recentSalesCount * 5 + a.cartAddCount * 3 + a.viewCount)
      );

    const bestsellers = [...items]
      .filter((i) => i.salesCount > 0 || i.reviewCount > 0)
      .sort(
        (a, b) =>
          openFirst(a, b) ||
          b.salesCount - a.salesCount ||
          (b.averageRating || 0) - (a.averageRating || 0)
      );

    const newArrivals = [...items]
      .filter((i) => Boolean(i.updatedAt))
      .sort((a, b) => openFirst(a, b) || b.updatedAt.localeCompare(a.updatedAt));

    const categoryRank = new Map(recommendedCategoryIds.map((id, idx) => [id, idx]));
    const personalized = [...items].sort((a, b) => {
      const rankA = categoryRank.get(a.categoryId);
      const rankB = categoryRank.get(b.categoryId);
      const scoreA =
        (rankA === undefined ? 100 : rankA) * 100 +
        (a.storeIsOpen ? 0 : 25) -
        a.searchBoostWeight * 4 -
        a.discountPercent * 0.2;
      const scoreB =
        (rankB === undefined ? 100 : rankB) * 100 +
        (b.storeIsOpen ? 0 : 25) -
        b.searchBoostWeight * 4 -
        b.discountPercent * 0.2;
      return scoreA - scoreB;
    });

    const itemMap = new Map(items.map((i) => [i.id, i]));
    const recentlyViewed = recentlyViewedIds
      .map((id) => itemMap.get(id))
      .filter((x): x is CatalogSearchItem => Boolean(x));

    const discountedDeals = [...items]
      .filter((i) => i.discountPercent > 0)
      .sort((a, b) => openFirst(a, b) || b.discountPercent - a.discountPercent);

    return {
      bestValue,
      trendingNow,
      bestsellers,
      newArrivals,
      personalized,
      recentlyViewed,
      discountedDeals,
    };
  }, [consolidatedItems, merchandising, recentlyViewedIds, recommendedCategoryIds]);

  const handleQuickPreview = (item: CatalogSearchItem) => {
    recordRecentlyViewed(user?.uid, {
      storeId: item.storeId,
      itemId: item.id,
      nameEn: item.nameEn,
      nameKn: item.nameKn,
    });
    void trackProductInteraction({
      type: 'PRODUCT_VIEW',
      itemId: item.id,
      storeId: item.storeId,
      categoryId: item.categoryId || 'general',
      masterItemId: item.masterItemId,
      price: item.sellingPrice,
      userId: user?.uid,
    });
    setPreviewItem(item);
  };

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of bundle?.categories || []) {
      map.set(c.id, (isKn ? c.name?.kn : c.name?.en) || c.name?.en);
    }
    return map;
  }, [bundle?.categories, isKn]);

  const returnTo = getDiscoveryReturnPath();

  // Enforce clean homepage hierarchy: Hero Banners -> Shop by Stores -> Value/Activity sections (no inline category strip or duplicate trust bar)
  const orderedSections = useMemo(() => {
    const active = merchandising.sections.filter(
      (sec) => sec.enabled && sec.id !== 'categories'
    );
    const priorityRank = (id: string) =>
      id === 'hero_banners' ? 0 : id === 'trusted_stores' ? 1 : 2;
    return [...active].sort((a, b) => priorityRank(a.id) - priorityRank(b.id));
  }, [merchandising.sections]);

  return (
    <div className="bg-canvas text-ink min-h-screen w-full max-w-full overflow-x-clip pb-32 sm:pb-24">
      {/* Compact Conversion-Focused Sticky Header */}
      <header ref={headerRef} className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-1.5 sm:gap-3 sm:px-6 sm:py-2">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href={`/${locale}`}
              className="flex shrink-0 items-center gap-1.5 rounded-xl py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:gap-2"
            >
              <HyloDirectLogo className="h-8 w-8 shrink-0 sm:h-10 sm:w-10" />
              <span className="text-sm font-bold leading-[1.5] text-brand dark:text-info sm:text-lg">
                Hylo<span className="text-accent">Direct</span>
              </span>
            </Link>

            {cities.length <= 1 ? (
              <div
                title={activePincode ? `${activeCityName} - ${activePincode}` : activeCityName}
                className="inline-flex min-h-[36px] min-w-0 max-w-[9.5rem] items-center gap-1 rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-xs font-bold leading-[1.5] text-brand dark:text-info sm:max-w-[12rem] sm:px-3"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{activeCityName}</span>
              </div>
            ) : (
              <div
                title={activePincode ? `${activeCityName} - ${activePincode}` : activeCityName}
                className="flex min-h-[36px] min-w-[6.5rem] max-w-[10.5rem] items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-0.5 transition hover:border-line-strong sm:max-w-[13rem] sm:px-2.5"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
                <BrandedSelectField
                  aria-label={isKn ? 'ನಗರ ಆಯ್ಕೆಮಾಡಿ' : 'Select town'}
                  value={selectedCityId}
                  onChange={(cityId) => {
                    setSelectedCityId(cityId);
                    const picked = cities.find((c) => c.id === cityId);
                    const label = picked
                      ? (isKn ? picked.name?.kn : picked.name?.en) || picked.name?.en || cityId
                      : cityId;
                    saveTownChoice({ cityId, townName: label, serviceable: true });
                    setLoading(true);
                    setCatalogError(null);
                  }}
                  title={isKn ? 'ನಗರ ಆಯ್ಕೆಮಾಡಿ' : 'Select town'}
                  searchable={cities.length > 4}
                  searchPosition="below-list"
                  autoFocusSearch={false}
                  options={cities.map((city) => ({
                    value: city.id,
                    label: (isKn ? city.name?.kn : city.name?.en) || city.name?.en || city.id,
                    metadata: city.pincodes?.join(', ') || undefined,
                  }))}
                  className="!min-h-[36px] min-w-0 w-full cursor-pointer truncate border-0 bg-transparent !px-0 !py-0 text-xs font-bold leading-[1.5] text-brand shadow-none dark:text-info"
                />
              </div>
            )}
          </div>

          <div className="hidden flex-1 px-4 md:block md:max-w-md lg:max-w-lg">
            <StorefrontSearchBar
              locale={locale}
              cityId={selectedCityId}
              returnTo={returnTo}
              queryText={searchQuery}
              onQueryChange={handleSearchInputChange}
              onClearImmediate={handleClearSearchImmediate}
              allItems={consolidatedItems}
              stores={bundle?.stores || []}
              categories={bundle?.categories || []}
              selectedCategory={selectedCategory}
              onSelectCategory={(val) => updateDiscoveryParam('category', val)}
              inputRef={searchInputRef}
              placeholder={activeSearchPlaceholder}
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => void loadCatalog(selectedCityId, true)}
              title={isKn ? 'ಬೆಲೆ ನವೀಕರಿಸಿ' : 'Refresh live prices'}
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-muted transition hover:bg-surface-subtle hover:text-ink sm:inline-flex"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            </button>
            {authReady && user && (
              <NotificationsBellDrawer audience="customer" />
            )}
            <HeaderSettingsPopover />

            <div className="hidden items-center gap-1.5 sm:flex">
              <Link
                href={`/${locale}/categories`}
                prefetch
                className="hidden min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold leading-[1.5] text-brand hover:bg-surface-subtle dark:text-info lg:inline-flex"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} aria-hidden="true" />
                <span>{isKn ? 'ವರ್ಗಗಳು' : 'Categories'}</span>
              </Link>
              <Link
                href={`/${locale}/stores`}
                prefetch
                className="hidden min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold leading-[1.5] text-brand hover:bg-surface-subtle dark:text-info md:inline-flex"
              >
                <Store className="h-3.5 w-3.5 text-success" strokeWidth={1.75} aria-hidden="true" />
                <span>{isKn ? 'ಅಂಗಡಿಗಳು' : 'Stores'}</span>
              </Link>

              <Link
                href={`/${locale}/cart`}
                aria-label={isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-brand px-3.5 text-xs font-semibold leading-[1.5] text-white transition hover:bg-brand-hover"
              >
                <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="whitespace-nowrap tabular-nums">
                  {cartCount > 0 ? `${cartCount} · ${formatInr(cartSubtotal)}` : isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
                </span>
              </Link>

              {authReady && user ? (
                <>
                  <Link
                    href={`/${locale}/orders`}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-success px-3 text-xs font-semibold leading-[1.5] text-white transition hover:opacity-95 dark:text-canvas"
                  >
                    <ReceiptText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {isKn ? 'ಆರ್ಡರ್' : 'Orders'}
                  </Link>
                  <Link
                    href={`/${locale}/account`}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink hover:bg-surface-subtle"
                  >
                    {isKn ? 'ಖಾತೆ' : 'Account'}
                  </Link>
                  {(userExperiences.admin || userExperiences.storeOwner) && (
                    <RoleExperienceSwitcher
                      currentExperience="customer"
                      locale={locale}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setLogoutModalOpen(true)}
                    aria-label={isKn ? 'ಹೊರಬನ್ನಿ' : 'Sign Out'}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink-secondary hover:bg-surface-subtle"
                  >
                    <LogOut className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </>
              ) : (
                <Link
                  href={`/${locale}/login`}
                  className="inline-flex min-h-[36px] items-center rounded-full border border-line-strong bg-surface px-3.5 text-xs font-semibold leading-[1.5] text-brand hover:bg-surface-subtle dark:text-info"
                >
                  {isKn ? 'ಸೈನ್ ಇನ್' : 'Sign In'}
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-3 pb-2 md:hidden">
          <StorefrontSearchBar
            locale={locale}
            cityId={selectedCityId}
            returnTo={returnTo}
            queryText={searchQuery}
            onQueryChange={handleSearchInputChange}
            onClearImmediate={handleClearSearchImmediate}
            allItems={consolidatedItems}
            stores={bundle?.stores || []}
            categories={bundle?.categories || []}
            selectedCategory={selectedCategory}
            onSelectCategory={(val) => updateDiscoveryParam('category', val)}
            placeholder={activeSearchPlaceholder}
          />
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-2.5 px-3 pt-2 sm:space-y-5 sm:px-6 sm:pt-5">
        {catalogError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-sm text-rose-800 dark:text-rose-300"
          >
            <span>{catalogError}</span>
            <button
              type="button"
              onClick={() => void loadCatalog(selectedCityId, true)}
              className="font-bold underline"
            >
              {isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Try again'}
            </button>
          </div>
        )}

        {loading && !bundle ? (
          <div className="space-y-5" aria-busy="true">
            <HyloBannerSkeleton />
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 text-xs font-semibold leading-[1.5] text-brand dark:text-info"
            >
              <HyloSpinner size="sm" label={null} />
              <span>
                {isKn
                  ? `${activeCityName} ನ ಉತ್ತಮ ಡೀಲ್‌ಗಳು ಮತ್ತು ಅಂಗಡಿಗಳನ್ನು ತರುತ್ತಿದ್ದೇವೆ...`
                  : `Curating fresh picks & deals in ${activeCityName}...`}
              </span>
            </div>
            <HyloProductListingSkeleton count={8} />
          </div>
        ) : debouncedQuery.trim().length > 0 ? (
          <StorefrontSearchResults
            locale={locale}
            cityId={selectedCityId}
            returnTo={returnTo}
            queryText={debouncedQuery}
            onQueryChange={handleSearchInputChange}
            searchHits={searchHits}
            allItems={consolidatedItems}
            stores={bundle?.stores || []}
            categories={bundle?.categories || []}
            selectedCategory={selectedCategory}
            onSelectCategory={(val) => updateDiscoveryParam('category', val)}
            onQuickPreview={handleQuickPreview}
          />
        ) : selectedCategory !== 'all' ? (
          <div className="space-y-6">
            {bundle && (
              <CategoryDiscoveryStrip
                locale={locale}
                title={isKn ? 'ವರ್ಗಗಳ ಪ್ರಕಾರ ಹುಡುಕಿ' : 'Shop by Category'}
                categories={bundle.categories}
                items={bundle.items}
                selectedCategory={selectedCategory}
                featuredCategoryIds={merchandising.featuredCategoryIds}
                onSelectCategory={(val) => updateDiscoveryParam('category', val)}
              />
            )}

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="hd-eyebrow">{isKn ? 'ವರ್ಗದ ಉತ್ಪನ್ನಗಳು' : 'Category Shelf'}</p>
                  <h2 className="text-lg font-bold leading-[1.45] text-ink sm:text-xl">
                    {categoryNameById.get(selectedCategory) || selectedCategory} (
                    {categoryFilteredItems.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => updateDiscoveryParam('category', '')}
                  className="min-h-[44px] rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold leading-[1.5] text-brand hover:bg-surface-subtle dark:text-info"
                >
                  {isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು' : 'All categories'}
                </button>
              </div>

              {categoryFilteredItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-600 dark:text-slate-300">
                  {isKn
                    ? 'ಈ ವರ್ಗದಲ್ಲಿ ಇನ್ನೂ ಉತ್ಪನ್ನಗಳು ಲಭ್ಯವಿಲ್ಲ.'
                    : 'No items listed in this category right now.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {categoryFilteredItems.map((item) => (
                    <DiscoveryProductCard
                      key={item.id}
                      item={item}
                      locale={locale}
                      cityId={selectedCityId}
                      returnTo={returnTo}
                      onQuickPreview={handleQuickPreview}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-3 sm:space-y-5">
            {/* Compact Responsive Home Category Strip (6 mobile / 8 desktop) + Smooth Fixed Sticky Bar */}
            <HomeCategoryStrip
              locale={locale}
              categories={bundle?.categories || []}
              stores={bundle?.stores || []}
              selectedVertical={selectedVertical}
              urgentCount={townPulse && townPulse.townId === selectedCityId ? townPulse.urgentAlertCount : 0}
              headerRef={headerRef}
              onSelectVertical={(vertical) => {
                setSelectedVertical(vertical);
                setVisibleStoreCount(12);
              }}
              ariaLabel={isKn ? 'ತ್ವರಿತ ವಿಭಾಗಗಳು' : 'Quick categories'}
              scrollLeftLabel={hd('scrollCategoriesLeft')}
              scrollRightLabel={hd('scrollCategoriesRight')}
              townHubAlertAria={(count) => hd('townHubAlertAria', { count })}
              labels={{
                all: hd('tileAll'),
                kirana: hd('tileKirana'),
                fresh: hd('tileFresh'),
                fruits: hd('tileFruits'),
                bakery: hd('tileBakerySweets'),
                gifts: hd('tileGifts'),
                stationery: hd('tileStationery'),
                books: hd('tileBooks'),
                toys: hd('tileToys'),
                mobile: hd('tileMobile'),
                home: hd('tileHome'),
                townHub: hd('tileTownHub'),
              }}
            />

            {/* Collapsible Customer Offer Bar + Expandable Carousel (Borderless Soft Tonal Surface) */}
            {publicOffers.length > 0 && (() => {
              const firstOffer = publicOffers[0];
              const hasMoreOffers = publicOffers.length > 1;
              return (
                <div className="space-y-2 rounded-2xl bg-accent-surface p-2 dark:bg-accent/10 sm:p-2.5">
                  <button
                    type="button"
                    aria-expanded={offersExpanded}
                    onClick={() => setOffersExpanded((prev) => !prev)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl bg-surface/95 px-3 py-2 text-left text-xs leading-[1.5] text-ink shadow-2xs transition hover:bg-surface"
                  >
                    <span className="flex min-w-0 flex-1 items-start gap-2">
                      <BadgePercent className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink dark:text-accent" strokeWidth={1.75} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-brand dark:text-info">
                            {firstOffer.title}
                          </span>
                          {firstOffer.couponCode && (
                            <span className="font-code-id shrink-0 whitespace-nowrap rounded-md bg-accent-surface px-1.5 py-0.5 text-xs font-semibold leading-[1.5] text-accent-ink dark:bg-accent/15 dark:text-accent">
                              {firstOffer.couponCode}
                            </span>
                          )}
                        </span>
                        {firstOffer.subtitle && (
                          <span className="mt-0.5 block line-clamp-1 text-xs font-normal leading-[1.5] text-ink-secondary">
                            {firstOffer.subtitle}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-xs font-semibold leading-[1.5] text-accent-ink dark:text-accent">
                      <span>
                        {hasMoreOffers
                          ? isKn
                            ? `ಆಫರ್‌ಗಳು (${publicOffers.length})`
                            : `Offers (${publicOffers.length})`
                          : isKn
                            ? 'ವಿವರ'
                            : 'View'}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${offersExpanded ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {offersExpanded && (
                    <div className="pt-0.5">
                      <PromotionalOffersCarousel
                        audience="customer"
                        placement="customer_landing_carousel"
                        locale={locale}
                        pincode={activePincode}
                        initialOffers={publicOffers}
                        ignoreDailyCap
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            <section
              id="trusted-stores"
              aria-labelledby="shop-by-stores-heading"
              className="scroll-mt-28 space-y-3 rounded-2xl bg-surface p-3 shadow-2xs sm:p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <h2
                      id="shop-by-stores-heading"
                      className="truncate text-base font-semibold leading-[1.5] text-ink"
                    >
                      {isKn ? 'ಅಂಗಡಿಗಳು & ಹೋಟೆಲ್‌ಗಳು' : `Stores & Hotels in ${activeCityName}`}
                    </h2>
                    <span className="shrink-0 rounded-full bg-info-surface px-2 py-0.5 text-xs font-semibold leading-[1.5] text-brand tabular-nums dark:text-info">
                      {filteredStores.length}
                    </span>
                  </div>
                  <p className="truncate text-xs leading-[1.5] text-muted">
                    {hd('storesSubtitle')}
                  </p>
                </div>
                <Link
                  href={`/${locale}/stores`}
                  prefetch
                  aria-label={isKn ? 'ಎಲ್ಲಾ ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'View all stores'}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-brand transition hover:bg-info-surface dark:text-info"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>

              {/* Icon Quick Filter Chips */}
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(
                  [
                    { key: 'openNow', en: 'Open Now', kn: 'ಈಗ ತೆರೆದಿದೆ', icon: 'dot' as const },
                    { key: 'freeDelivery', en: 'Free Delivery', kn: 'ಉಚಿತ ಡೆಲಿವರಿ', icon: Truck },
                    { key: 'fastPickup', en: '15m Pickup', kn: '15 ನಿ. ಪಿಕಪ್', icon: Clock },
                    { key: 'topRated', en: 'Top Rated', kn: 'ಉತ್ತಮ ರೇಟಿಂಗ್', icon: Star },
                  ] as const
                ).map((chip) => {
                  const active = quickFilters[chip.key];
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleQuickFilter(chip.key)}
                      className={`hd-hit-expand inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold leading-[1.5] transition ${
                        active
                          ? 'bg-brand text-white dark:bg-info dark:text-canvas'
                          : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {chip.icon === 'dot' ? (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-success"
                        />
                      ) : (
                        <chip.icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {isKn ? chip.kn : chip.en}
                    </button>
                  );
                })}
              </div>

              {filteredStores.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
                  <Store className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                  <p className="mt-2 text-sm font-bold leading-[1.5] text-ink">
                    {isKn
                      ? `${activeCityName} ನಲ್ಲಿ ಈ ವಿಭಾಗದಲ್ಲಿ ಶೀಘ್ರದಲ್ಲೇ ಮಳಿಗೆಗಳು ಬರಲಿವೆ`
                      : `No stores match these filters in ${activeCityName} yet`}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {isKn
                      ? 'ಎಲ್ಲಾ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳನ್ನು ನೋಡಲು ಫಿಲ್ಟರ್‌ಗಳನ್ನು ತೆರವುಗೊಳಿಸಿ.'
                      : 'Coming soon in your town, or reset filters to view all active local shops.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVertical('all');
                      setQuickFilters({
                        openNow: false,
                        freeDelivery: false,
                        fastPickup: false,
                        topRated: false,
                        offers: false,
                      });
                    }}
                    className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover"
                  >
                    {isKn ? 'ಎಲ್ಲಾ ಮಳಿಗೆಗಳನ್ನು ತೋರಿಸಿ' : 'Show All Stores'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Open Stores — One Full-Width Compact Card Per Row */}
                  {openStores.length > 0 && (
                    <div className="space-y-2.5 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0">
                      {openStores.map((store, idx) => {
                        const badge = store.activeBannerBadge || bannerBadgeByStoreId.get(store.id);
                        return (
                          <StoreDirectoryCard
                            key={store.id}
                            store={store}
                            locale={locale}
                            cityName={activeCityName}
                            activeBannerBadge={badge}
                            popularPreviews={popularPreviewsByStoreId.get(store.id)}
                            featuredSheen={idx < 2}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Collapsible Closed Stores (Subdued) */}
                  {closedStores.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        aria-expanded={showClosedStores || openStores.length === 0}
                        onClick={() => setShowClosedStores((prev) => !prev)}
                        className="flex min-h-[40px] w-full items-center justify-between rounded-xl bg-surface-subtle px-3 text-xs font-semibold text-ink-secondary transition hover:text-ink"
                      >
                        <span>
                          {isKn
                            ? `ಪ್ರಸ್ತುತ ಮುಚ್ಚಿರುವ ಅಂಗಡಿಗಳು (${closedStores.length})`
                            : `Currently closed (${closedStores.length})`}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            showClosedStores || openStores.length === 0 ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {(showClosedStores || openStores.length === 0) && (
                        <div className="space-y-2.5 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0">
                          {closedStores.map((store) => {
                            const badge = store.activeBannerBadge || bannerBadgeByStoreId.get(store.id);
                            return (
                              <StoreDirectoryCard
                                key={store.id}
                                store={store}
                                locale={locale}
                                cityName={activeCityName}
                                activeBannerBadge={badge}
                                popularPreviews={popularPreviewsByStoreId.get(store.id)}
                                subdued
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {filteredStores.length > paginatedStores.length && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        disabled={loadingMoreStores}
                        onClick={() => {
                          setLoadingMoreStores(true);
                          window.setTimeout(() => {
                            setVisibleStoreCount((c) => c + 12);
                            setLoadingMoreStores(false);
                          }, 120);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-surface-subtle px-6 text-xs font-semibold leading-[1.5] text-brand transition hover:bg-info-surface dark:text-info"
                      >
                        <span>
                          {isKn
                            ? `ಇನ್ನಷ್ಟು ಮಳಿಗೆಗಳನ್ನು ನೋಡಿ (${filteredStores.length - paginatedStores.length} ಬಾಕಿ)`
                            : `Load more stores (${filteredStores.length - paginatedStores.length} more)`}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>

            <PersonalizedShelvesSection
              locale={locale}
              cityId={selectedCityId}
              cityName={activeCityName}
              returnTo={returnTo}
              shelves={recommendationShelves}
              onQuickPreview={handleQuickPreview}
            />

            {/* Popular Picks & Deals (3-Column Grid, No Store Dropdown or Label) */}
            {collections.bestValue.length > 0 && (
              <ProductCarouselSection
                locale={locale}
                cityId={selectedCityId}
                returnTo={returnTo}
                title={isKn ? 'ಜನಪ್ರಿಯ ಆಯ್ಕೆಗಳು' : 'Popular Picks & Deals'}
                subtitle={hd('dealsSubtitle', { town: activeCityName })}
                icon={<BadgePercent className="h-5 w-5 text-accent" strokeWidth={1.75} />}
                items={collections.bestValue.slice(0, 9)}
                priorityBadge="best_value"
                onQuickPreview={handleQuickPreview}
                displayMode="grid"
                hideStoreSelector
                hideStoreLabel
                compactGrid
                className="rounded-2xl bg-surface p-3 shadow-2xs sm:p-4"
                action={
                  <Link
                    href={`/${locale}/categories`}
                    prefetch
                    aria-label={isKn ? 'ಎಲ್ಲವನ್ನೂ ನೋಡಿ' : 'See all deals'}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-brand transition hover:bg-info-surface dark:text-info"
                  >
                    <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                }
              />
            )}
          </div>
        )}

        {/* Compact Non-Intrusive How It Works Strip (Relocated below discovery sections) */}
        <HowItWorksStrip locale={locale} />

        <HyloTrustFooter locale={locale} variant="customer" className="mt-8" />
      </main>

      <QuickProductPreviewModal
        item={previewItem}
        locale={locale}
        cityId={selectedCityId}
        returnTo={returnTo}
        onClose={() => setPreviewItem(null)}
      />

      <TownDetectionPrompt
        locale={locale}
        cities={cities}
        onTownSelected={(cityId) => {
          if (cityId !== selectedCityId) {
            setSelectedCityId(cityId);
            setLoading(true);
            setCatalogError(null);
          }
        }}
      />

      <GuestLoginPromptModal
        locale={locale}
        authReady={authReady}
        isAuthenticated={Boolean(user)}
        blocked={Boolean(previewItem) || logoutModalOpen}
        returnTo={returnTo}
      />

      <CustomerBottomDock
        locale={locale}
        activeTab={selectedCategory !== 'all' ? 'categories' : 'home'}
        user={user}
        userRole={user?.role || 'customer'}
      />

      <ConfirmModal
        open={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        busy={signingOut}
        severity="warning"
        title={isKn ? 'HyloDirect ನಿಂದ ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out of HyloDirect?'}
        entityName={user?.displayName || user?.email || undefined}
        description={
          isKn
            ? 'ನಿಮ್ಮ ಬುಟ್ಟಿ ಮತ್ತು ಆರ್ಡರ್‌ಗಳಿಗೆ ಮತ್ತೆ ಸೈನ್ ಇನ್ ಆಗಬೇಕಾಗುತ್ತದೆ.'
            : 'Your saved wishlist and account remain intact for your next sign in.'
        }
        confirmLabel={isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await logout();
            setRecommendedCategoryIds([]);
            setRecommendationShelves(null);
            setPastOrderedStoreIds([]);
            setUserRankingProfile(null);
            setIsPersonalized(false);
            setRecentlyViewedIds([]);
            if (typeof window !== 'undefined') {
              window.sessionStorage.removeItem('hylodirect_logout_notice');
              window.dispatchEvent(new Event('hylodirect:cart-changed'));
            }
            setLogoutModalOpen(false);
            router.replace(`/${locale}`);
          } finally {
            setSigningOut(false);
          }
        }}
      />
    </div>
  );
}

const HOME_CATEGORY_ICONS: Record<HomeCategoryIconKey, typeof LayoutGrid> = {
  grid: LayoutGrid,
  shopping_basket: ShoppingBasket,
  sprout: Sprout,
  apple: Apple,
  cake: CakeSlice,
  gift: Gift,
  pen: PencilLine,
  book: BookOpen,
  gamepad: Gamepad2,
  smartphone: Smartphone,
  home: Home,
  utensils: UtensilsCrossed,
  flower: Flower2,
  paw: PawPrint,
  baby: Baby,
  megaphone: Megaphone,
  tag: Tag,
};

interface HomeCategoryStripProps {
  locale: 'en' | 'kn';
  categories: CityCatalogBundle['categories'];
  stores: CityCatalogBundle['stores'];
  selectedVertical: StoreVerticalId;
  urgentCount: number;
  headerRef: RefObject<HTMLElement | null>;
  onSelectVertical: (vertical: StoreVerticalId) => void;
  ariaLabel: string;
  scrollLeftLabel: string;
  scrollRightLabel: string;
  townHubAlertAria: (count: number) => string;
  labels: HomeCategoryLabels;
}

/**
 * Compact single-row Home category strip (6 visible on mobile, 8+ on desktop)
 * with a pinned Town Hub tile and a jitter-free GPU-composited sticky bar.
 */
const HomeCategoryStrip = memo(function HomeCategoryStrip({
  locale,
  categories,
  stores,
  selectedVertical,
  urgentCount,
  headerRef,
  onSelectVertical,
  ariaLabel,
  scrollLeftLabel,
  scrollRightLabel,
  townHubAlertAria,
  labels,
}: HomeCategoryStripProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [headerHeight, setHeaderHeight] = useState<number | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const { tiles, townHubTile } = useMemo(() => {
    const storeCounts = new Map<StoreVerticalId, number>();
    for (const store of stores) {
      const v = resolveStoreVertical(store);
      storeCounts.set(v, (storeCounts.get(v) || 0) + 1);
    }
    return buildHomeCategoryTiles({
      categories,
      storeCounts,
      locale,
      labels,
      hasUrgentAlert: urgentCount > 0,
    });
  }, [categories, stores, locale, labels, urgentCount]);

  // Hysteresis scroll listener (collapse > 72px, expand < 24px) with rAF throttle.
  useEffect(() => {
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = window.scrollY;
      setCollapsed((prev) => (prev ? y >= 24 : y > 72));
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Measure sticky header height so the fixed collapsed bar sits flush beneath it.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const syncHeight = () => {
      const next = Math.round(el.getBoundingClientRect().height);
      if (next > 0) setHeaderHeight((prev) => (prev === next ? prev : next));
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [headerRef]);

  const syncScrollChevrons = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(max > 4 && el.scrollLeft < max - 4);
  }, []);

  useEffect(() => {
    syncScrollChevrons();
    const el = trackRef.current;
    if (!el) return;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncScrollChevrons);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tiles, syncScrollChevrons]);

  const handleScrollTrack = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: direction * Math.max(180, Math.round(el.clientWidth * 0.6)),
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  const renderTile = (tile: HomeCategoryTile, isPinned = false) => {
    const TileIcon = HOME_CATEGORY_ICONS[tile.iconKey] || Tag;
    const isTownHub = Boolean(tile.pinned);
    const active = tile.href === null && tile.verticalId !== null && selectedVertical === tile.verticalId;
    const widthCls = isPinned
      ? 'w-auto min-w-[66px] shrink-0 px-1.5 md:min-w-[88px] md:max-w-[96px]'
      : 'w-auto min-w-[60px] max-w-[88px] shrink-0 snap-start px-1.5 md:w-[calc((100%-56px)/8)] md:min-w-[76px] md:max-w-[92px]';
    const tileCls = `group relative flex h-auto min-h-[74px] ${widthCls} flex-col items-center justify-center gap-1.5 rounded-xl pt-1.5 pb-1.5 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent md:min-h-[76px] ${
      active
        ? 'bg-transparent text-brand dark:text-white'
        : 'bg-transparent text-ink-secondary hover:bg-surface-subtle/70 hover:text-ink'
    }`;

    const content = (
      <>
        <span
          className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-150 md:h-[42px] md:w-[42px] ${
            active
              ? 'bg-brand/90 text-white shadow-2xs dark:bg-indigo-600 dark:text-white'
              : isTownHub
                ? 'bg-info-surface text-brand dark:text-info'
                : 'bg-surface-subtle text-ink-secondary group-hover:text-ink'
          }`}
        >
          <TileIcon
            className={active ? 'h-[22px] w-[22px]' : 'h-[19px] w-[19px] md:h-5 md:w-5'}
            strokeWidth={active ? 2 : 1.75}
            aria-hidden="true"
          />
          {isTownHub && urgentCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5"
            >
              <span className="absolute inline-flex h-full w-full rounded-full bg-danger opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-surface" />
            </span>
          )}
        </span>
        <span
          className={`block max-w-full pb-0.5 text-xs leading-[1.35] ${
            isPinned ? 'whitespace-nowrap' : 'truncate'
          } ${
            active ? 'font-bold text-brand dark:text-white' : 'font-medium text-ink-secondary group-hover:text-ink'
          }`}
        >
          {tile.label}
        </span>
      </>
    );

    if (tile.href) {
      return (
        <Link
          key={tile.key}
          href={tile.href}
          tabIndex={collapsed ? -1 : 0}
          aria-label={isTownHub && urgentCount > 0 ? townHubAlertAria(urgentCount) : tile.label}
          className={tileCls}
        >
          {content}
        </Link>
      );
    }

    return (
      <button
        key={tile.key}
        type="button"
        tabIndex={collapsed ? -1 : 0}
        aria-pressed={active}
        onClick={() => {
          if (tile.verticalId) onSelectVertical(tile.verticalId);
        }}
        className={tileCls}
      >
        {content}
      </button>
    );
  };

  const renderPill = (tile: HomeCategoryTile) => {
    const TileIcon = HOME_CATEGORY_ICONS[tile.iconKey] || Tag;
    const isTownHub = Boolean(tile.pinned);
    const active = tile.href === null && tile.verticalId !== null && selectedVertical === tile.verticalId;
    const chipCls = `relative inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold leading-[1.45] transition-colors duration-150 ${
      active
        ? 'bg-brand/90 text-white dark:bg-indigo-600 dark:text-white'
        : isTownHub
          ? 'bg-info-surface text-brand hover:bg-info-surface/80 dark:text-info'
          : 'bg-surface-subtle text-ink-secondary hover:text-ink'
    }`;

    const content = (
      <>
        <TileIcon
          className={`h-3.5 w-3.5 shrink-0 ${
            active ? 'text-white' : isTownHub ? 'text-brand dark:text-info' : ''
          }`}
          strokeWidth={active ? 2 : 1.75}
          aria-hidden="true"
        />
        <span>{tile.label}</span>
        {isTownHub && urgentCount > 0 && (
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-danger ring-2 ring-surface"
          />
        )}
      </>
    );

    if (tile.href) {
      return (
        <Link
          key={`mini-${tile.key}`}
          href={tile.href}
          tabIndex={collapsed ? 0 : -1}
          aria-label={isTownHub && urgentCount > 0 ? townHubAlertAria(urgentCount) : tile.label}
          className={chipCls}
        >
          {content}
        </Link>
      );
    }

    return (
      <button
        key={`mini-${tile.key}`}
        type="button"
        tabIndex={collapsed ? 0 : -1}
        aria-pressed={active}
        onClick={() => {
          if (tile.verticalId) onSelectVertical(tile.verticalId);
        }}
        className={chipCls}
      >
        {content}
      </button>
    );
  };

  return (
    <>
      {/* Expanded Compact Strip (stable outer height — zero CLS or store-card jump on scroll) */}
      <section
        aria-label={ariaLabel}
        aria-hidden={collapsed}
        className={`hd-cat-strip-transition min-h-[88px] rounded-2xl bg-surface p-1.5 shadow-2xs will-change-transform motion-reduce:transform-none motion-reduce:transition-none md:min-h-[92px] md:p-2 ${
          collapsed ? 'pointer-events-none -translate-y-2 opacity-0' : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="group/strip relative flex h-full items-center">
          <div className="relative flex min-w-0 flex-1 items-center">
            <div
              ref={trackRef}
              onScroll={syncScrollChevrons}
              className="flex w-full min-w-0 items-center gap-1 overflow-x-auto scroll-smooth snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:gap-2"
            >
              {tiles.map((tile) => renderTile(tile, false))}
            </div>

            {canScrollLeft && (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 hidden w-8 bg-gradient-to-r from-surface to-transparent md:block"
                />
                <button
                  type="button"
                  onClick={() => handleScrollTrack(-1)}
                  aria-label={scrollLeftLabel}
                  tabIndex={collapsed ? -1 : 0}
                  className="absolute left-0.5 z-10 hidden h-8 w-7 items-center justify-center rounded-full border border-line/70 bg-surface/95 text-ink-secondary opacity-0 shadow-sm transition-opacity duration-150 hover:text-ink md:flex md:group-hover/strip:opacity-100 md:focus-visible:opacity-100"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </>
            )}

            {canScrollRight && (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 hidden w-8 bg-gradient-to-l from-surface to-transparent md:block"
                />
                <button
                  type="button"
                  onClick={() => handleScrollTrack(1)}
                  aria-label={scrollRightLabel}
                  tabIndex={collapsed ? -1 : 0}
                  className="absolute right-0.5 z-10 hidden h-8 w-7 items-center justify-center rounded-full border border-line/70 bg-surface/95 text-ink-secondary opacity-0 shadow-sm transition-opacity duration-150 hover:text-ink md:flex md:group-hover/strip:opacity-100 md:focus-visible:opacity-100"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          <div className="ml-1 shrink-0 border-l border-line/60 pl-1 md:ml-2 md:pl-2">
            {renderTile(townHubTile, true)}
          </div>
        </div>
      </section>

      {/* Fixed Collapsed Sticky Pill Bar (GPU-composited, zero document-flow reflow) */}
      <div
        aria-hidden={!collapsed}
        style={headerHeight ? { top: `${headerHeight}px` } : undefined}
        className={`hd-cat-strip-transition fixed right-0 left-0 z-20 h-11 border-b border-line/60 bg-surface/95 backdrop-blur-md shadow-2xs will-change-transform motion-reduce:transform-none motion-reduce:transition-none ${
          headerHeight ? '' : 'top-[100px] md:top-[57px]'
        } ${
          collapsed ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
        }`}
      >
        <div className="mx-auto flex h-full max-w-6xl items-center px-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tiles.map(renderPill)}
          </div>
          <div className="ml-1.5 shrink-0 border-l border-line/60 pl-1.5">
            {renderPill(townHubTile)}
          </div>
        </div>
      </div>
    </>
  );
});
