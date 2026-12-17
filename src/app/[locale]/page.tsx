'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { collection, getDocs } from 'firebase/firestore';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  LayoutDashboard,
  LogOut,
  MapPin,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import {
  createBilingualSearchIndex,
  fetchCityCatalogWithIndexedDB,
  searchCatalogWithPlanBoost,
} from '@/lib/search/cityCatalogSearch';
import { CityConfig } from '@/types/admin';
import { CityCatalogBundle } from '@/types/inventory';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { WishlistButton } from '@/components/customer/WishlistButton';

const SHOPPER_GUIDE_STEPS = [
  {
    stepNumber: '1',
    titleKn: 'ನಿಮ್ಮ ಅಂಗಡಿ ಆಯ್ಕೆ ಮಾಡಿ',
    titleEn: 'Pick Your Trusted Store',
    hintKn: 'ಕೆಳಗಿನ ಅಂಗಡಿಗಳ ಮೇಲೆ ಒತ್ತಿ ಅಥವಾ ಮೇಲೆ ಸಾಮಾನು ಹೆಸರು ಟೈಪ್ ಮಾಡಿ ಹುಡುಕಿ.',
    hintEn: 'Tap any open store below or search for items above.',
  },
  {
    stepNumber: '2',
    titleKn: 'ಸಾಮಾನು ಸೇರಿಸಿ & ವಿಧಾನ ಆರಿಸಿ',
    titleEn: 'Add Items & Delivery Type',
    hintKn: 'ಮನೆಗೆ ಡೆಲಿವರಿ ಬೇಕೇ ಅಥವಾ ನೀವೇ ಅಂಗಡಿಗೆ ಹೋಗಿ ತೆಗೆದುಕೊಳ್ಳುತ್ತೀರಾ ಎಂದು ಆಯ್ಕೆ ಮಾಡಿ.',
    hintEn: 'Choose Home Delivery or free Self-Pickup at the counter.',
  },
  {
    stepNumber: '3',
    titleKn: 'ಅಂಗಡಿ ಒಪ್ಪಿದ ಮೇಲೆ UPI ಪಾವತಿ',
    titleEn: 'Pay UPI Only After Store Accepts',
    hintKn: 'ಮೊದಲು ಹಣ ಕಟ್ಟಬೇಕಿಲ್ಲ! ಅಂಗಡಿಯವರು ಆರ್ಡರ್ ಒಪ್ಪಿದ ನಂತರವೇ ನೇರವಾಗಿ UPI ಮಾಡಿ.',
    hintEn: 'No advance risk — pay directly to the shop UPI only after confirmation.',
  },
];

export default function CustomerMarketHomePage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const searchParams = useSearchParams();

  const { user, ready: authReady, logout } = useAuthSession();
  const userRole = user?.role || 'customer';

  const [cities, setCities] = useState<CityConfig[]>([]);
  const [selectedCityId, setSelectedCityId] = useState('shiggaon');
  const [bundle, setBundle] = useState<CityCatalogBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const queryText = searchParams.get('q') || '';
  const selectedCategory = searchParams.get('category') || 'all';
  const [guideOpen, setGuideOpen] = useState(false);
  const [recommendedCategoryIds, setRecommendedCategoryIds] = useState<string[]>([]);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [logoutNotice, setLogoutNotice] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.sessionStorage.getItem('hylodirect_logout_notice') !== '1') return;
    window.sessionStorage.removeItem('hylodirect_logout_notice');
    queueMicrotask(() => {
      setLogoutNotice(true);
      window.setTimeout(() => setLogoutNotice(false), 4000);
    });
  }, []);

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
    getDocs(collection(clientDb, 'cities')).then((snap) => {
      const active = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as CityConfig))
        .filter((c) => c.isActive);
      setCities(active);
      if (active.length > 0 && !active.some((c) => c.id === 'shiggaon')) {
        setSelectedCityId(active[0].id);
      }
    });
  }, []);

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
    void fetchCityCatalogWithIndexedDB(selectedCityId)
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
    return () => {
      active = false;
    };
  }, [selectedCityId]);

  useEffect(() => {
    let active = true;
    const loadRecommendations = async () => {
      setRecommendedCategoryIds([]);
      setRecommendationError(null);
      if (!user) return;
      try {
        const response = await apiFetch(
          `/api/v1/customer/recommendations?cityId=${encodeURIComponent(selectedCityId)}`
        );
        const result = (await response.json()) as { categoryIds?: string[]; error?: string };
        if (!response.ok) throw new Error(result.error || 'Could not load recommendations.');
        if (active) setRecommendedCategoryIds(result.categoryIds || []);
      } catch (error) {
        if (active) {
          setRecommendationError(
            error instanceof Error ? error.message : 'Could not load recommendations.'
          );
        }
      }
    };
    void loadRecommendations();
    return () => {
      active = false;
    };
  }, [selectedCityId, user]);

  const searchIndex = useMemo(() => {
    if (!bundle) return null;
    return createBilingualSearchIndex(bundle.items);
  }, [bundle]);

  const searchHits = useMemo(() => {
    if (!searchIndex || !queryText.trim()) return [];
    return searchCatalogWithPlanBoost(searchIndex, queryText);
  }, [searchIndex, queryText]);

  const filteredStores = useMemo(() => {
    if (!bundle) return [];
    if (selectedCategory === 'all') return bundle.stores;
    const storeIdsWithCategory = new Set(
      bundle.items.filter((i) => i.categoryId === selectedCategory).map((i) => i.storeId)
    );
    return bundle.stores.filter((s) => storeIdsWithCategory.has(s.id));
  }, [bundle, selectedCategory]);

  const recommendedItems = useMemo(() => {
    if (!bundle) return [];
    const categoryRank = new Map(recommendedCategoryIds.map((id, index) => [id, index]));
    return [...bundle.items]
      .sort((a, b) => {
        const rankA = categoryRank.get(a.categoryId);
        const rankB = categoryRank.get(b.categoryId);
        const scoreA = (rankA === undefined ? 100 : rankA) * 100 + (a.storeIsOpen ? 0 : 20) - a.searchBoostWeight;
        const scoreB = (rankB === undefined ? 100 : rankB) * 100 + (b.storeIsOpen ? 0 : 20) - b.searchBoostWeight;
        return scoreA - scoreB;
      })
      .slice(0, 4);
  }, [bundle, recommendedCategoryIds]);

  const activeCity = cities.find((c) => c.id === selectedCityId);
  const activeCityName =
    (isKn ? activeCity?.name?.kn : activeCity?.name?.en) ||
    activeCity?.name?.en ||
    (isKn ? 'ಶಿಗ್ಗಾಂವ್' : 'Shiggaon');
  const activePincode = activeCity?.pincodes?.[0] || '581205';

  const handleFocusSearch = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => searchInputRef.current?.focus(), 180);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24 text-slate-900 sm:pb-10">
      {logoutNotice && (
        <div
          role="status"
          className="fixed left-1/2 top-20 z-[100] -translate-x-1/2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-xl"
        >
          {isKn ? 'ನೀವು ಯಶಸ್ವಿಯಾಗಿ ಸೈನ್ ಔಟ್ ಆಗಿದ್ದೀರಿ.' : 'You have been signed out successfully.'}
        </div>
      )}
      {/* Compact Sticky Header + Search */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link href={`/${locale}`} className="flex shrink-0 items-center gap-2">
              <HyloDirectLogo className="h-9 w-9" />
              <div className="min-w-0">
                <span className="block text-base font-extrabold leading-tight tracking-tight text-[#1E3A8A]">
                  Hylo<span className="text-[#F59E0B]">Direct</span>
                </span>
                <div className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5">
                  <MapPin className="h-3 w-3 shrink-0 text-[#1E3A8A]" />
                  <select
                    aria-label="Select town"
                    value={selectedCityId}
                    onChange={(e) => {
                      setSelectedCityId(e.target.value);
                      setLoading(true);
                      setCatalogError(null);
                    }}
                    className="bg-transparent text-[10.5px] font-bold text-[#1E3A8A] focus:outline-none"
                  >
                    {cities.length === 0 && (
                      <option value="shiggaon">
                        {isKn ? 'ಶಿಗ್ಗಾಂವ್ • 581205' : 'Shiggaon • 581205'}
                      </option>
                    )}
                    {cities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {(isKn ? c.name?.kn : c.name?.en) || c.name?.en} • {c.pincodes?.[0] || '581205'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => loadCatalog(selectedCityId, true)}
              title={isKn ? 'ಬೆಲೆ ನವೀಕರಿಸಿ' : 'Refresh live prices'}
              className="rounded-full border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <LanguageSwitcher />

            {/* Desktop/Tablet Account Shortcuts */}
            <div className="hidden items-center gap-2 sm:flex">
              {authReady && user ? (
                <>
                  <Link
                    href={`/${locale}/wishlist`}
                    aria-label={isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-100 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    {isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}
                  </Link>

                  <Link
                    href={`/${locale}/account`}
                    aria-label={isKn ? 'ಖಾತೆ ವಿವರಗಳು' : 'Account settings'}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {isKn ? 'ಖಾತೆ' : 'Account'}
                  </Link>

                  <Link
                    href={`/${locale}/orders`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#10B981]/90"
                  >
                    <ReceiptText className="h-3.5 w-3.5" />
                    {isKn ? 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' : 'My Orders'}
                  </Link>

                  {(userRole === 'vendor' || userRole === 'admin') && (
                    <Link
                      href={userRole === 'admin' ? `/${locale}/admin` : `/${locale}/vendor/dashboard`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1E3A8A]/90"
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" />
                      {userRole === 'admin'
                        ? 'Admin'
                        : isKn
                        ? 'ನನ್ನ ಅಂಗಡಿ'
                        : 'Store Dashboard'}
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm(isKn ? 'ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out?')) return;
                      void logout()
                        .then(() => {
                          window.sessionStorage.setItem('hylodirect_logout_notice', '1');
                          router.replace(`/${locale}`);
                        })
                        .catch(() => undefined);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {isKn ? 'ಹೊರಬನ್ನಿ' : 'Sign Out'}
                  </button>
                </>
              ) : (
                <Link
                  href={`/${locale}/login`}
                  className="rounded-full bg-[#1E3A8A] px-4 py-1.5 text-xs font-bold text-[#F59E0B] hover:bg-[#1E3A8A]/95"
                >
                  {isKn ? 'ಸೈನ್ ಇನ್' : 'Sign In'}
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Search Bar */}
        <div className="mx-auto max-w-5xl px-3.5 pb-2.5 sm:px-6">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
            <input
              ref={searchInputRef}
              value={queryText}
              onChange={(e) => updateDiscoveryParam('q', e.target.value)}
              placeholder={
                isKn
                  ? 'ದಿನಸಿ, ಅಕ್ಕಿ, ಹಾಲು, ತೊಗರಿ ಬೇಳೆ ಹುಡುಕಿ...'
                  : 'Search groceries, rice, milk, toor dal...'
              }
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/10"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => updateDiscoveryParam('q', '')}
                aria-label="Clear search"
                className="absolute top-2 right-2.5 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-3.5 pt-3.5 sm:px-6 sm:pt-5">
        {catalogError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <span>{catalogError}</span>
            <button type="button" onClick={() => void loadCatalog(selectedCityId, true)} className="font-bold underline">
              {isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Try again'}
            </button>
          </div>
        )}
        {!queryText.trim() && (
          <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#14295F] via-[#1E3A8A] to-[#2549a4] px-5 py-6 text-white shadow-lg sm:px-8 sm:py-8">
            <div className="pointer-events-none absolute -right-10 -top-14 h-52 w-52 rounded-full border-[28px] border-white/5" />
            <div className="relative max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-emerald-100">
                <ShieldCheck className="h-3.5 w-3.5" />
                {isKn ? 'ನಂಬಿಕೆಯ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು' : 'Trusted neighborhood stores'}
              </span>
              <h1 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
                {isKn ? 'ನಿಮ್ಮ ನೆರೆಹೊರೆಯಿಂದ ತಾಜಾ ಖರೀದಿ.' : 'Good finds, close to home.'}
              </h1>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-blue-100">
                {isKn
                  ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳ ಬೆಲೆಗಳನ್ನು ನೋಡಿ. ಅಂಗಡಿ ನಿಮ್ಮ ಆರ್ಡರ್ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿಸಿ.'
                  : 'Compare local store prices, choose delivery or pickup, and pay by UPI only after the store accepts.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => document.getElementById('trusted-stores')?.scrollIntoView({ behavior: 'smooth' })}
                  className="min-h-11 rounded-xl bg-[#F59E0B] px-4 text-sm font-extrabold text-[#14295F] hover:bg-amber-400"
                >
                  {isKn ? 'ಅಂಗಡಿಗಳನ್ನು ಹುಡುಕಿ' : 'Explore stores'}
                </button>
                <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-3 text-xs font-semibold text-blue-50">
                  <Truck className="h-4 w-4" />
                  {isKn ? 'ಡೆಲಿವರಿ ಅಥವಾ ಉಚಿತ ಪಿಕಪ್' : 'Delivery or free pickup'}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Live Search Results */}
        {queryText.trim().length > 0 && (
          <section className="space-y-3 rounded-2xl border border-[#1E3A8A]/20 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#1E3A8A]">
                {isKn ? 'ಸಿಕ್ಕಿರುವ ಸಾಮಾನುಗಳು' : 'Matching Items'} ({searchHits.length})
              </h2>
              <button
                type="button"
                onClick={() => updateDiscoveryParam('q', '')}
                className="text-xs font-semibold text-slate-500 hover:underline"
              >
                {isKn ? 'ಅಳಿಸಿ' : 'Clear'}
              </button>
            </div>

            {searchHits.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                {isKn ? 'ಈ ಹೆಸರಿನ ಸಾಮಾನು ಲಭ್ಯವಿಲ್ಲ.' : 'No matching items found yet.'}
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {searchHits.map((hit) => (
                  <Link
                    key={hit.id}
                    href={`/${locale}/store/${hit.storeId}/product/${hit.id}?returnTo=${encodeURIComponent(getDiscoveryReturnPath())}`}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 p-3 transition hover:border-[#F59E0B] hover:shadow-xs"
                  >
                    <div className="flex items-start gap-3">
                      {hit.imageUrl ? (
                        <img
                          src={hit.imageUrl}
                          alt={hit.nameEn}
                          className="h-14 w-14 rounded-lg border border-slate-100 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-500">
                          {hit.unit}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {(isKn ? hit.nameKn : hit.nameEn) || hit.nameEn}
                        </p>
                        <p className="truncate text-xs text-slate-500">{hit.unit}</p>
                        <p className="mt-1 text-sm font-extrabold text-[#1E3A8A]">
                          ₹{hit.sellingPrice}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                      <span className="truncate font-semibold text-slate-700">
                        {(isKn ? hit.storeNameKn : hit.storeNameEn) || hit.storeNameEn}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold ${
                          hit.storeIsOpen
                            ? 'bg-[#10B981]/15 text-[#10B981]'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {hit.storeIsOpen
                          ? isKn
                            ? 'ತೆರೆದಿದೆ'
                            : 'OPEN'
                          : isKn
                          ? 'ಮುಚ್ಚಿದೆ'
                          : 'CLOSED'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Promotional Offers Carousel */}
        <PromotionalOffersCarousel
          audience="customer"
          placement="customer_landing_carousel"
          locale={locale}
          pincode={activePincode}
        />

        {/* Category Quick-Pills */}
        {bundle && bundle.categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => updateDiscoveryParam('category', '')}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                selectedCategory === 'all'
                  ? 'bg-[#1E3A8A] text-white shadow-2xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isKn ? 'ಎಲ್ಲಾ' : 'All'} ({bundle.stores.length})
            </button>
            {bundle.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => updateDiscoveryParam('category', cat.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  selectedCategory === cat.id
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {(isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en}
              </button>
            ))}
          </div>
        )}

        {!queryText.trim() && recommendedItems.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="hd-eyebrow">{isKn ? 'ಸ್ಥಳೀಯ ಆಯ್ಕೆಗಳು' : 'Local picks'}</p>
                <h2 className="mt-1 text-lg font-extrabold text-slate-950">
                  {isKn
                    ? recommendedCategoryIds.length ? 'ನಿಮಗಾಗಿ ಆಯ್ಕೆಗಳು' : `${activeCityName} ಜನಪ್ರಿಯ ಉತ್ಪನ್ನಗಳು`
                    : recommendedCategoryIds.length ? 'Picked for you' : `Popular in ${activeCityName}`}
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                {recommendedCategoryIds.length
                  ? isKn ? 'ನಿಮ್ಮ ಹಿಂದಿನ ಆರ್ಡರ್‌ಗಳ ಆಧಾರದಲ್ಲಿ' : 'Based on your past orders'
                  : isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ' : 'From local stores'}
              </span>
            </div>
            {recommendationError && (
              <p role="status" className="text-xs text-slate-500">{recommendationError}</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {recommendedItems.map((item) => (
                <article key={item.id} className="hd-surface relative overflow-hidden p-3">
                  <WishlistButton itemId={item.id} locale={locale} className="absolute right-2 top-2 h-9 w-9" />
                  <Link
                    href={`/${locale}/store/${item.storeId}/product/${item.id}?returnTo=${encodeURIComponent(getDiscoveryReturnPath())}`}
                    className="block"
                  >
                    <div className="flex h-28 items-center justify-center rounded-xl bg-slate-50">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.nameEn} className="h-full w-full rounded-xl object-contain p-2" />
                      ) : (
                        <span className="text-sm font-bold text-slate-400">{item.unit}</span>
                      )}
                    </div>
                    <h3 className="mt-2 truncate pr-9 text-sm font-bold text-slate-900">
                      {(isKn ? item.nameKn : item.nameEn) || item.nameEn}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {(isKn ? item.storeNameKn : item.storeNameEn) || item.storeNameEn} · {item.unit}
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-[#1E3A8A]">₹{item.sellingPrice}</p>
                  </Link>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Compact 1-Line Expandable "How HyloDirect Works" Strip (2A) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <button
            type="button"
            onClick={() => setGuideOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
          >
            <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-slate-800">
              <Info className="h-4 w-4 shrink-0 text-[#1E3A8A]" />
              <span className="truncate">
                {isKn
                  ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ • ಅಂಗಡಿ ಒಪ್ಪಿದ ಮೇಲೆ UPI ಪಾವತಿ'
                  : 'How HyloDirect Works • Pay after store accepts'}
              </span>
            </span>
            {guideOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
            )}
          </button>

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

        {/* Trusted Stores List */}
        <section id="trusted-stores" className="space-y-3 scroll-mt-32">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900">
              {isKn ? `${activeCityName} ನಂಬಿಕೆಯ ಅಂಗಡಿಗಳು` : `Trusted Stores in ${activeCityName}`}
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              {filteredStores.length} {isKn ? 'ಅಂಗಡಿಗಳು' : 'stores'}
            </span>
          </div>

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs font-semibold text-[#1E3A8A]">
                <HyloSpinner size="sm" label={null} />
                <span>{isKn ? 'ನಿಮ್ಮ ಹತ್ತಿರದ ಅಂಗಡಿಗಳನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ...' : 'Finding nearby stores...'}</span>
              </div>
              <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="hd-skeleton h-36 rounded-2xl border border-slate-200 bg-white p-4"
                  />
                ))}
              </div>
            </div>
          ) : filteredStores.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              {isKn
                ? 'ಈ ವಿಭಾಗದಲ್ಲಿ ಇನ್ನೂ ಅಂಗಡಿಗಳು ಸೇರಿಲ್ಲ.'
                : 'No approved stores found for this filter yet.'}
            </div>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {filteredStores.map((store) => (
                <Link
                  key={store.id}
                  href={`/${locale}/store/${store.id}`}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-[#F59E0B] hover:shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
                          <Store className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-extrabold text-slate-900 group-hover:text-[#1E3A8A] sm:text-base">
                            {(isKn ? store.name.kn : store.name.en) || store.name.en}
                          </h3>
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

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-semibold text-slate-600">
                      {store.hasOwnDelivery && (
                        <span className="inline-flex items-center gap-1">
                          <Truck className="h-3.5 w-3.5 text-[#1E3A8A]" />
                          {store.freeDeliveryMinCart > 0
                            ? isKn
                              ? `ಡೆಲಿವರಿ • ₹${store.freeDeliveryMinCart}+ ಉಚಿತ`
                              : `Store Delivery • Free above ₹${store.freeDeliveryMinCart}`
                            : isKn
                            ? `ಅಂಗಡಿ ಡೆಲಿವರಿ (₹${store.deliveryFee})`
                            : `Store Delivery (₹${store.deliveryFee})`}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <ShoppingBag className="h-3.5 w-3.5 text-[#10B981]" />
                        {isKn
                          ? `ಸೆಲ್ಫ್-ಪಿಕಪ್ ~${store.pickupPrepMinutes ?? 15} ನಿ.`
                          : `Self-Pickup ~${store.pickupPrepMinutes ?? 15} min`}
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
      </main>

      {/* Unified 5-Tab Customer Mobile Bottom Dock */}
      <CustomerBottomDock
        locale={locale}
        activeTab={queryText.trim() ? 'search' : 'home'}
        user={user}
        userRole={userRole}
        onSearchTap={handleFocusSearch}
      />
    </div>
  );
}
