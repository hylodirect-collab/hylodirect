'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  BadgePercent,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Heart,
  Info,
  LogOut,
  MapPin,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingUp,
  Truck,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart } from '@/components/customer/CartProvider';
import { useWishlist } from '@/components/customer/WishlistProvider';
import { apiFetch } from '@/lib/api/client';
import { DEFAULT_MERCHANDISING_CONFIG } from '@/lib/merchandising/defaults';
import {
  RECENTLY_VIEWED_EVENT,
  readRecentlyViewed,
  recordRecentlyViewed,
} from '@/lib/customer/recentlyViewed';
import {
  createBilingualSearchIndex,
  fetchCityCatalogWithIndexedDB,
  invalidateCityCatalogCache,
  searchCatalogWithPlanBoost,
} from '@/lib/search/cityCatalogSearch';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { CityConfig } from '@/types/admin';
import { CatalogSearchItem, CityCatalogBundle } from '@/types/inventory';
import type { PublicOfferCard } from '@/types/promotional-offers';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { RoleExperienceSwitcher } from '@/components/common/RoleExperienceSwitcher';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import {
  HyloBannerSkeleton,
  HyloCategorySkeleton,
  HyloProductListingSkeleton,
} from '@/components/common/HyloSkeletons';
import { CategoryDiscoveryStrip } from '@/components/storefront/CategoryDiscoveryStrip';
import { DealsAndOffersSection } from '@/components/storefront/DealsAndOffersSection';
import { DiscoveryProductCard } from '@/components/storefront/DiscoveryProductCard';
import { ProductCarouselSection } from '@/components/storefront/ProductCarouselSection';
import { QuickProductPreviewModal } from '@/components/storefront/QuickProductPreviewModal';
import { StickyCartBar } from '@/components/storefront/StickyCartBar';
import {
  StorefrontSearchBar,
  StorefrontSearchResults,
} from '@/components/storefront/StorefrontSearchExperience';

const SHOPPER_GUIDE_STEPS = [
  {
    stepNumber: '1',
    titleKn: 'ಉತ್ತಮ ಡೀಲ್ ಅಥವಾ ಅಂಗಡಿ ಆರಿಸಿ',
    titleEn: 'Discover Picks or Pick a Store',
    hintKn: 'ಉತ್ತಮ ಮೌಲ್ಯ, ಟ್ರೆಂಡಿಂಗ್ ಉತ್ಪನ್ನಗಳು ಅಥವಾ ನಿಮ್ಮ ನೆಚ್ಚಿನ ಅಂಗಡಿಯಿಂದ ನೇರವಾಗಿ ಸೇರಿಸಿ.',
    hintEn: 'Add Best Value items directly or browse any trusted neighborhood store below.',
  },
  {
    stepNumber: '2',
    titleKn: 'ಡೆಲಿವರಿ ಅಥವಾ ಉಚಿತ ಪಿಕಪ್ ಆರಿಸಿ',
    titleEn: 'Delivery or Free Counter Pickup',
    hintKn: 'ಮನೆ ಬಾಗಿಲಿಗೆ ಡೆಲಿವರಿ ಅಥವಾ ಅಂಗಡಿ ಕೌಂಟರ್‌ನಲ್ಲಿ ಉಚಿತ ಪಿಕಪ್ ಆಯ್ಕೆ ಮಾಡಿ.',
    hintEn: 'Get local doorstep delivery or choose free self-pickup at the store counter.',
  },
  {
    stepNumber: '3',
    titleKn: 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿ',
    titleEn: 'Pay UPI Only After Store Accepts',
    hintKn: 'ಮೊದಲು ಹಣ ಕಟ್ಟಬೇಕಿಲ್ಲ! ಅಂಗಡಿಯವರು ಆರ್ಡರ್ ಒಪ್ಪಿದ ನಂತರವೇ ನೇರವಾಗಿ UPI ಮಾಡಿ.',
    hintEn: 'Zero advance risk — pay directly to the shop UPI only after confirmation.',
  },
];

export default function CustomerMarketHomePage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const searchParams = useSearchParams();

  const { user, ready: authReady, logout } = useAuthSession();
  const { totalCount: cartCount, subtotal: cartSubtotal } = useCart();
  const { itemIds: wishlistIds } = useWishlist();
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
  const [selectedCityId, setSelectedCityId] = useState('shiggaon');
  const [bundle, setBundle] = useState<CityCatalogBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const queryText = searchParams.get('q') || '';
  const selectedCategory = searchParams.get('category') || 'all';
  const [guideOpen, setGuideOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [recommendedCategoryIds, setRecommendedCategoryIds] = useState<string[]>([]);
  const [isPersonalized, setIsPersonalized] = useState(false);
  const [publicOffers, setPublicOffers] = useState<PublicOfferCard[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [previewItem, setPreviewItem] = useState<CatalogSearchItem | null>(null);
  const [logoutNotice, setLogoutNotice] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.sessionStorage.getItem('hylodirect_logout_notice') === '1') {
      window.sessionStorage.removeItem('hylodirect_logout_notice');
      queueMicrotask(() => {
        setLogoutNotice(true);
        window.setTimeout(() => setLogoutNotice(false), 4000);
      });
    }
  }, []);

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

  const updateDiscoveryParam = (key: 'q' | 'category', value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    router.replace(`/${locale}${query ? `?${query}` : ''}`, { scroll: false });
  };

  useEffect(() => {
    if (cities.length > 0 && !cities.some((c) => c.id === selectedCityId)) {
      const fallback = cities.some((c) => c.id === 'shiggaon') ? 'shiggaon' : cities[0].id;
      queueMicrotask(() => setSelectedCityId(fallback));
    }
  }, [cities, selectedCityId]);

  const loadCatalog = async (cityId: string, force = false) => {
    setLoading(true);
    setCatalogError(null);
    try {
      const data = await fetchCityCatalogWithIndexedDB(cityId, force);
      setBundle(data);
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : 'Could not load nearby stores.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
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
  }, [selectedCityId, publicConfig.configVersion]);

  const activeCity = cities.find((c) => c.id === selectedCityId);
  const activeCityName =
    (isKn ? activeCity?.name?.kn : activeCity?.name?.en) ||
    activeCity?.name?.en ||
    (isKn ? 'ಶಿಗ್ಗಾಂವ್' : 'Shiggaon');
  const activePincode = activeCity?.pincodes?.[0] || '581205';

  useEffect(() => {
    let active = true;
    void apiFetch(`/api/v1/customer/recommendations?cityId=${encodeURIComponent(selectedCityId)}`)
      .then((r) => r.json())
      .then((data: { categoryIds?: string[]; personalized?: boolean }) => {
        if (!active) return;
        setRecommendedCategoryIds(Array.isArray(data.categoryIds) ? data.categoryIds : []);
        setIsPersonalized(Boolean(data.personalized));
      })
      .catch(() => {
        if (active) setRecommendedCategoryIds([]);
      });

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

    return () => {
      active = false;
    };
  }, [activePincode, locale, selectedCityId, user?.uid]);

  const searchIndex = useMemo(() => {
    if (!bundle) return null;
    return createBilingualSearchIndex(bundle.items);
  }, [bundle]);

  const searchHits = useMemo(() => {
    if (!searchIndex || !queryText.trim()) return [];
    return searchCatalogWithPlanBoost(searchIndex, queryText);
  }, [searchIndex, queryText]);

  const merchandising = bundle?.merchandising || DEFAULT_MERCHANDISING_CONFIG;

  const filteredStores = useMemo(() => {
    if (!bundle) return [];
    if (selectedCategory === 'all') return bundle.stores;
    const storeIdsWithCategory = new Set(
      bundle.items.filter((i) => i.categoryId === selectedCategory).map((i) => i.storeId)
    );
    return bundle.stores.filter((s) => storeIdsWithCategory.has(s.id));
  }, [bundle, selectedCategory]);

  const categoryFilteredItems = useMemo(() => {
    if (!bundle || selectedCategory === 'all') return [];
    return bundle.items
      .filter((i) => i.categoryId === selectedCategory)
      .sort(
        (a, b) =>
          Number(b.storeIsOpen) - Number(a.storeIsOpen) ||
          b.discountPercent - a.discountPercent ||
          b.salesCount - a.salesCount
      );
  }, [bundle, selectedCategory]);

  // Curated Merchandising Collections (all strictly backed by real catalog/order/review/metrics data)
  const collections = useMemo(() => {
    const items = bundle?.items || [];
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
      .sort(
        (a, b) =>
          openFirst(a, b) || b.updatedAt.localeCompare(a.updatedAt)
      );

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
  }, [bundle?.items, merchandising, recentlyViewedIds, recommendedCategoryIds]);

  const handleFocusSearch = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => searchInputRef.current?.focus(), 180);
  };

  const handleQuickPreview = (item: CatalogSearchItem) => {
    recordRecentlyViewed(user?.uid, {
      storeId: item.storeId,
      itemId: item.id,
      nameEn: item.nameEn,
      nameKn: item.nameKn,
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

  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-32 text-slate-900 sm:pb-24">
      {logoutNotice && (
        <div
          role="status"
          className="fixed top-20 left-1/2 z-[100] -translate-x-1/2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-xl"
        >
          {isKn ? 'ನೀವು ಯಶಸ್ವಿಯಾಗಿ ಸೈನ್ ಔಟ್ ಆಗಿದ್ದೀರಿ.' : 'You have been signed out successfully.'}
        </div>
      )}

      {/* Compact Conversion-Focused Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href={`/${locale}`}
              className="flex shrink-0 items-center gap-2 rounded-xl py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F59E0B]"
            >
              <HyloDirectLogo className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
              <span className="text-base font-extrabold leading-none tracking-tight text-[#1E3A8A] sm:text-lg">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
            </Link>

            <div
              title={`${activeCityName} • ${activePincode}`}
              className="flex min-h-9 min-w-0 max-w-[8.75rem] items-center gap-1 rounded-full border border-slate-200/90 bg-slate-50 px-2.5 py-1 transition hover:border-[#1E3A8A]/40 sm:max-w-[13rem] sm:px-3"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
              <select
                aria-label={isKn ? 'ನಗರ ಆಯ್ಕೆಮಾಡಿ' : 'Select town'}
                value={selectedCityId}
                onChange={(e) => {
                  setSelectedCityId(e.target.value);
                  setLoading(true);
                  setCatalogError(null);
                }}
                className="min-w-0 w-full cursor-pointer truncate bg-transparent text-[11px] font-bold leading-none text-[#1E3A8A] focus:outline-none sm:text-xs"
              >
                {cities.length === 0 && (
                  <option value="shiggaon">
                    {isKn ? 'ಶಿಗ್ಗಾಂವ್ • 581205' : 'Shiggaon • 581205'}
                  </option>
                )}
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {(isKn ? c.name?.kn : c.name?.en) || c.name?.en} •{' '}
                    {c.pincodes?.[0] || '581205'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Desktop Inline Search Bar */}
          <div className="hidden flex-1 px-4 md:block md:max-w-md lg:max-w-lg">
            <StorefrontSearchBar
              locale={locale}
              cityId={selectedCityId}
              returnTo={returnTo}
              queryText={queryText}
              onQueryChange={(val) => updateDiscoveryParam('q', val)}
              allItems={bundle?.items || []}
              categories={bundle?.categories || []}
              selectedCategory={selectedCategory}
              onSelectCategory={(val) => updateDiscoveryParam('category', val)}
              inputRef={searchInputRef}
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => void loadCatalog(selectedCityId, true)}
              title={isKn ? 'ಬೆಲೆ ನವೀಕರಿಸಿ' : 'Refresh live prices'}
              className="rounded-full border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <LanguageSwitcher />

            {/* Desktop/Tablet Quick Actions */}
            <div className="hidden items-center gap-1.5 sm:flex">
              <Link
                href={`/${locale}/wishlist`}
                aria-label={isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}
                className="relative inline-flex items-center gap-1 rounded-full border border-rose-100 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Heart className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}</span>
                {wishlistIds.length > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 text-[10px] font-extrabold text-white tabular-nums">
                    {wishlistIds.length}
                  </span>
                )}
              </Link>

              <Link
                href={`/${locale}/checkout`}
                aria-label={isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B] px-3 py-1.5 text-xs font-extrabold text-[#14295F] shadow-2xs hover:bg-amber-400"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {cartCount > 0 ? `${cartCount} • ₹${cartSubtotal}` : isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
                </span>
              </Link>

              {authReady && user ? (
                <>
                  <Link
                    href={`/${locale}/orders`}
                    className="hidden items-center gap-1 rounded-full bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 lg:inline-flex"
                  >
                    <ReceiptText className="h-3.5 w-3.5" />
                    {isKn ? 'ಆರ್ಡರ್' : 'Orders'}
                  </Link>
                  <Link
                    href={`/${locale}/account`}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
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
                    className="rounded-full border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <Link
                  href={`/${locale}/login`}
                  className="rounded-full bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-[#F59E0B] hover:bg-[#14295F]"
                >
                  {isKn ? 'ಸೈನ್ ಇನ್' : 'Sign In'}
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Search Row */}
        <div className="mx-auto max-w-6xl px-3.5 pb-2.5 md:hidden">
          <StorefrontSearchBar
            locale={locale}
            cityId={selectedCityId}
            returnTo={returnTo}
            queryText={queryText}
            onQueryChange={(val) => updateDiscoveryParam('q', val)}
            allItems={bundle?.items || []}
            categories={bundle?.categories || []}
            selectedCategory={selectedCategory}
            onSelectCategory={(val) => updateDiscoveryParam('category', val)}
            inputRef={searchInputRef}
          />
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-3.5 pt-4 sm:px-6 sm:pt-6">
        {catalogError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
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
            <HyloCategorySkeleton count={7} />
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 text-xs font-semibold text-[#1E3A8A]"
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
        ) : queryText.trim().length > 0 ? (
          /* Live Search Discovery View */
          <StorefrontSearchResults
            locale={locale}
            cityId={selectedCityId}
            returnTo={returnTo}
            queryText={queryText}
            onQueryChange={(val) => updateDiscoveryParam('q', val)}
            searchHits={searchHits}
            allItems={bundle?.items || []}
            categories={bundle?.categories || []}
            selectedCategory={selectedCategory}
            onSelectCategory={(val) => updateDiscoveryParam('category', val)}
            onQuickPreview={handleQuickPreview}
          />
        ) : selectedCategory !== 'all' ? (
          /* Category Discovery View */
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
                  <h2 className="text-lg font-extrabold text-slate-950 sm:text-xl">
                    {categoryNameById.get(selectedCategory) || selectedCategory} (
                    {categoryFilteredItems.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => updateDiscoveryParam('category', '')}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#1E3A8A] hover:bg-slate-50"
                >
                  {isKn ? 'ಎಲ್ಲಾ ವರ್ಗಗಳು' : 'All categories'}
                </button>
              </div>

              {categoryFilteredItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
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
          /* Dynamic Merchandising-Driven Homepage */
          <>
            {merchandising.sections
              .filter((sec) => sec.enabled)
              .map((sec) => {
                const sectionTitle = isKn ? sec.titleKn : sec.titleEn;
                const sectionSubtitle = isKn ? sec.subtitleKn : sec.subtitleEn;

                switch (sec.id) {
                  case 'hero_banners':
                    return (
                      <section key={sec.id} className="space-y-3">
                        <PromotionalOffersCarousel
                          audience="customer"
                          placement="customer_landing_carousel"
                          locale={locale}
                          pincode={activePincode}
                        />

                        {/* Branded Hylodirect Discovery & Trust Strip */}
                        <div className="overflow-hidden rounded-2xl border border-[#1E3A8A]/12 bg-white shadow-2xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-slate-800">
                              <span className="inline-flex items-center gap-1.5 text-[#1E3A8A]">
                                <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                                {isKn
                                  ? `${activeCityName} ನಂಬಿಕೆಯ ಅಂಗಡಿಗಳು`
                                  : `Trusted local stores in ${activeCityName}`}
                              </span>
                              <span className="inline-flex items-center gap-1 text-slate-600">
                                <Truck className="h-3.5 w-3.5 text-[#F59E0B]" />
                                {isKn
                                  ? 'ಡೆಲಿವರಿ ಅಥವಾ ಉಚಿತ ಪಿಕಪ್'
                                  : 'Home delivery or free pickup'}
                              </span>
                              <span className="hidden items-center gap-1 text-emerald-700 sm:inline-flex">
                                <Info className="h-3.5 w-3.5" />
                                {isKn
                                  ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿ'
                                  : 'Pay UPI only after store accepts'}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <Link
                                href={`/${locale}/partner`}
                                className="hidden rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-900 hover:bg-amber-100 sm:inline-block"
                              >
                                {isKn ? 'ನಿಮ್ಮ ಅಂಗಡಿ ಸೇರಿಸಿ →' : 'List your store →'}
                              </Link>
                              <button
                                type="button"
                                onClick={() => setGuideOpen((p) => !p)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                              >
                                {isKn ? 'ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?' : 'How it works'}
                                {guideOpen ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {guideOpen && (
                            <div className="grid gap-2.5 border-t border-slate-100 bg-slate-50/70 p-3.5 sm:grid-cols-3">
                              {SHOPPER_GUIDE_STEPS.map((st) => (
                                <div key={st.stepNumber} className="rounded-xl bg-white p-3 shadow-2xs">
                                  <div className="flex items-center gap-2">
                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1E3A8A] text-[10px] font-extrabold text-[#F59E0B]">
                                      {st.stepNumber}
                                    </span>
                                    <p className="text-xs font-extrabold text-slate-900">
                                      {isKn ? st.titleKn : st.titleEn}
                                    </p>
                                  </div>
                                  <p className="mt-1.5 text-[11px] leading-snug text-slate-600">
                                    {isKn ? st.hintKn : st.hintEn}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </section>
                    );

                  case 'categories':
                    return bundle ? (
                      <CategoryDiscoveryStrip
                        key={sec.id}
                        locale={locale}
                        title={sectionTitle}
                        subtitle={sectionSubtitle}
                        categories={bundle.categories}
                        items={bundle.items}
                        selectedCategory={selectedCategory}
                        featuredCategoryIds={merchandising.featuredCategoryIds}
                        onSelectCategory={(val) => updateDiscoveryParam('category', val)}
                      />
                    ) : null;

                  case 'best_value':
                    return (
                      <ProductCarouselSection
                        key={sec.id}
                        locale={locale}
                        cityId={selectedCityId}
                        returnTo={returnTo}
                        eyebrow={isKn ? 'ಗರಿಷ್ಠ ಉಳಿತಾಯ' : 'Smart Savings'}
                        title={sectionTitle}
                        subtitle={sectionSubtitle}
                        icon={<BadgePercent className="h-5 w-5 text-[#10B981]" />}
                        items={collections.bestValue.slice(0, sec.maxItems)}
                        priorityBadge="best_value"
                        onQuickPreview={handleQuickPreview}
                      />
                    );

                  case 'trending_now':
                    return (
                      <ProductCarouselSection
                        key={sec.id}
                        locale={locale}
                        cityId={selectedCityId}
                        returnTo={returnTo}
                        eyebrow={isKn ? 'ಸ್ಥಳೀಯ ವೇಗ' : 'Live Activity'}
                        title={sectionTitle}
                        subtitle={sectionSubtitle}
                        icon={<Flame className="h-5 w-5 text-[#F59E0B]" />}
                        items={collections.trendingNow.slice(0, sec.maxItems)}
                        priorityBadge="trending"
                        onQuickPreview={handleQuickPreview}
                      />
                    );

                  case 'deals_offers':
                    return (
                      <DealsAndOffersSection
                        key={sec.id}
                        locale={locale}
                        cityId={selectedCityId}
                        returnTo={returnTo}
                        title={sectionTitle}
                        subtitle={sectionSubtitle}
                        offers={publicOffers}
                        discountedItems={collections.discountedDeals.slice(0, sec.maxItems)}
                        onQuickPreview={handleQuickPreview}
                      />
                    );

                  case 'bestsellers':
                    return (
                      <ProductCarouselSection
                        key={sec.id}
                        locale={locale}
                        cityId={selectedCityId}
                        returnTo={returnTo}
                        eyebrow={isKn ? 'ಹೆಚ್ಚು ಆರ್ಡರ್ ಮಾಡಿದವು' : 'Top Orders'}
                        title={sectionTitle}
                        subtitle={sectionSubtitle}
                        icon={<TrendingUp className="h-5 w-5 text-[#1E3A8A]" />}
                        items={collections.bestsellers.slice(0, sec.maxItems)}
                        priorityBadge="bestseller"
                        onQuickPreview={handleQuickPreview}
                      />
                    );

                  case 'new_arrivals':
                    return (
                      <ProductCarouselSection
                        key={sec.id}
                        locale={locale}
                        cityId={selectedCityId}
                        returnTo={returnTo}
                        eyebrow={isKn ? 'ಹೊಸ ಸಂಗ್ರಹ' : 'Fresh on Shelves'}
                        title={sectionTitle}
                        subtitle={sectionSubtitle}
                        icon={<Sparkles className="h-5 w-5 text-sky-600" />}
                        items={collections.newArrivals.slice(0, sec.maxItems)}
                        priorityBadge="new_arrival"
                        onQuickPreview={handleQuickPreview}
                      />
                    );

                  case 'personalized':
                    return (
                      <ProductCarouselSection
                        key={sec.id}
                        locale={locale}
                        cityId={selectedCityId}
                        returnTo={returnTo}
                        eyebrow={
                          isPersonalized
                            ? isKn
                              ? 'ನಿಮ್ಮ ಆರ್ಡರ್ ಇತಿಹಾಸ'
                              : 'Tailored For You'
                            : isKn
                              ? `${activeCityName} ಜನಪ್ರಿಯತೆ`
                              : `Popular in ${activeCityName}`
                        }
                        title={
                          isPersonalized
                            ? sectionTitle
                            : isKn
                              ? `${activeCityName} ಜನಪ್ರಿಯ ಆಯ್ಕೆಗಳು`
                              : `Popular Picks in ${activeCityName}`
                        }
                        subtitle={sectionSubtitle}
                        items={collections.personalized.slice(0, sec.maxItems)}
                        onQuickPreview={handleQuickPreview}
                      />
                    );

                  case 'recently_viewed':
                    return (
                      <ProductCarouselSection
                        key={sec.id}
                        locale={locale}
                        cityId={selectedCityId}
                        returnTo={returnTo}
                        eyebrow={isKn ? 'ನಿಮ್ಮ ವೀಕ್ಷಣೆಗಳು' : 'Recently Checked'}
                        title={sectionTitle}
                        subtitle={sectionSubtitle}
                        items={collections.recentlyViewed.slice(0, sec.maxItems)}
                        onQuickPreview={handleQuickPreview}
                      />
                    );

                  case 'trusted_stores':
                    return (
                      <section
                        key={sec.id}
                        id="trusted-stores"
                        className="space-y-3 scroll-mt-32"
                      >
                        <div className="flex items-end justify-between gap-2">
                          <div>
                            <p className="hd-eyebrow">
                              {isKn ? 'ಸ್ಥಳೀಯ ಮಳಿಗೆಗಳು' : 'Neighborhood Stores'}
                            </p>
                            <h2 className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">
                              {sectionTitle}
                            </h2>
                            <p className="text-xs text-slate-500">{sectionSubtitle}</p>
                          </div>
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-extrabold text-[#1E3A8A] ring-1 ring-slate-200 tabular-nums">
                            {filteredStores.length} {isKn ? 'ಅಂಗಡಿಗಳು' : 'stores'}
                          </span>
                        </div>

                        {filteredStores.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                            {isKn
                              ? 'ಈ ವಿಭಾಗದಲ್ಲಿ ಇನ್ನೂ ಅಂಗಡಿಗಳು ಸೇರಿಲ್ಲ.'
                              : 'No approved stores found for this filter yet.'}
                          </div>
                        ) : (
                          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                            {filteredStores.slice(0, sec.maxItems).map((store) => (
                              <Link
                                key={store.id}
                                href={`/${locale}/store/${store.id}`}
                                className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition hover:border-[#F59E0B] hover:shadow-md"
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/8 text-[#1E3A8A]">
                                        <Store className="h-5 w-5" />
                                      </div>
                                      <div className="min-w-0">
                                        <h3 className="truncate text-sm font-extrabold text-slate-900 group-hover:text-[#1E3A8A] sm:text-base">
                                          {(isKn ? store.name.kn : store.name.en) || store.name.en}
                                        </h3>
                                        <p className="truncate text-[11px] text-slate-500">
                                          {store.itemCount
                                            ? isKn
                                              ? `${store.itemCount} ಉತ್ಪನ್ನಗಳು ಲಭ್ಯ`
                                              : `${store.itemCount} items live`
                                            : store.addressLine || activeCityName}
                                        </p>
                                      </div>
                                    </div>

                                    <span
                                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                                        store.isOpen
                                          ? 'bg-[#10B981] text-white'
                                          : 'bg-rose-100 text-rose-700'
                                      }`}
                                    >
                                      {store.isOpen
                                        ? isKn
                                          ? 'ತೆರೆದಿದೆ'
                                          : 'Open'
                                        : isKn
                                          ? 'ಮುಚ್ಚಿದೆ'
                                          : 'Closed'}
                                    </span>
                                  </div>

                                  {(store.maxDiscountPercent || 0) > 0 && (
                                    <div className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
                                      <BadgePercent className="h-3.5 w-3.5 text-[#10B981]" />
                                      {isKn
                                        ? `${store.maxDiscountPercent}% ವರೆಗೆ ಉಳಿತಾಯ`
                                        : `Up to ${store.maxDiscountPercent}% OFF on items`}
                                    </div>
                                  )}

                                  {store.topCategoryIds && store.topCategoryIds.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                      {store.topCategoryIds.map((cid) => (
                                        <span
                                          key={cid}
                                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                                        >
                                          {categoryNameById.get(cid) || cid}
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-600">
                                    {store.hasOwnDelivery && (
                                      <span className="inline-flex items-center gap-1">
                                        <Truck className="h-3.5 w-3.5 text-[#1E3A8A]" />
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
                                      <ShoppingBag className="h-3.5 w-3.5 text-[#10B981]" />
                                      {isKn
                                        ? `ಪಿಕಪ್ ~${store.pickupPrepMinutes ?? 15} ನಿ.`
                                        : `Pickup ~${store.pickupPrepMinutes ?? 15}m`}
                                    </span>
                                    {store.minOrderValue > 0 && (
                                      <span className="inline-flex items-center gap-1 text-slate-500">
                                        <Clock className="h-3.5 w-3.5" />
                                        {isKn ? `ಕನಿಷ್ಠ ₹${store.minOrderValue}` : `Min ₹${store.minOrderValue}`}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-3.5 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-extrabold text-[#1E3A8A] transition group-hover:border-[#1E3A8A] group-hover:bg-[#1E3A8A] group-hover:text-[#F59E0B]">
                                  <span>{isKn ? 'ಅಂಗಡಿ ತೆರೆಯಿರಿ' : 'Shop Store'}</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </div>
                              </Link>
                            ))}
                          </div>
                        )}
                      </section>
                    );

                  default:
                    return null;
                }
              })}
          </>
        )}

        <HyloTrustFooter locale={locale} variant="customer" className="mt-8" />
      </main>

      <QuickProductPreviewModal
        item={previewItem}
        locale={locale}
        cityId={selectedCityId}
        returnTo={returnTo}
        onClose={() => setPreviewItem(null)}
      />

      <StickyCartBar locale={locale} />

      <CustomerBottomDock
        locale={locale}
        activeTab={queryText.trim() ? 'search' : 'home'}
        user={user}
        userRole={user?.role || 'customer'}
        onSearchTap={handleFocusSearch}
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
            window.sessionStorage.setItem('hylodirect_logout_notice', '1');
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
