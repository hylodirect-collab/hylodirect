'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useParams, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  FileText,
  LayoutGrid,
  LayoutList,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Store as StoreIcon,
  Tag,
  Truck,
} from 'lucide-react';
import { StoreProfile } from '@/types/catalog';
import { StoreItem } from '@/types/inventory';
import type { SellerOfferBanner, StoreBundle } from '@/types/phase4';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { buildGoogleMapsUrl } from '@/lib/maps';
import { HyloCategorySkeleton, HyloProductListingSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { useCart } from '@/components/customer/CartProvider';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { VoiceSearchButton } from '@/components/storefront/VoiceSearchButton';
import { SellerBannersCarousel } from '@/components/storefront/SellerBannersCarousel';
import {
  PersonalizedShelvesSection,
  type RecommendationsShelvesPayload,
} from '@/components/storefront/PersonalizedShelvesSection';
import { StoreTemplateCatalogue } from '@/components/storefront/StoreTemplateCatalogue';
import { StickyCartBar } from '@/components/storefront/StickyCartBar';
import { ParchiScannerModal } from '@/components/storefront/ParchiScannerModal';
import { StoreStampCardBanner } from '@/components/storefront/StoreStampCardBanner';
import { HorizontalScrollArrows } from '@/components/common/HorizontalScrollArrows';
import { LiveSearchPill, ShareBloom } from '@/components/ui/glass-controls';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import {
  hasActivePendingChanges,
  mergeStoreWithChanges,
  readStorePreviewDraft,
  type StorePreviewDraft,
} from '@/lib/store/pending-changes';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import {
  resolveActiveDisplayTemplate,
  resolveTemplateAccentPalette,
} from '@/lib/store/display-templates';
import {
  DEFAULT_STORE_THEME,
  getReadableForegroundHex,
  getStoreFontClass,
  isValidHexColor,
} from '@/lib/store/theme-guardrails';
import { getStoreCatalogueHeading, getVerticalMeta, resolveStoreVertical } from '@/lib/store/verticals';
import { hasDisplayableRating, resolveOrderRatingCount } from '@/lib/ratings/constants';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';

export interface InitialStorefrontData {
  store: StoreProfile;
  items: StoreItem[];
  nextCursor: string | null;
  hasMore: boolean;
  bundles: StoreBundle[];
  banners: SellerOfferBanner[];
}

export default function StorefrontPage({
  initialData = null,
}: {
  initialData?: InitialStorefrontData | null;
}) {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const tMaps = useTranslations('maps');
  const tParchi = useTranslations('parchi');
  const [parchiOpen, setParchiOpen] = useState(false);
  const params = useParams<{ storeId: string }>();
  const storeId = params.storeId;
  const searchParams = useSearchParams();
  const { user, ready: authReady } = useAuthSession();
  const { config: publicConfig } = usePublicConfig();
  const { cart, getItemQty: getGlobalItemQty, addItem, updateQty } = useCart();

  const isPreviewRequested = searchParams.get('preview') === '1';
  const matchingInitial =
    !isPreviewRequested && initialData && initialData.store.id === storeId ? initialData : null;
  const [store, setStore] = useState<StoreProfile | null>(() => matchingInitial?.store || null);
  const [previewAuthorizedFromApi, setPreviewAuthorizedFromApi] = useState(false);
  const [previewDraft, setPreviewDraft] = useState<StorePreviewDraft | null>(null);
  const [items, setItems] = useState<StoreItem[]>(() => matchingInitial?.items || []);
  const [bundles, setBundles] = useState<StoreBundle[]>(() => matchingInitial?.bundles || []);
  const [banners, setBanners] = useState<SellerOfferBanner[]>(() => matchingInitial?.banners || []);
  const [expandedBundles, setExpandedBundles] = useState<Record<string, boolean>>({});
  const [selectedVariantByGroup, setSelectedVariantByGroup] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(!matchingInitial);
  const [nextCursor, setNextCursor] = useState<string | null>(() => matchingInitial?.nextCursor || null);
  const [hasMore, setHasMore] = useState<boolean>(() => Boolean(matchingInitial?.hasMore));
  const [loadingMore, setLoadingMore] = useState(false);
  const urlQuery = searchParams.get('q') || '';
  const [filterText, setFilterText] = useState(urlQuery);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [viewModeOverride, setViewModeOverride] = useState<'list' | 'grid'>('grid');
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const [storeShelvesState, setStoreShelvesState] = useState<{
    key: string;
    shelves: RecommendationsShelvesPayload | null;
  } | null>(null);
  const headerSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = window.localStorage.getItem(`hd-storefront-view:${storeId}`);
        setViewModeOverride(saved === 'list' ? 'list' : 'grid');
      } catch {
        setViewModeOverride('grid');
      }
    });
    return () => {
      active = false;
    };
  }, [storeId]);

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

  const handleChangeViewMode = (nextMode: 'list' | 'grid') => {
    setViewModeOverride(nextMode);
    try {
      window.localStorage.setItem(`hd-storefront-view:${storeId}`, nextMode);
    } catch {
      // The in-memory preference still applies when browser storage is unavailable.
    }
  };

  useEffect(() => {
    if (!storeId) return;
    if (isPreviewRequested && !authReady) return;
    let active = true;
    if (!isPreviewRequested && initialData && initialData.store.id === storeId) {
      queueMicrotask(() => {
        if (!active) return;
        setStore(initialData.store);
        setPreviewAuthorizedFromApi(false);
        setItems(initialData.items);
        setBundles(initialData.bundles);
        setBanners(initialData.banners);
        setNextCursor(initialData.nextCursor || null);
        setHasMore(Boolean(initialData.hasMore));
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }
    const loadStorefront = async () => {
      setLoading(true);
      try {
        const endpoint = isPreviewRequested
          ? `/api/v1/stores/${encodeURIComponent(storeId)}?limit=24&preview=1`
          : `/api/v1/stores/${encodeURIComponent(storeId)}?limit=24`;
        const res = isPreviewRequested
          ? await apiFetch(endpoint, { cache: 'no-store' })
          : await fetch(endpoint, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            store?: StoreProfile | null;
            previewAuthorized?: boolean;
            items?: StoreItem[];
            bundles?: StoreBundle[];
            banners?: SellerOfferBanner[];
            nextCursor?: string | null;
            hasMore?: boolean;
          };
          if (!active) return;
          if (data.store) setStore(data.store);
          setPreviewAuthorizedFromApi(Boolean(data.previewAuthorized));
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
  }, [storeId, isPreviewRequested, authReady, user?.uid]);

  const isAuthorizedPreview = useMemo(() => {
    if (!isPreviewRequested || !store) return false;
    if (previewAuthorizedFromApi) return true;
    if (!authReady || !user) return false;
    const isOwner = user.uid === store.id || user.uid === store.ownerUid;
    const isAdminOrSubAdmin =
      user.role === 'admin' ||
      Boolean(user.adminRole) ||
      Boolean(user.roles?.includes('admin'));
    return isOwner || isAdminOrSubAdmin;
  }, [isPreviewRequested, store, previewAuthorizedFromApi, authReady, user]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (!isAuthorizedPreview || !storeId) {
        setPreviewDraft(null);
        return;
      }
      setPreviewDraft(readStorePreviewDraft(storeId));
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedPreview, storeId]);

  const displayStore = useMemo<StoreProfile | null>(() => {
    if (!store) return null;
    if (!isAuthorizedPreview) return store;
    let merged = store;
    if (hasActivePendingChanges(store)) {
      merged = mergeStoreWithChanges(merged, store.pendingChanges);
    }
    if (previewDraft) {
      merged = mergeStoreWithChanges(merged, previewDraft);
    }
    return merged;
  }, [store, isAuthorizedPreview, previewDraft]);

  const storeShelvesKey =
    displayStore?.id && displayStore?.cityId && !isAuthorizedPreview
      ? `${displayStore.cityId}:${displayStore.id}:${user?.uid || ''}`
      : '';

  const storeShelves =
    storeShelvesKey && storeShelvesState?.key === storeShelvesKey
      ? storeShelvesState.shelves
      : null;

  useEffect(() => {
    if (!storeShelvesKey || !displayStore?.id || !displayStore?.cityId) return;
    let active = true;
    void apiFetch(
      `/api/v1/customer/recommendations?cityId=${encodeURIComponent(displayStore.cityId)}&storeId=${encodeURIComponent(displayStore.id)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { shelves?: RecommendationsShelvesPayload } | null) => {
        if (active) setStoreShelvesState({ key: storeShelvesKey, shelves: data?.shelves ?? null });
      })
      .catch(() => {
        if (active) setStoreShelvesState({ key: storeShelvesKey, shelves: null });
      });
    return () => {
      active = false;
    };
  }, [storeShelvesKey, displayStore?.id, displayStore?.cityId]);

  const storeCityName = useMemo(() => {
    const cid = displayStore?.cityId || '';
    const cityEntry = cid ? publicConfig.cities?.[cid] : undefined;
    return (isKn ? cityEntry?.name?.kn : cityEntry?.name?.en) || cityEntry?.name?.en || cid;
  }, [displayStore?.cityId, isKn, publicConfig.cities]);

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

  const [previewNotice, setPreviewNotice] = useState<string | null>(null);

  const updateItemQty = (item: StoreItem, delta: number) => {
    if (!displayStore) return;
    if (isAuthorizedPreview) {
      setPreviewNotice(
        isKn
          ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್ — ಇಲ್ಲಿ ಆರ್ಡರ್ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ.'
          : 'Preview mode — ordering is disabled.'
      );
      window.setTimeout(() => setPreviewNotice(null), 3000);
      return;
    }
    if (delta > 0 && getItemQty(item.id) === 0) {
      addItem({
        storeItemId: item.id,
        masterItemId: item.masterItemId,
        storeId: displayStore.id,
        storeName: displayStore.name,
        cityId: displayStore.cityId,
        categoryId: item.categoryId,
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

    // Group store items sharing a variantGroupId OR same base product name into single cards with inline size pills
    const normalizeBaseName = (item: StoreItem): string => {
      const raw = String(item.name?.en || item.name?.kn || '')
        .toLowerCase()
        .replace(/\(.*?\)/g, ' ')
        .replace(/\b(twin\s*pack|value\s*pack|family\s*pack|combo\s*pack|refill|mosquito\s*refill|single|pack\s*of\s*\d+)\b/g, ' ')
        .replace(/\b\d+(?:\.\d+)?\s*(kg|g|gm|gms|ml|l|ltr|pcs|pc|pack|x\s*\d+)\b/g, ' ')
        .replace(/[^a-z0-9\s]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return raw;
    };
    const parseSizeSortValue = (unit?: string): number => {
      const m = String(unit || '')
        .trim()
        .toLowerCase()
        .match(/(\d+(?:\.\d+)?)\s*(ml|l|ltr|g|gm|kg|pcs|pc|pack)/);
      if (!m) return Number.MAX_SAFE_INTEGER;
      const n = Number(m[1]);
      if (m[2] === 'kg' || m[2] === 'l' || m[2] === 'ltr') return n * 1000;
      if (m[2] === 'g' || m[2] === 'gm' || m[2] === 'ml') return n;
      return n * 10000;
    };
    const grouped = new Map<string, StoreItem[]>();
    for (const item of list) {
      let groupKey: string;
      if (item.variantGroupId) {
        groupKey = `vg:${item.variantGroupId}`;
      } else {
        const base = normalizeBaseName(item);
        const cat = String(item.categoryId || '').toLowerCase();
        groupKey = base.length >= 4 ? `base:${cat}:${base}` : `item:${item.id}`;
      }
      const existing = grouped.get(groupKey);
      if (existing) existing.push(item);
      else grouped.set(groupKey, [item]);
    }
    return Array.from(grouped.entries()).map(([groupKey, variants]) => ({
      groupKey,
      variants: [...variants].sort(
        (a, b) =>
          Number(b.isAvailable) - Number(a.isAvailable) ||
          parseSizeSortValue(a.unit) - parseSizeSortValue(b.unit) ||
          a.sellingPrice - b.sellingPrice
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
    () => evaluateStoreAvailability(displayStore, locale),
    [displayStore, locale]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--hd-canvas)] pb-24" aria-busy="true">
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="mx-auto max-w-5xl px-4 py-4">
            <div className="hd-skeleton h-14 rounded-2xl bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
        <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
          <HyloCategorySkeleton count={8} />
          <HyloProductListingSkeleton count={8} />
        </main>
      </div>
    );
  }

  if (!displayStore || ((!displayStore.isApproved || displayStore.isPausedForDues) && !isAuthorizedPreview)) {
    const unavailableTitle = !displayStore
      ? isKn
        ? 'ಅಂಗಡಿ ಕಂಡುಬಂದಿಲ್ಲ'
        : 'Store not found'
      : isKn
        ? 'ಈ ಅಂಗಡಿ ಈಗ ಗ್ರಾಹಕರಿಗೆ ಲಭ್ಯವಿಲ್ಲ'
        : 'This store is not currently available';
    const unavailableCopy = !displayStore
      ? isKn
        ? 'ನೀವು ಹುಡುಕುತ್ತಿರುವ ಅಂಗಡಿ ಲಭ್ಯವಿಲ್ಲ ಅಥವಾ ತಾತ್ಕಾಲಿಕವಾಗಿ ತೆಗೆದುಹಾಕಲಾಗಿದೆ.'
        : 'The store link may be outdated or the merchant is still completing setup.'
      : isKn
        ? 'ಅಂಗಡಿ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ ಅಥವಾ ತಾತ್ಕಾಲಿಕವಾಗಿ ವಿರಾಮದಲ್ಲಿದೆ.'
        : 'This store is pending approval or temporarily paused. Explore other nearby local stores.';

    return (
      <div className="min-h-screen bg-[var(--hd-canvas)] pb-24">
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4">
            <Link
              href={`/${locale}/stores`}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold leading-[1.5] text-brand dark:text-info"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>HyloDirect</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-12 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-info-surface text-brand dark:text-info">
            <StoreIcon className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-bold leading-[1.45] text-ink">{unavailableTitle}</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{unavailableCopy}</p>
          <div className="mt-5 flex w-full max-w-xs gap-2">
            <Link
              href={`/${locale}/stores`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover"
            >
              {isKn ? 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'Browse Stores'}
            </Link>
            <Link
              href={`/${locale}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {isKn ? 'ಮುಖಪುಟ' : 'Go Home'}
            </Link>
          </div>
        </main>

        <CustomerBottomDock
          locale={locale}
          activeTab="home"
          user={user}
          userRole={user?.role || 'customer'}
        />
      </div>
    );
  }

  const rawApprovedTheme =
    displayStore?.theme && (isAuthorizedPreview || displayStore.theme.status === 'APPROVED')
      ? displayStore.theme
      : null;
  const activeThemeAccentHex =
    rawApprovedTheme && isValidHexColor(rawApprovedTheme.accentHex)
      ? rawApprovedTheme.accentHex
      : DEFAULT_STORE_THEME.accentHex;
  const activeTheme = rawApprovedTheme
    ? {
        ...DEFAULT_STORE_THEME,
        ...rawApprovedTheme,
        accentHex: activeThemeAccentHex,
        accentForegroundHex: getReadableForegroundHex(activeThemeAccentHex),
        softSurfaceHex: isValidHexColor(rawApprovedTheme.softSurfaceHex)
          ? rawApprovedTheme.softSurfaceHex
          : DEFAULT_STORE_THEME.softSurfaceHex,
        highlightBadges: Array.isArray(rawApprovedTheme.highlightBadges)
          ? rawApprovedTheme.highlightBadges
          : [],
      }
    : {
        ...DEFAULT_STORE_THEME,
        accentHex: activeThemeAccentHex,
        accentForegroundHex: getReadableForegroundHex(activeThemeAccentHex),
      };
  const hasCustomApprovedTheme = Boolean(
    rawApprovedTheme &&
      ((rawApprovedTheme.presetId && rawApprovedTheme.presetId !== 'hylo_navy') ||
        (isValidHexColor(rawApprovedTheme.accentHex) &&
          rawApprovedTheme.accentHex.trim().toUpperCase() !== DEFAULT_STORE_THEME.accentHex.toUpperCase()))
  );
  const accentPalette = resolveTemplateAccentPalette(
    displayStore.templateAccent,
    activeTheme.accentHex || '#1E3A8A',
    activeTheme.accentForegroundHex || '#FFFFFF',
    activeTheme.softSurfaceHex || '#EFF6FF'
  );
  const themeAccent = hasCustomApprovedTheme
    ? activeTheme.accentHex
    : displayStore.templateAccent
      ? accentPalette.hex
      : activeTheme.accentHex || '#1E3A8A';
  const themeAccentFg = hasCustomApprovedTheme
    ? getReadableForegroundHex(themeAccent)
    : displayStore.templateAccent
      ? accentPalette.fgHex
      : getReadableForegroundHex(themeAccent);
  const themeSoftSurface = hasCustomApprovedTheme
    ? activeTheme.softSurfaceHex || '#EFF6FF'
    : displayStore.templateAccent
      ? accentPalette.softHex
      : activeTheme.softSurfaceHex || '#EFF6FF';
  const resolvedTemplateInfo = resolveActiveDisplayTemplate({
    store: {
      id: displayStore.id,
      name: displayStore.name,
      storeCategory: displayStore.storeCategory,
      topCategoryIds: storeCategories,
      displayTemplate: displayStore.displayTemplate,
      adminTemplateOverride: displayStore.adminTemplateOverride,
    },
    adminVerticalMap: publicConfig.verticalTemplateDefaults || null,
  });
  const preservesFeaturedTemplate = [
    'combo_shelf',
    'rack_spotlight',
    'editorial_hero',
  ].includes(resolvedTemplateInfo.template);
  const effectiveTemplate = preservesFeaturedTemplate
    ? resolvedTemplateInfo.template
    : viewModeOverride === 'list'
      ? 'ledger_list'
      : 'bazaar_grid';
  const storeCartActive =
    !isAuthorizedPreview && Boolean(cart && cart.storeId === displayStore.id && cart.items.length > 0);
  const storeCartSubtotal = storeCartActive
    ? cart!.items.reduce((sum, ci) => sum + ci.sellingPrice * ci.qty, 0)
    : 0;
  const draftExplicitLogo = Boolean(isAuthorizedPreview && previewDraft && 'logoUrl' in previewDraft);
  const draftExplicitBanner = Boolean(isAuthorizedPreview && previewDraft && 'bannerUrl' in previewDraft);
  const themeLogo = draftExplicitLogo
    ? previewDraft?.logoUrl || ''
    : displayStore.logoUrl || activeTheme.logoUrl || '';
  const themeCover = draftExplicitBanner
    ? previewDraft?.bannerUrl || ''
    : displayStore.bannerUrl || activeTheme.coverBannerUrl || '';
  const verticalMeta = getVerticalMeta(
    resolveStoreVertical({
      id: displayStore.id,
      name: displayStore.name,
      phone: displayStore.phone,
      cityId: displayStore.cityId,
      pincodes: displayStore.pincodes,
      isOpen: storeAvailability.isOpen,
      closedNote: displayStore.closedNote,
      hasOwnDelivery: displayStore.hasOwnDelivery,
      deliveryFee: displayStore.deliveryFee,
      freeDeliveryMinCart: displayStore.freeDeliveryMinCart,
      minOrderValue: displayStore.minOrderValue,
      selfPickupEnabled: displayStore.selfPickupEnabled,
      pickupPrepMinutes: displayStore.pickupPrepMinutes,
      systemDeliveryEnabled: displayStore.systemDeliveryEnabled,
      searchBoostWeight: displayStore.searchBoostWeight,
      addressLine: displayStore.place?.addressLine || '',
      landmark: displayStore.place?.landmark || '',
      openingHours: displayStore.place?.openingHours || '',
      storeCategory: displayStore.storeCategory,
      topCategoryIds: storeCategories,
    })
  );
  const storeDisplayName = sanitizeCustomerDisplayLabel(
    (isKn ? displayStore.name.kn : displayStore.name.en) || displayStore.name.en,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );
  const getBundleDisplayName = (name: { en?: string; kn?: string }) =>
    sanitizeCustomerDisplayLabel(
      (isKn ? name.kn : name.en) || name.en,
      isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
    );

  return (
    <div
      style={
        {
          '--store-accent': themeAccent,
          '--store-accent-fg': themeAccentFg,
          '--hd-store-accent': themeAccent,
          '--hd-soft-surface': themeSoftSurface,
        } as React.CSSProperties
      }
      className={`bg-canvas min-h-screen ${getStoreFontClass(activeTheme.fontPreset)} ${
        storeCartActive
          ? 'pb-[calc(9.5rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {isAuthorizedPreview && (
        <div
          role="status"
          className="border-b border-accent/40 bg-accent-surface px-3.5 py-2 text-xs font-semibold leading-[1.5] text-accent-ink"
        >
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 sm:px-2.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-600" aria-hidden="true" />
              {isKn
                ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್ (ಅನುಮೋದನೆಯಾಗದ ಕರಡು)'
                : 'Preview Mode (Unapproved Draft)'}
            </span>
            <Link
              href={`/${locale}/vendor/dashboard`}
              className="rounded-lg bg-amber-950 px-2.5 py-1 text-xs font-bold text-amber-50 hover:bg-amber-900"
            >
              {isKn ? 'ಸೆಟ್ಟಿಂಗ್ಸ್‌ಗೆ ಹಿಂತಿರುಗಿ' : 'Back to Store Settings'}
            </Link>
          </div>
        </div>
      )}
      {/* Unified Rich Bold Diagonal Seller-Theme Gradient Hero Header (CR-64) */}
      <header className="hd-seller-rich rounded-b-3xl shadow-sm">
        <div className="relative z-10 mx-auto max-w-4xl space-y-3 px-3.5 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 sm:px-6 sm:pt-5 sm:pb-5">
          {/* Identity Row: Elevated 56x56 White-Backed Logo Badge + Badges + Airy Name + Tagline + Address */}
          <div className="flex items-start gap-3.5">
            <div className="hd-rich-logo-badge h-14 w-14 shrink-0 overflow-hidden rounded-2xl">
              {themeLogo ? (
                <img
                  src={themeLogo}
                  alt={storeDisplayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className="flex h-full w-full items-center justify-center"
                  style={{ color: themeAccent }}
                >
                  <StoreIcon className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="hd-rich-frosted whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold leading-[1.4]">
                  {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold leading-[1.4] ${
                    storeAvailability.isOpen ? 'hd-band-status-open' : 'hd-band-status-closed'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      storeAvailability.isOpen ? 'bg-success' : 'bg-accent'
                    }`}
                    aria-hidden="true"
                  />
                  {storeAvailability.isOpen
                    ? isKn
                      ? `ತೆರೆದಿದೆ`
                      : `Open`
                    : isKn
                      ? `ಮುಚ್ಚಿದೆ · ${storeAvailability.nextEventLabel || ''}`
                      : `Closed · ${storeAvailability.nextEventLabel || 'Opens soon'}`}
                </span>
                {(() => {
                  const orderRatingCount = resolveOrderRatingCount(displayStore);
                  return hasDisplayableRating(displayStore.averageRating, orderRatingCount) ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-accent-surface px-2.5 py-0.5 text-xs font-semibold leading-[1.4] text-accent-ink tabular-nums">
                      <Star className="h-3 w-3 fill-accent text-accent" strokeWidth={1.75} aria-hidden="true" />
                      {displayStore.averageRating!.toFixed(1)} ({orderRatingCount})
                    </span>
                  ) : (
                    <span className="hd-rich-frosted inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold leading-[1.4]">
                      {isKn ? 'ಹೊಸದು' : 'New'}
                    </span>
                  );
                })()}
              </div>
              <h1
                className={`font-store-display mt-1.5 text-[21px] font-bold tracking-[-0.008em] ${
                  isKn ? 'leading-[1.4]' : 'leading-[1.28]'
                }`}
              >
                {storeDisplayName}
              </h1>
              {(() => {
                const storeMapsUrl = buildGoogleMapsUrl({
                  googleMapsUrl: displayStore.place?.googleMapsUrl,
                  location: displayStore.place?.location,
                  name: storeDisplayName,
                  address: [displayStore.place?.addressLine, displayStore.place?.landmark]
                    .filter(Boolean)
                    .join(', '),
                  townName: storeCityName,
                });
                const addressText = [displayStore.place?.addressLine, displayStore.place?.landmark]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div className="mt-1 space-y-0.5">
                    {activeTheme.tagline && (
                      <p className="text-xs font-medium leading-relaxed opacity-95">
                        {activeTheme.tagline}
                      </p>
                    )}
                    {addressText && (
                      <a
                        href={storeMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={tMaps('openInGoogleMaps')}
                        className="inline-flex max-w-full items-center gap-1 text-xs font-medium leading-relaxed underline decoration-current/55 underline-offset-2 opacity-95 hover:opacity-100"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">{addressText}</span>
                      </a>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {!storeAvailability.isOpen && (
            <div className="hd-rich-frosted flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                {isKn
                  ? `ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ (${storeAvailability.nextEventLabel || displayStore.closedNote || 'ಶೀಘ್ರದಲ್ಲೇ ತೆರೆಯುತ್ತದೆ'}).`
                  : `Currently closed (${storeAvailability.nextEventLabel || displayStore.closedNote || 'Check back soon'}). Ordering is paused.`}
              </span>
            </div>
          )}

          {/* Frosted Horizontal Metadata Rail */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs font-semibold whitespace-nowrap tabular-nums [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {displayStore.hasOwnDelivery ? (
              <span className="hd-rich-frosted inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1">
                <Truck className="h-3.5 w-3.5" />
                {displayStore.freeDeliveryMinCart > 0
                  ? isKn
                    ? `₹${displayStore.freeDeliveryMinCart}+ ಉಚಿತ ಡೆಲಿವರಿ`
                    : `Free delivery ₹${displayStore.freeDeliveryMinCart}+`
                  : isKn
                    ? `ಡೆಲಿವರಿ ₹${displayStore.deliveryFee}`
                    : `Delivery ₹${displayStore.deliveryFee}`}
              </span>
            ) : (
              <span className="hd-rich-frosted inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1">
                <Truck className="h-3.5 w-3.5" />
                {isKn ? 'ರನ್ನರ್ ಡೆಲಿವರಿ' : 'Runner Delivery'}
              </span>
            )}
            <span className="hd-rich-frosted inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1">
              <ShoppingBag className="h-3.5 w-3.5" />
              {isKn
                ? `ಉಚಿತ ಪಿಕಪ್ ~${displayStore.pickupPrepMinutes} ನಿ.`
                : `~${displayStore.pickupPrepMinutes}m pickup`}
            </span>
            {displayStore.minOrderValue > 0 && (
              <span className="hd-rich-frosted inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1">
                <Clock className="h-3.5 w-3.5" />
                {isKn ? `ಕನಿಷ್ಠ ₹${displayStore.minOrderValue}` : `Min ₹${displayStore.minOrderValue}`}
              </span>
            )}
          </div>
        </div>
      </header>

      <div ref={headerSentinelRef} aria-hidden="true" className="h-px w-full" />

      {/* Sticky Compact Gradient Header (CR-67) + Search Bar + Category Pills */}
      <div className="sticky top-0 z-30">
        {/* Smoothly revealed Rich Bold diagonal seller-theme sticky bar (never shares element with `sticky`) */}
        <div
          aria-hidden={!headerCollapsed}
          className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            headerCollapsed ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="overflow-hidden">
            <div
              className={`hd-seller-rich shadow-sm transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:transform-none ${
                headerCollapsed
                  ? 'translate-y-0 opacity-100'
                  : 'pointer-events-none -translate-y-2 opacity-0'
              }`}
            >
              <div className="relative z-10 mx-auto flex max-w-4xl items-center justify-between gap-2.5 px-3.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:px-6">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Link
                    href={`/${locale}/stores`}
                    tabIndex={headerCollapsed ? 0 : -1}
                    aria-label={isKn ? 'ಎಲ್ಲಾ ಮಳಿಗೆಗಳು' : 'All Stores'}
                    className="hd-rich-frosted flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition hover:opacity-90 active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                  </Link>
                  <span
                    className={`font-store-display truncate text-sm font-bold tracking-[-0.005em] ${
                      isKn ? 'leading-[1.4]' : 'leading-[1.3]'
                    }`}
                  >
                    {storeDisplayName}
                  </span>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold leading-none ${
                    storeAvailability.isOpen ? 'hd-band-status-open' : 'hd-band-status-closed'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      storeAvailability.isOpen ? 'bg-success' : 'bg-accent'
                    }`}
                    aria-hidden="true"
                  />
                  {storeAvailability.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky In-Store Search & Category Jump Bar */}
        <div
          className="border-b border-line bg-surface/95 backdrop-blur-md shadow-2xs"
          style={{ borderBottomColor: `${themeAccent}33` }}
        >
          <div className="mx-auto max-w-4xl space-y-2 px-3.5 py-2 sm:px-6">
          {/* Sticky In-Store Search & Category Jump Bar */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
              <LiveSearchPill
                value={filterText}
                matchCount={
                  menuGroups.length + visibleBundles.length
                }
                locale={locale}
                placeholder={
                  isKn
                    ? `${storeDisplayName} ನಲ್ಲಿ ಹುಡುಕಿ...`
                    : `Search in ${storeDisplayName}...`
                }
                ariaLabel={isKn ? `${storeDisplayName} ನಲ್ಲಿ ಹುಡುಕಿ` : `Search in ${storeDisplayName}`}
                clearLabel={isKn ? 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ' : 'Clear store search'}
                onChange={updateFilter}
                trailingAction={
                  <VoiceSearchButton
                    locale={locale}
                    onTranscript={(text) => updateFilter(text)}
                  />
                }
              />
              </div>
              {!isAuthorizedPreview && (
                <button
                  type="button"
                  onClick={() => setParchiOpen(true)}
                  aria-label={tParchi('openBtn')}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-brand transition hover:bg-surface-subtle dark:text-accent"
                >
                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline [&:lang(kn)]:leading-[1.4]">
                    {tParchi('openBtnShort')}
                  </span>
                </button>
              )}
            </div>
              {filterText.trim() && (
                <p className="px-1 text-xs font-semibold text-slate-600 dark:text-slate-300" aria-live="polite">
                  {isKn
                    ? `${menuGroups.length + visibleBundles.length} ಫಲಿತಾಂಶಗಳು “${filterText.trim()}” ಗಾಗಿ`
                    : `Showing ${menuGroups.length + visibleBundles.length} results for “${filterText.trim()}”`}
                </p>
              )}

            <HorizontalScrollArrows
              locale={locale}
              size="sm"
              scrollClassName="flex gap-1.5 overflow-x-auto pb-0.5"
            >
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-xs font-semibold leading-[1.5] transition ${
                  selectedCategoryId === 'all'
                    ? 'shadow-2xs'
                    : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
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
                  className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-xs font-semibold leading-[1.5] transition ${
                    selectedCategoryId === '__bestsellers'
                      ? 'shadow-2xs'
                      : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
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
                  className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-xs font-semibold leading-[1.5] transition ${
                    selectedCategoryId === '__combos'
                      ? 'shadow-2xs'
                      : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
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
                  className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-xs font-semibold leading-[1.5] capitalize transition ${
                    selectedCategoryId === cid
                      ? 'shadow-2xs'
                      : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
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
            </HorizontalScrollArrows>
          </div>
        </div>
        </div>
      </div>

      <main className="mx-auto max-w-4xl space-y-2.5 px-3 pt-2.5 pb-4 sm:p-5">
        {!isAuthorizedPreview && Boolean(user) && (
          <StoreStampCardBanner
            storeId={displayStore.id}
            authenticated={Boolean(user)}
          />
        )}
        {(activeTheme.story || activeTheme.highlightBadges.length > 0) && (
          <section
            className={`overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs ${
              activeTheme.layoutTemplate === 'featured_hero' ? 'hd-soft-surface' : ''
            }`}
          >
            {(activeTheme.highlightBadges.length > 0 || activeTheme.story) && (
              <div className="space-y-1.5 p-2.5 sm:p-3">
                {activeTheme.highlightBadges.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {activeTheme.highlightBadges.map((badge) => (
                      <span
                        key={badge}
                        className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold leading-[1.5]"
                        style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                )}
                {activeTheme.story && (
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">{activeTheme.story}</p>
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

        {!isAuthorizedPreview && !filterText.trim() && selectedCategoryId === 'all' && storeShelves && (
          <PersonalizedShelvesSection
            locale={locale}
            cityId={displayStore.cityId}
            cityName={storeCityName}
            returnTo={getStoreReturnPath()}
            shelves={storeShelves}
            hideStoreLabel
            accentHex={themeAccent}
            accentForegroundHex={themeAccentFg}
            softSurfaceHex={themeSoftSurface}
          />
        )}

        {visibleBundles.length > 0 && (
          <section className="space-y-2.5 rounded-2xl border border-accent/30 bg-accent-surface p-3 sm:p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-base font-semibold leading-[1.5] text-ink">
                <Sparkles className="h-4 w-4 text-accent" strokeWidth={1.75} aria-hidden="true" />
                {isKn ? 'ವಿಶೇಷ ಕಾಂಬೊ & ಬಂಡಲ್‌ಗಳು' : 'Combos & Value Bundles'}
              </h2>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {visibleBundles.length === 1
                  ? isKn
                    ? '1 ಕಾಂಬೊ'
                    : '1 combo'
                  : isKn
                    ? `${visibleBundles.length} ಕಾಂಬೊಗಳು`
                    : `${visibleBundles.length} combos`}
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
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
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold leading-[1.5]"
                          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                        >
                          <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                          {isKn
                            ? `ಕಾಂಬೊ · ${bundle.constituents.length} ${bundle.constituents.length === 1 ? 'ಉತ್ಪನ್ನ' : 'ಉತ್ಪನ್ನಗಳು'}`
                            : `Combo · ${bundle.constituents.length} ${bundle.constituents.length === 1 ? 'item' : 'items'}`}
                        </span>
                        {disc > 0 && (
                          <span className="rounded-md bg-success-surface px-1.5 py-0.5 text-xs font-semibold leading-[1.5] text-success tabular-nums">
                            {disc}% OFF
                          </span>
                        )}
                      </div>

                      <h3 className="line-clamp-2 text-sm font-semibold leading-[1.5] text-ink sm:text-base">
                        {getBundleDisplayName(bundle.name)}
                      </h3>

                      {bundle.description && (
                        <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{bundle.description}</p>
                      )}

                      <div className="flex items-baseline gap-2">
                        <span className="hd-accent-text text-base font-bold leading-[1.5] tabular-nums">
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
                          className="hd-accent-text text-xs font-bold underline-offset-2 hover:underline"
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
                          <ul className="mt-1.5 space-y-0.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 p-2 text-xs text-slate-700 dark:text-slate-300">
                            {bundle.constituents.map((c) => (
                              <li key={c.storeItemId}>
                                • {c.qtyPerBundle}× {getBundleDisplayName(c.name)} ({c.unit})
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="flex w-24 shrink-0 flex-col items-center gap-2">
                      <HyloShimmerImage
                        src={bundle.imageUrl || themeCover || themeLogo || '/assets/placeholders/products/default-product.svg'}
                        alt={getBundleDisplayName(bundle.name)}
                        className="h-24 w-24 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                        imgClassName={bundle.imageUrl ? 'object-contain p-1.5' : 'object-cover'}
                      />
                      {!canOrderBundle ? (
                        <span className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 py-2 text-center text-xs font-bold text-slate-600 dark:text-slate-300">
                          {!storeAvailability.isOpen ? (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed') : isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of stock'}
                        </span>
                      ) : bQty === 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            addItem({
                              storeItemId: bundle.id,
                              masterItemId: bundle.id,
                              storeId: displayStore.id,
                              storeName: displayStore.name,
                              cityId: displayStore.cityId,
                              categoryId: bundle.categoryId || 'bundles',
                              name: bundle.name,
                              unit: `Combo (${bundle.constituents.length} ${bundle.constituents.length === 1 ? 'item' : 'items'})`,
                              imageUrl: bundle.imageUrl || themeCover || themeLogo || '',
                              mrp: bundle.mrp,
                              sellingPrice: bundle.bundlePrice,
                              stockQty: stock,
                              isCombo: true,
                              bundleId: bundle.id,
                              bundleConstituents: bundle.constituents,
                            })
                          }
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-xl text-xs font-semibold leading-[1.5] active:scale-[0.98]"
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
                          <span className="text-xs font-bold leading-[1.5] tabular-nums">{bQty}</span>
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
          <p className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {isKn ? 'ಈ ಅಂಗಡಿಯಲ್ಲಿ ಹೊಂದಿಕೆಯಾಗುವ ಉತ್ಪನ್ನಗಳಿಲ್ಲ.' : 'No items match your filter in this store.'}
          </p>
        ) : menuGroups.length > 0 && (
          <section aria-label={getStoreCatalogueHeading({ storeCategory: displayStore.storeCategory, name: displayStore.name, topCategoryIds: storeCategories }, locale)} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="truncate text-base font-semibold leading-[1.5] text-ink">
                  {getStoreCatalogueHeading(
                    { storeCategory: displayStore.storeCategory, name: displayStore.name, topCategoryIds: storeCategories },
                    locale
                  )}
                </h2>
                <span className="shrink-0 text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  ({menuGroups.length})
                </span>
              </div>

              {/* Product layout preference is stored per store; featured templates remain intact. */}
              <div
                role="group"
                aria-label={isKn ? 'ಪಟ್ಟಿ ಅಥವಾ ಗ್ರಿಡ್ ನೋಟ' : 'Switch product view'}
                className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 shadow-2xs"
              >
                <button
                  type="button"
                  aria-pressed={viewModeOverride === 'list'}
                  onClick={() => handleChangeViewMode('list')}
                  style={
                    viewModeOverride === 'list'
                      ? { backgroundColor: themeAccent, color: themeAccentFg }
                      : undefined
                  }
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold leading-[1.5] transition ${
                    viewModeOverride === 'list'
                      ? 'shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isKn ? 'ಪಟ್ಟಿ' : 'List'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewModeOverride === 'grid'}
                  onClick={() => handleChangeViewMode('grid')}
                  style={
                    viewModeOverride === 'grid'
                      ? { backgroundColor: themeAccent, color: themeAccentFg }
                      : undefined
                  }
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold leading-[1.5] transition ${
                    viewModeOverride === 'grid'
                      ? 'shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isKn ? 'ಗ್ರಿಡ್' : 'Grid'}</span>
                </button>
              </div>
            </div>

            <StoreTemplateCatalogue
              template={effectiveTemplate}
              catalogueViewMode={viewModeOverride}
              locale={locale}
              storeId={displayStore.id}
              storeIsApproved={displayStore.isApproved}
              storePausedForDues={displayStore.isPausedForDues}
              storeIsOpen={storeAvailability.isOpen}
              storeClosedLabel={storeAvailability.nextEventLabel}
              previewMode={isAuthorizedPreview}
              freeDeliveryMinCart={displayStore.freeDeliveryMinCart}
              cartSubtotal={storeCartSubtotal}
              hasOwnDelivery={displayStore.hasOwnDelivery}
              storeTagline={activeTheme.tagline}
              storeStory={activeTheme.story}
              themeAccent={themeAccent}
              themeAccentFg={themeAccentFg}
              softSurfaceHex={themeSoftSurface}
              menuGroups={menuGroups}
              selectedVariantByGroup={selectedVariantByGroup}
              onSelectVariant={(groupKey, itemId) =>
                setSelectedVariantByGroup((prev) => ({ ...prev, [groupKey]: itemId }))
              }
              getItemQty={getItemQty}
              onUpdateQty={updateItemQty}
              returnPath={getStoreReturnPath()}
            />
            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMoreItems()}
                className="w-full min-h-[44px] rounded-2xl border border-line bg-surface text-xs font-semibold leading-[1.5] text-brand hover:bg-surface-subtle disabled:opacity-50 dark:text-info"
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

      {previewNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-sm rounded-2xl border border-accent/40 bg-accent-surface px-4 py-2.5 text-center text-xs font-semibold leading-[1.5] text-accent-ink shadow-md"
        >
          {previewNotice}
        </div>
      )}

      {!isAuthorizedPreview && (
        <StickyCartBar locale={locale} hasBottomDock={true} storeId={displayStore.id} />
      )}

      {!isAuthorizedPreview && parchiOpen && (
        <ParchiScannerModal
          open={parchiOpen}
          onClose={() => setParchiOpen(false)}
          role="buyer"
          storeId={displayStore.id}
          storeNameEn={displayStore.name?.en || ''}
          storeNameKn={displayStore.name?.kn}
          cityId={displayStore.cityId || ''}
        />
      )}

      {/* BUG-53 Fix: Keep `fixed` outside `.hd-seller-rich` so unlayered `position: relative` never traps the dock */}
      <nav
        aria-label={isKn ? 'ಅಂಗಡಿ ಕ್ರಿಯೆಗಳು' : 'Store actions'}
        className="pointer-events-none fixed right-3 bottom-[calc(0.65rem+env(safe-area-inset-bottom))] left-3 z-40 mx-auto max-w-md"
      >
        <div className="hd-seller-rich pointer-events-auto rounded-full p-1.5 shadow-lg">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <Link
              href={`/${locale}/stores`}
              className="hd-rich-pill-white inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-bold leading-[1.4] transition active:scale-[0.97]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              <span>{isKn ? 'ಎಲ್ಲಾ ಮಳಿಗೆಗಳು' : 'All Stores'}</span>
            </Link>

            <div className="flex shrink-0 items-center gap-1.5">
              <a
                href={buildGoogleMapsUrl({
                  googleMapsUrl: displayStore.place?.googleMapsUrl,
                  location: displayStore.place?.location,
                  name: storeDisplayName,
                  address: [displayStore.place?.addressLine, displayStore.place?.landmark]
                    .filter(Boolean)
                    .join(', '),
                  townName: storeCityName,
                })}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={tMaps('openInGoogleMaps')}
                title={tMaps('directions')}
                className="hd-rich-frosted inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:opacity-90 active:scale-[0.96]"
              >
                <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              </a>
              <ShareBloom
                url={`/${locale}/store/${encodeURIComponent(displayStore.id)}`}
                title={storeDisplayName}
                text={
                  activeTheme.tagline ||
                  (isKn
                    ? `HyloDirect ನಲ್ಲಿ ${storeDisplayName} ಸ್ಥಳೀಯ ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ.`
                    : `Shop local products from ${storeDisplayName} on HyloDirect.`)
                }
                locale={locale}
                className="hd-rich-dock-share"
              />
            </div>
          </div>
        </div>
      </nav>
    </div>
  );
}
