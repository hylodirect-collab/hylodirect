'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BadgePercent,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Megaphone,
  Package,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { FormSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { BrandedPickerTrigger, BrandedSelectionSheet } from '@/components/common/BrandedSelectionSheet';
import { StickyBottomBar, StickyButton, StickySummary } from '@/components/common/StickyActionSystem';
import { broadcastPublicConfigChange } from '@/components/common/PublicConfigProvider';
import { listAdminData } from '@/lib/api/admin-client';
import { apiFetch } from '@/lib/api/client';
import {
  DEFAULT_MERCHANDISING_CONFIG,
  DEFAULT_STORE_VERTICAL_RULES,
  mergeMerchandisingConfig,
} from '@/lib/merchandising/defaults';
import { isValidHexColor, STORE_THEME_PRESETS, type StoreThemePreset } from '@/lib/store/theme-guardrails';
import {
  DISPLAY_TEMPLATES_META,
  tryNormalizeDisplayTemplate,
  type StorefrontDisplayTemplate,
} from '@/lib/store/display-templates';
import { STORE_VERTICALS } from '@/lib/store/verticals';
import type { CategoryConfig } from '@/types/admin';
import type { StorefrontMerchandisingConfig, StoreVerticalRule } from '@/types/merchandising';
import type { SellerOfferBanner, StoreBundle } from '@/types/phase4';

interface StoreOption {
  id: string;
  name: { en?: string; kn?: string };
  ownerName?: string;
  cityId: string;
  storeCategory: string;
  logoUrl?: string;
  isOpen?: boolean;
  itemCount: number;
}

interface SelectedStoreDetail {
  id: string;
  name: { en?: string; kn?: string };
  cityId: string;
  storeCategory: string;
  logoUrl: string;
  bannerUrl: string;
  primaryOfferPill: string;
  accentHex: string;
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  minOrderValue: number;
  pickupPrepMinutes: number;
  searchBoostWeight: number;
  openingHours: string;
  adminTemplateOverride?: StorefrontDisplayTemplate | '';
}

interface StoreMenuItem {
  id: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  mrp: number;
  sellingPrice: number;
  stockQty: number | null;
  isAvailable: boolean;
  status: string;
  categoryId: string;
}

type MerchSubTab = 'verticals' | 'stores' | 'carousel' | 'sections';

const ICON_OPTIONS: Array<{ key: StoreVerticalRule['iconKey']; label: string }> = [
  { key: 'all', label: 'Grid (All)' },
  { key: 'utensils', label: 'Utensils (Hotels/Tiffins)' },
  { key: 'shopping_basket', label: 'Basket (Kirana)' },
  { key: 'milk', label: 'Milk (Dairy/Bakery)' },
  { key: 'sprout', label: 'Sprout (Farm Fresh)' },
  { key: 'heart_pulse', label: 'Health (Pharmacy)' },
  { key: 'wrench', label: 'Wrench (Hardware)' },
  { key: 'book_open', label: 'Book (Stationery)' },
  { key: 'home', label: 'Home (General)' },
];

function normalizeSelectedStore(raw: unknown): SelectedStoreDetail | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!id) return null;

  const rawName = r.name && typeof r.name === 'object' ? (r.name as { en?: unknown; kn?: unknown }) : {};
  const rawAccent = typeof r.accentHex === 'string' ? r.accentHex.trim() : '';
  const presetMatch = STORE_THEME_PRESETS.find(
    (p) =>
      p.accentHex.toLowerCase() === rawAccent.toLowerCase() ||
      p.id.toLowerCase() === rawAccent.toLowerCase() ||
      p.label.toLowerCase() === rawAccent.toLowerCase()
  );
  const accentHex = isValidHexColor(rawAccent)
    ? rawAccent
    : presetMatch?.accentHex || '#1E3A8A';

  return {
    id,
    name: {
      en: typeof rawName.en === 'string' && rawName.en ? rawName.en : id,
      kn: typeof rawName.kn === 'string' && rawName.kn ? rawName.kn : id,
    },
    cityId: typeof r.cityId === 'string' && r.cityId ? r.cityId : 'shiggaon',
    storeCategory: typeof r.storeCategory === 'string' ? r.storeCategory : '',
    logoUrl: typeof r.logoUrl === 'string' ? r.logoUrl : '',
    bannerUrl: typeof r.bannerUrl === 'string' ? r.bannerUrl : '',
    primaryOfferPill: typeof r.primaryOfferPill === 'string' ? r.primaryOfferPill : '',
    accentHex,
    hasOwnDelivery: Boolean(r.hasOwnDelivery),
    deliveryFee: Number.isFinite(Number(r.deliveryFee)) ? Number(r.deliveryFee) : 0,
    freeDeliveryMinCart: Number.isFinite(Number(r.freeDeliveryMinCart))
      ? Number(r.freeDeliveryMinCart)
      : 0,
    minOrderValue: Number.isFinite(Number(r.minOrderValue)) ? Number(r.minOrderValue) : 0,
    pickupPrepMinutes:
      Number.isFinite(Number(r.pickupPrepMinutes)) && Number(r.pickupPrepMinutes) > 0
        ? Number(r.pickupPrepMinutes)
        : 15,
    searchBoostWeight:
      Number.isFinite(Number(r.searchBoostWeight)) && Number(r.searchBoostWeight) > 0
        ? Number(r.searchBoostWeight)
        : 1,
    openingHours: typeof r.openingHours === 'string' ? r.openingHours : '',
    adminTemplateOverride: tryNormalizeDisplayTemplate(r.adminTemplateOverride) || '',
  };
}

export function StorefrontMerchandisingManager({
  onDataChanged,
  aboveDock = false,
}: {
  onDataChanged?: () => void;
  aboveDock?: boolean;
}) {
  const [subTab, setSubTab] = useState<MerchSubTab>('verticals');
  const [config, setConfig] = useState<StorefrontMerchandisingConfig>(DEFAULT_MERCHANDISING_CONFIG);
  const [savedConfigSnapshot, setSavedConfigSnapshot] = useState<string>(() =>
    JSON.stringify(DEFAULT_MERCHANDISING_CONFIG)
  );
  const [expandedVerticalId, setExpandedVerticalId] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [banners, setBanners] = useState<SellerOfferBanner[]>([]);
  const [themePresets, setThemePresets] = useState<StoreThemePreset[]>(STORE_THEME_PRESETS);

  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [storeForm, setStoreForm] = useState<SelectedStoreDetail | null>(null);
  const [storeItems, setStoreItems] = useState<StoreMenuItem[]>([]);
  const [itemMetaMap, setItemMetaMap] = useState<Record<string, StoreMenuItem>>({});
  const [itemCursor, setItemCursor] = useState<string | null>(null);
  const [hasMoreItems, setHasMoreItems] = useState(false);
  const [itemsLoadedForStoreId, setItemsLoadedForStoreId] = useState<string | null>(null);
  const [loadingPickerItems, setLoadingPickerItems] = useState(false);
  const [loadingMoreItems, setLoadingMoreItems] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [storeSelectorOpen, setStoreSelectorOpen] = useState(false);
  const [verticalTagSheetOpen, setVerticalTagSheetOpen] = useState(false);
  const [themeAccentSheetOpen, setThemeAccentSheetOpen] = useState(false);
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false);
  const [verticalIconEditIdx, setVerticalIconEditIdx] = useState<number | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerFilter, setPickerFilter] = useState<'all' | 'pinned' | 'bestsellers'>('all');
  const [storeBundles, setStoreBundles] = useState<StoreBundle[]>([]);
  const [loadingStoreDetail, setLoadingStoreDetail] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMerchandising = useCallback(async (storeIdToLoad?: string) => {
    const qs = storeIdToLoad ? `?storeId=${encodeURIComponent(storeIdToLoad)}` : '';
    const [merchResponse, catList] = await Promise.all([
      apiFetch(`/api/v1/admin/merchandising${qs}`),
      listAdminData<CategoryConfig>('categories').catch((catErr) => {
        console.error('[StorefrontMerchandising] categories fallback', {
          error: catErr instanceof Error ? catErr.message : String(catErr),
        });
        return [] as CategoryConfig[];
      }),
    ]);

    const merchRes = (await merchResponse.json().catch(() => ({}))) as Record<string, unknown>;
    if (!merchResponse.ok) {
      const msg = typeof merchRes?.error === 'string' ? merchRes.error : 'Failed to load merchandising rules.';
      console.error('[StorefrontMerchandising] GET failed', {
        route: '/api/v1/admin/merchandising',
        storeId: storeIdToLoad || null,
        status: merchResponse.status,
        error: msg,
      });
      throw new Error(msg);
    }

    const mergedCfg = mergeMerchandisingConfig((merchRes?.config as Partial<StorefrontMerchandisingConfig>) || null);
    setConfig(mergedCfg);
    setSavedConfigSnapshot(JSON.stringify(mergedCfg));
    if (Array.isArray(merchRes?.stores)) setStores(merchRes.stores as StoreOption[]);
    if (Array.isArray(merchRes?.banners)) setBanners(merchRes.banners as SellerOfferBanner[]);
    if (Array.isArray(merchRes?.themePresets) && merchRes.themePresets.length > 0) {
      setThemePresets(merchRes.themePresets as StoreThemePreset[]);
    }
    setCategories(Array.isArray(catList) ? catList.filter((c) => c && c.isActive) : []);

    if (storeIdToLoad) {
      setStoreForm(normalizeSelectedStore(merchRes?.selectedStore));
      if (merchRes?.pinnedItemMeta && typeof merchRes.pinnedItemMeta === 'object') {
        setItemMetaMap((prev) => ({
          ...prev,
          ...(merchRes.pinnedItemMeta as Record<string, StoreMenuItem>),
        }));
      }
      setStoreBundles(Array.isArray(merchRes?.storeBundles) ? (merchRes.storeBundles as StoreBundle[]) : []);
    } else if (Array.isArray(merchRes?.stores) && merchRes.stores.length > 0) {
      const firstStore = merchRes.stores[0] as StoreOption;
      setSelectedStoreId((prev) => prev || firstStore.id);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      loadMerchandising()
        .catch((err: unknown) => {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load merchandising rules.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });
    return () => {
      active = false;
    };
  }, [loadMerchandising]);

  useEffect(() => {
    if (!selectedStoreId || subTab !== 'stores') return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoadingStoreDetail(true);
      setPickerOpen(false);
      setPickerSearch('');
      setPickerFilter('all');
      setStoreItems([]);
      setItemCursor(null);
      setHasMoreItems(false);
      setItemsLoadedForStoreId(null);
    });
    apiFetch(`/api/v1/admin/merchandising?storeId=${encodeURIComponent(selectedStoreId)}`)
      .then(async (r) => {
        const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
        if (!r.ok) {
          const msg = typeof data?.error === 'string' ? data.error : 'Failed to load store details.';
          console.error('[StorefrontMerchandising] store detail fetch failed', {
            route: '/api/v1/admin/merchandising',
            storeId: selectedStoreId,
            status: r.status,
            error: msg,
          });
          throw new Error(msg);
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setError(null);
        setStoreForm(normalizeSelectedStore(data.selectedStore));
        if (data?.pinnedItemMeta && typeof data.pinnedItemMeta === 'object') {
          setItemMetaMap((prev) => ({
            ...prev,
            ...(data.pinnedItemMeta as Record<string, StoreMenuItem>),
          }));
        }
        setStoreBundles(Array.isArray(data.storeBundles) ? (data.storeBundles as StoreBundle[]) : []);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load store details.');
      })
      .finally(() => {
        if (active) setLoadingStoreDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedStoreId, subTab]);

  const openPopularBestsellersPicker = async () => {
    if (!selectedStoreId) return;
    setPickerOpen(true);
    if (itemsLoadedForStoreId === selectedStoreId) return;

    setLoadingPickerItems(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v1/admin/merchandising?storeId=${encodeURIComponent(selectedStoreId)}&includeItems=1&itemLimit=15`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load store items.');
      const fetched: StoreMenuItem[] = Array.isArray(data.storeItems) ? data.storeItems : [];
      setStoreItems(fetched);
      setItemCursor(data.nextItemCursor || null);
      setHasMoreItems(Boolean(data.hasMoreItems));
      setItemsLoadedForStoreId(selectedStoreId);
      setItemMetaMap((prev) => {
        const next = { ...prev, ...(data?.pinnedItemMeta || {}) };
        for (const it of fetched) next[it.id] = it;
        return next;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load store items.');
    } finally {
      setLoadingPickerItems(false);
    }
  };

  const loadMoreStoreItems = async () => {
    if (!selectedStoreId || !itemCursor || loadingMoreItems) return;
    setLoadingMoreItems(true);
    try {
      const res = await apiFetch(
        `/api/v1/admin/merchandising?storeId=${encodeURIComponent(selectedStoreId)}&includeItems=1&itemLimit=15&itemCursor=${encodeURIComponent(itemCursor)}`
      );
      const data = await res.json();
      const fetched: StoreMenuItem[] = Array.isArray(data.storeItems) ? data.storeItems : [];
      setStoreItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...fetched.filter((x) => !seen.has(x.id))];
      });
      setItemMetaMap((prev) => {
        const next = { ...prev };
        for (const it of fetched) next[it.id] = it;
        return next;
      });
      setItemCursor(data.nextItemCursor || null);
      setHasMoreItems(Boolean(data.hasMoreItems));
    } finally {
      setLoadingMoreItems(false);
    }
  };

  const verticals = config.verticals && config.verticals.length > 0 ? config.verticals : DEFAULT_STORE_VERTICAL_RULES;

  const moveVertical = (index: number, delta: -1 | 1) => {
    if (index === 0) return; // keep 'all' pinned first
    const target = index + delta;
    if (target < 1 || target >= verticals.length) return;
    const next = [...verticals];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    setConfig({ ...config, verticals: next });
  };

  const updateVertical = (index: number, patch: Partial<StoreVerticalRule>) => {
    const next = [...verticals];
    next[index] = { ...next[index], ...patch };
    setConfig({ ...config, verticals: next });
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= config.sections.length) return;
    const next = [...config.sections];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    setConfig({ ...config, sections: next });
  };

  const toggleSection = (index: number) => {
    const next = [...config.sections];
    next[index] = { ...next[index], enabled: !next[index].enabled };
    setConfig({ ...config, sections: next });
  };

  const updateSectionField = (
    index: number,
    field: 'titleEn' | 'titleKn' | 'maxItems',
    value: string | number
  ) => {
    const next = [...config.sections];
    next[index] = { ...next[index], [field]: value };
    setConfig({ ...config, sections: next });
  };

  const toggleFeaturedCategory = (catId: string) => {
    const current = new Set(config.featuredCategoryIds);
    if (current.has(catId)) current.delete(catId);
    else current.add(catId);
    setConfig({ ...config, featuredCategoryIds: [...current] });
  };

  const toggleStorePin = (itemId: string) => {
    if (!selectedStoreId) return;
    const map = { ...(config.storePopularPins || {}) };
    const curr = new Set(map[selectedStoreId] || []);
    if (curr.has(itemId)) {
      curr.delete(itemId);
    } else if (curr.size >= 3) {
      setError('Up to 3 popular chips can be pinned per store card.');
      return;
    } else {
      curr.add(itemId);
    }
    setError(null);
    map[selectedStoreId] = [...curr];
    setConfig({ ...config, storePopularPins: map });
  };

  const toggleStoreBestseller = (itemId: string) => {
    if (!selectedStoreId) return;
    const map = { ...(config.storeBestsellers || {}) };
    const curr = new Set(map[selectedStoreId] || []);
    if (curr.has(itemId)) curr.delete(itemId);
    else curr.add(itemId);
    map[selectedStoreId] = [...curr];
    setConfig({ ...config, storeBestsellers: map });
  };

  const handleSaveGlobalConfig = async () => {
    setSaving(true);
    setToast(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/merchandising', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = (await res.json()) as { config?: StorefrontMerchandisingConfig; error?: string };
      if (!res.ok || !data.config) {
        throw new Error(data.error || 'Could not save merchandising rules.');
      }
      setConfig(data.config);
      setSavedConfigSnapshot(JSON.stringify(data.config));
      broadcastPublicConfigChange('storefront_merchandising_updated');
      setToast('Global verticals, carousel & section rules synced to Customer Portal.');
      onDataChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStoreMerchandise = async () => {
    if (!storeForm) return;
    setSaving(true);
    setToast(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/merchandising', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_STORE_MERCHANDISE',
          storeId: storeForm.id,
          storeCategory: storeForm.storeCategory,
          logoUrl: storeForm.logoUrl,
          bannerUrl: storeForm.bannerUrl,
          primaryOfferPill: storeForm.primaryOfferPill,
          accentHex: storeForm.accentHex,
          hasOwnDelivery: storeForm.hasOwnDelivery,
          deliveryFee: storeForm.deliveryFee,
          freeDeliveryMinCart: storeForm.freeDeliveryMinCart,
          minOrderValue: storeForm.minOrderValue,
          pickupPrepMinutes: storeForm.pickupPrepMinutes,
          searchBoostWeight: storeForm.searchBoostWeight,
          openingHours: storeForm.openingHours,
          adminTemplateOverride: storeForm.adminTemplateOverride || '',
          pinnedPopularItemIds: config.storePopularPins?.[storeForm.id] || [],
          bestsellerItemIds: config.storeBestsellers?.[storeForm.id] || [],
          bundleUpdates: storeBundles.map((b) => ({ id: b.id, isAvailable: b.isAvailable !== false })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save store merchandise.');
      broadcastPublicConfigChange('storefront_merchandising_updated');
      setToast(`Synced Store Card & Menu merchandise for ${storeForm.name?.en || storeForm.id}.`);
      onDataChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save store merchandise.');
    } finally {
      setSaving(false);
    }
  };

  const updateBannerMerch = async (banner: SellerOfferBanner, patch: Record<string, unknown>) => {
    setBusyId(banner.id);
    setError(null);
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/admin/merchandising', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_BANNER_MERCHANDISING',
          bannerId: banner.id,
          ...patch,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update banner.');
      setBanners((prev) =>
        prev.map((b) => (b.id === banner.id ? ({ ...b, ...patch } as SellerOfferBanner) : b))
      );
      broadcastPublicConfigChange('storefront_merchandising_updated');
      setToast(`Updated carousel banner "${banner.title}".`);
      onDataChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update banner.');
    } finally {
      setBusyId(null);
    }
  };

  const pinnedForStore = useMemo(
    () =>
      selectedStoreId && Array.isArray(config.storePopularPins?.[selectedStoreId])
        ? config.storePopularPins[selectedStoreId]
        : [],
    [config.storePopularPins, selectedStoreId]
  );
  const bestsellersForStore = useMemo(
    () =>
      selectedStoreId && Array.isArray(config.storeBestsellers?.[selectedStoreId])
        ? config.storeBestsellers[selectedStoreId]
        : [],
    [config.storeBestsellers, selectedStoreId]
  );

  const filteredPickerItems = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return storeItems.filter((it) => {
      if (pickerFilter === 'pinned' && !pinnedForStore.includes(it.id)) return false;
      if (pickerFilter === 'bestsellers' && !bestsellersForStore.includes(it.id)) return false;
      if (!q) return true;
      return (
        String(it.nameEn || '').toLowerCase().includes(q) ||
        String(it.nameKn || '').toLowerCase().includes(q) ||
        String(it.categoryId || '').toLowerCase().includes(q) ||
        String(it.unit || '').toLowerCase().includes(q)
      );
    });
  }, [storeItems, pickerSearch, pickerFilter, pinnedForStore, bestsellersForStore]);

  const selectedStoreMeta = useMemo(
    () => stores.find((s) => s.id === selectedStoreId) || null,
    [stores, selectedStoreId]
  );

  const handleRetryLoad = () => {
    setError(null);
    setLoading(true);
    void loadMerchandising(subTab === 'stores' ? selectedStoreId || undefined : undefined)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load merchandising rules.');
      })
      .finally(() => setLoading(false));
  };

  const handleResetToDefaults = () => {
    setConfig(mergeMerchandisingConfig(DEFAULT_MERCHANDISING_CONFIG));
    setError(null);
    setPickerOpen(false);
    setToast('Restored default merchandising layout in the editor. Save Sync when ready.');
  };

  if (loading) {
    return <FormSkeleton />;
  }

  return (
    <div className="space-y-4 pb-[calc(9.5rem+env(safe-area-inset-bottom))] lg:pb-24">
      {/* Compact Header + Section Selector */}
      <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/40 text-[#F59E0B]">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50 sm:text-base">
                Storefront Merchandise &amp; Sync
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Verticals, store cards, carousels &amp; menu pins
              </p>
            </div>
          </div>
        </div>

        {/* Compact Segmented Control */}
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-1">
          {(
            [
              { id: 'verticals', label: 'Verticals' },
              { id: 'stores', label: 'Store Card' },
              { id: 'carousel', label: 'Carousel' },
              { id: 'sections', label: 'Sections' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[38px] rounded-lg px-2 text-xs font-extrabold transition ${
                subTab === t.id
                  ? 'bg-[#1E3A8A] text-[#F59E0B] shadow-2xs'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-900 dark:text-rose-200"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">{error}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRetryLoad}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-rose-800 dark:text-rose-300 ring-1 ring-rose-200 hover:bg-rose-100/60"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetToDefaults}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset to Default Config</span>
                </button>
                {subTab !== 'stores' && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSubTab('stores');
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-white dark:bg-slate-900 px-3 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 ring-1 ring-blue-200 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                  >
                    <Store className="h-3 w-3" aria-hidden="true" />
                    <span>Open Store Card</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: Store Verticals ("Explore Local Stores") — Compact Collapsible Accordions */}
      {subTab === 'verticals' && (
        <div className="space-y-2">
          {verticals.map((v, idx) => {
            const isExpanded = expandedVerticalId === v.id;
            return (
              <div
                key={v.id}
                className={`overflow-hidden rounded-2xl border bg-white transition dark:bg-slate-900 ${
                  v.enabled
                    ? 'border-slate-200 dark:border-slate-800'
                    : 'border-slate-200/70 opacity-70 dark:border-slate-800'
                }`}
              >
                <div className="flex min-h-[56px] items-center justify-between gap-2 px-3 py-2">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedVerticalId(isExpanded ? null : v.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-[#1E3A8A] tabular-nums dark:bg-slate-800 dark:text-blue-300">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {v.labelEn}
                      </p>
                      <p className="truncate text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        {v.labelKn} · {v.iconKey}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={v.id === 'all'}
                      onClick={() => updateVertical(idx, { enabled: !v.enabled })}
                      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium disabled:opacity-50 ${
                        v.enabled
                          ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/70'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {v.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">{v.enabled ? 'Active' : 'Hidden'}</span>
                    </button>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? `Collapse ${v.labelEn}` : `Expand ${v.labelEn}`}
                      onClick={() => setExpandedVerticalId(isExpanded ? null : v.id)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="space-y-3 border-t border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          English Name
                        </label>
                        <input
                          value={v.labelEn}
                          onChange={(e) => updateVertical(idx, { labelEn: e.target.value })}
                          placeholder="English label"
                          className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Kannada Name
                        </label>
                        <input
                          value={v.labelKn}
                          onChange={(e) => updateVertical(idx, { labelKn: e.target.value })}
                          placeholder="Kannada label"
                          className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Subtitle
                        </label>
                        <input
                          value={v.subtitleEn}
                          onChange={(e) => updateVertical(idx, { subtitleEn: e.target.value })}
                          placeholder="Short subtitle"
                          className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Icon
                        </label>
                        <BrandedPickerTrigger
                          label={ICON_OPTIONS.find((opt) => opt.key === v.iconKey)?.label || v.iconKey}
                          ariaLabel={`Select icon for ${v.labelEn}`}
                          onClick={() => setVerticalIconEditIdx(idx)}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-700/70">
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-medium text-[#1E3A8A] dark:bg-blue-950/50 dark:text-blue-300">
                        ID: {v.id}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={idx <= 1}
                          onClick={() => moveVertical(idx, -1)}
                          className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          <ArrowUp className="h-3.5 w-3.5" /> Move Up
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0 || idx === verticals.length - 1}
                          onClick={() => moveVertical(idx, 1)}
                          className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          <ArrowDown className="h-3.5 w-3.5" /> Move Down
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Store Card & Menu Merchandise */}
      {subTab === 'stores' && (
        <div className="space-y-4 pb-24">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
            {stores.length === 0 ? (
              <p className="py-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                No approved stores found yet. Approve a store first to customize its Store Card and Menu pins.
              </p>
            ) : (
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Selected Store to Merchandise
                </span>
                <BrandedPickerTrigger
                  label={selectedStoreMeta?.name?.en || selectedStoreId || 'Select store'}
                  metadata={`${selectedStoreMeta?.itemCount ?? 0} items${
                    selectedStoreMeta?.storeCategory
                      ? ` · ${
                          STORE_VERTICALS.find((v) => v.id === selectedStoreMeta.storeCategory)?.labelEn ||
                          selectedStoreMeta.storeCategory
                        }`
                      : ''
                  }${selectedStoreMeta?.ownerName ? ` · ${selectedStoreMeta.ownerName}` : ''}`}
                  leading={<Store className="h-4 w-4" />}
                  ariaLabel="Select Approved Store to Merchandise"
                  onClick={() => setStoreSelectorOpen(true)}
                />
              </div>
            )}
          </div>

          {loadingStoreDetail ? (
            <FormSkeleton />
          ) : storeForm ? (
            <div className="space-y-4">
              {/* Store Card Merchandising Fields */}
              <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  <ImageIcon className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
                  Store Card Appearance &amp; Delivery Metadata
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      Store Vertical Tag
                    </label>
                    <BrandedPickerTrigger
                      label={
                        STORE_VERTICALS.find((v) => v.id === storeForm.storeCategory)?.labelEn ||
                        'Auto-detect from store name/items'
                      }
                      ariaLabel="Select Store Vertical Tag"
                      onClick={() => setVerticalTagSheetOpen(true)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      Primary Offer Pill (e.g., ₹50 OFF above ₹100)
                    </label>
                    <input
                      value={storeForm.primaryOfferPill}
                      onChange={(e) => setStoreForm({ ...storeForm, primaryOfferPill: e.target.value })}
                      placeholder="Up to 20% OFF · Free Delivery"
                      maxLength={60}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      Cover Banner Image URL
                    </label>
                    <input
                      value={storeForm.bannerUrl}
                      onChange={(e) => setStoreForm({ ...storeForm, bannerUrl: e.target.value })}
                      placeholder="https://... or /api/v1/media/..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      Logo Badge URL
                    </label>
                    <input
                      value={storeForm.logoUrl}
                      onChange={(e) => setStoreForm({ ...storeForm, logoUrl: e.target.value })}
                      placeholder="https://... or /api/v1/media/..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* WCAG AA Theme Accent Picker */}
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <Palette className="h-3.5 w-3.5" />
                    WCAG AA Store Theme Accent
                  </label>
                  <BrandedPickerTrigger
                    swatchHex={storeForm.accentHex || '#1E3A8A'}
                    label={
                      themePresets.find(
                        (p) => p.accentHex.toLowerCase() === (storeForm.accentHex || '').toLowerCase()
                      )?.label || 'Custom Theme Accent'
                    }
                    metadata={storeForm.accentHex || '#1E3A8A'}
                    ariaLabel="Store Theme Accent"
                    onClick={() => setThemeAccentSheetOpen(true)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                    Admin Storefront Template Override
                  </label>
                  <BrandedPickerTrigger
                    label={
                      storeForm.adminTemplateOverride
                        ? `Override: ${
                            DISPLAY_TEMPLATES_META.find((t) => t.id === storeForm.adminTemplateOverride)
                              ?.labelEn || storeForm.adminTemplateOverride
                          }`
                        : 'Use Seller / Vertical Default'
                    }
                    metadata={
                      storeForm.adminTemplateOverride
                        ? DISPLAY_TEMPLATES_META.find((t) => t.id === storeForm.adminTemplateOverride)
                            ?.descriptionEn
                        : 'Follows store owner design or vertical smart default'
                    }
                    ariaLabel="Admin Storefront Template Override"
                    onClick={() => setTemplateSheetOpen(true)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">Pickup ETA (min)</label>
                    <input
                      type="number"
                      min={5}
                      max={120}
                      value={storeForm.pickupPrepMinutes}
                      onChange={(e) =>
                        setStoreForm({ ...storeForm, pickupPrepMinutes: Number(e.target.value) || 15 })
                      }
                      className="min-h-[40px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">Min Order (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={storeForm.minOrderValue}
                      onChange={(e) =>
                        setStoreForm({ ...storeForm, minOrderValue: Number(e.target.value) || 0 })
                      }
                      className="min-h-[40px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">Free Deliv Min (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={storeForm.freeDeliveryMinCart}
                      onChange={(e) =>
                        setStoreForm({ ...storeForm, freeDeliveryMinCart: Number(e.target.value) || 0 })
                      }
                      className="min-h-[40px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">Search Boost</label>
                    <input
                      type="number"
                      min={0.5}
                      max={5}
                      step={0.1}
                      value={storeForm.searchBoostWeight}
                      onChange={(e) =>
                        setStoreForm({ ...storeForm, searchBoostWeight: Number(e.target.value) || 1 })
                      }
                      className="min-h-[40px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="inline-flex min-h-[40px] w-full cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-3 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={storeForm.hasOwnDelivery}
                        onChange={(e) => setStoreForm({ ...storeForm, hasOwnDelivery: e.target.checked })}
                        className="h-4 w-4 accent-[#1E3A8A]"
                      />
                      Store offers its own local delivery
                    </label>
                  </div>
                </div>
              </div>

              {/* Combos & Bundles */}
              <div className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  <Package className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
                  Store Combos & Bundles ({storeBundles.length})
                </h3>
                {storeBundles.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No bundles created for this store yet.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {storeBundles.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">{b.name?.en || b.id}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            ₹{b.bundlePrice} · {b.constituents?.length || 0} items · {b.status}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStoreBundles((prev) =>
                              prev.map((x) =>
                                x.id === b.id ? { ...x, isAvailable: x.isAvailable === false } : x
                              )
                            )
                          }
                          className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                            b.isAvailable !== false
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {b.isAvailable !== false ? 'Active' : 'Hidden'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Product Row Merchandising: Compact Summary Card + On-Demand Picker */}
              <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                      Popular Store Card Chips ({pinnedForStore.length}/3) &amp; Menu Bestsellers ({bestsellersForStore.length})
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      Pin up to 3 items on the store card and highlight Bestsellers on the digital menu.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openPopularBestsellersPicker()}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-[#F59E0B] shadow-2xs transition hover:bg-[#14295F]"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Manage Popular &amp; Bestsellers</span>
                  </button>
                </div>

                {(pinnedForStore.length > 0 || bestsellersForStore.length > 0) ? (
                  <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                    {pinnedForStore.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Pinned Popular Chips ({pinnedForStore.length}/3)
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {pinnedForStore.map((id) => {
                            const meta = itemMetaMap[id];
                            return (
                              <span
                                key={`pin-${id}`}
                                className="inline-flex items-center gap-1.5 rounded-full bg-[#1E3A8A]/10 dark:bg-blue-500/15 py-1 pr-1.5 pl-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300"
                              >
                                <span className="max-w-[180px] truncate">
                                  {meta ? `${meta.nameEn}${meta.unit ? ` (${meta.unit})` : ''}` : `Item #${id.slice(0, 8)}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleStorePin(id)}
                                  aria-label={`Remove ${meta?.nameEn || id} from pinned popular chips`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-rose-600"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {bestsellersForStore.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Menu Bestsellers ({bestsellersForStore.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {bestsellersForStore.map((id) => {
                            const meta = itemMetaMap[id];
                            return (
                              <span
                                key={`bs-${id}`}
                                className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-900/45 py-1 pr-1.5 pl-2.5 text-xs font-bold text-amber-950 dark:text-amber-200"
                              >
                                <span className="max-w-[180px] truncate">
                                  {meta ? `${meta.nameEn}${meta.unit ? ` (${meta.unit})` : ''}` : `Item #${id.slice(0, 8)}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleStoreBestseller(id)}
                                  aria-label={`Remove ${meta?.nameEn || id} from menu bestsellers`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/80 dark:bg-slate-900/80 text-amber-900 dark:text-amber-200 hover:bg-white dark:hover:bg-slate-800 hover:text-rose-600"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                    No items pinned yet. Tap <strong>Manage Popular &amp; Bestsellers</strong> to search and select products on demand.
                  </p>
                )}
              </div>

              {/* Lazy-Loaded Popular & Bestsellers Picker Modal / Bottom Sheet */}
              {pickerOpen && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="merch-picker-title"
                  className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/55 sm:items-center sm:justify-center sm:p-4 sm:backdrop-blur-xs"
                >
                  <div className="flex max-h-[88svh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl sm:max-w-xl sm:rounded-3xl">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
                      <div className="min-w-0">
                        <h3 id="merch-picker-title" className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                          Manage Popular &amp; Bestsellers
                        </h3>
                        <p className="truncate text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {storeForm?.name?.en || selectedStoreId} · Pinned {pinnedForStore.length}/3 · Bestsellers {bestsellersForStore.length}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPickerOpen(false)}
                        aria-label="Close product picker"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          value={pickerSearch}
                          onChange={(e) => setPickerSearch(e.target.value)}
                          placeholder="Filter loaded products by name, category, or unit..."
                          className="min-h-[42px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 py-1.5 pr-9 pl-9 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                        />
                        {pickerSearch && (
                          <button
                            type="button"
                            onClick={() => setPickerSearch('')}
                            aria-label="Clear search"
                            className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'all', label: `All (${storeItems.length})` },
                            { id: 'pinned', label: `Pinned (${pinnedForStore.length}/3)` },
                            { id: 'bestsellers', label: `Bestsellers (${bestsellersForStore.length})` },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setPickerFilter(f.id)}
                            className={`min-h-8 rounded-full px-3 text-xs font-extrabold transition ${
                              pickerFilter === f.id
                                ? 'bg-[#1E3A8A] text-[#F59E0B]'
                                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 space-y-2 overflow-y-auto p-4">
                      {loadingPickerItems ? (
                        <FormSkeleton />
                      ) : filteredPickerItems.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          {storeItems.length === 0
                            ? 'No active items found for this store yet.'
                            : 'No loaded items match your filter. Try clearing the search or loading more items.'}
                        </div>
                      ) : (
                        filteredPickerItems.map((it) => {
                          const isPinned = pinnedForStore.includes(it.id);
                          const isBestseller = bestsellersForStore.includes(it.id);
                          const discountPct =
                            it.mrp > it.sellingPrice && it.mrp > 0
                              ? Math.round(((it.mrp - it.sellingPrice) / it.mrp) * 100)
                              : 0;
                          return (
                            <div
                              key={it.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {it.nameEn} <span className="font-normal text-slate-500 dark:text-slate-400">({it.unit})</span>
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                  ₹{it.sellingPrice}
                                  {discountPct > 0 ? ` (${discountPct}% OFF)` : ''} ·{' '}
                                  {it.stockQty !== null ? `Stock: ${it.stockQty}` : it.isAvailable ? 'In stock' : 'Out'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleStorePin(it.id)}
                                  className={`min-h-[40px] rounded-xl px-3 text-xs font-extrabold ${
                                    isPinned
                                      ? 'bg-[#1E3A8A] text-[#F59E0B]'
                                      : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {isPinned ? 'Pinned Chip' : 'Pin Popular'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleStoreBestseller(it.id)}
                                  className={`min-h-[40px] rounded-xl px-3 text-xs font-extrabold ${
                                    isBestseller
                                      ? 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200 ring-1 ring-amber-300'
                                      : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {isBestseller ? 'Bestseller' : 'Mark Bestseller'}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}

                      {hasMoreItems && !loadingPickerItems && (
                        <button
                          type="button"
                          disabled={loadingMoreItems}
                          onClick={() => void loadMoreStoreItems()}
                          className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          {loadingMoreItems ? 'Loading next 15 items...' : 'Load More Store Items'}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Remember to click <strong>Sync Store Card &amp; Menu</strong> after finishing.
                      </span>
                      <button
                        type="button"
                        onClick={() => setPickerOpen(false)}
                        className="min-h-[44px] shrink-0 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-white hover:bg-[#14295F]"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 3: Homepage Featured Offers / Banners Carousel */}
      {subTab === 'carousel' && (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-extrabold text-slate-800 dark:text-slate-200">
                Max Carousel Spotlight Slots
              </label>
              <input
                type="number"
                min={2}
                max={16}
                value={config.carouselMaxBanners ?? 8}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    carouselMaxBanners: Math.max(2, Math.min(16, Number(e.target.value) || 8)),
                  })
                }
                className="w-28 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-bold"
              />
            </div>
            <div className="flex items-end">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={config.dedupeCarouselByStore !== false}
                  onChange={(e) => setConfig({ ...config, dedupeCarouselByStore: e.target.checked })}
                />
                Prevent duplicate banners from same store on homepage
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            {banners.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No seller spotlight banners found. Approve new banners in the Approvals tab.
              </div>
            ) : (
              banners.map((b) => {
                const inStrip = Array.isArray(b.placements) && b.placements.includes('homepage_highlight');
                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-14 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                        <HyloShimmerImage
                          src={b.imageUrl}
                          alt={b.title}
                          className="h-full w-full"
                          imgClassName="object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">{b.title}</span>
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                            {b.status}
                          </span>
                          {b.badgeText && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-900/45 px-2 py-0.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                              <BadgePercent className="h-3 w-3" />
                              {b.badgeText}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                          {b.storeNameEn || b.storeId} · Link: {b.destination?.kind || 'store'} (
                          {b.destination?.targetId || 'store'})
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                        Priority
                        <input
                          type="number"
                          min={-10}
                          max={100}
                          defaultValue={b.priority ?? 0}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val !== (b.priority ?? 0)) {
                              void updateBannerMerch(b, { priority: val });
                            }
                          }}
                          className="w-14 rounded-lg border border-slate-200 dark:border-slate-800 px-2 py-1 text-xs font-bold"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => {
                          const nextPlacements = inStrip
                            ? (b.placements || []).filter((p) => p !== 'homepage_highlight')
                            : [...new Set([...(b.placements || []), 'homepage_highlight'])];
                          void updateBannerMerch(b, { placements: nextPlacements });
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold ${
                          inStrip ? 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300' : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {inStrip ? 'On Homepage' : 'Pin Homepage'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => void updateBannerMerch(b, { isPaused: !b.isPaused })}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold ${
                          b.isPaused ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {b.isPaused ? 'Paused (Resume)' : 'Live (Pause)'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Homepage Sections & Featured Categories */}
      {subTab === 'sections' && (
        <div className="space-y-4">
          <div className="grid gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Min Discount % for &ldquo;Best Value Picks&rdquo;
              </label>
              <input
                type="number"
                min={0}
                max={80}
                value={config.minDiscountForBestValue}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    minDiscountForBestValue: Math.max(0, Math.min(80, Number(e.target.value) || 0)),
                  })
                }
                className="w-32 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-sm font-bold"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Featured Product Categories
              </label>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => {
                  const selected = config.featuredCategoryIds.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleFeaturedCategory(cat.id)}
                      className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                        selected
                          ? 'bg-[#1E3A8A] text-[#F59E0B]'
                          : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat.name?.en}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {config.sections.map((section, idx) => (
              <div
                key={section.id}
                className={`rounded-2xl border bg-white dark:bg-slate-900 p-3.5 shadow-2xs transition ${
                  section.enabled ? 'border-slate-200 dark:border-slate-800' : 'border-slate-200/70 dark:border-slate-800 opacity-65'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="rounded-md bg-blue-50 dark:bg-blue-950/45 px-2 py-0.5 font-mono text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
                      {section.id}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      aria-label="Move up"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === config.sections.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      aria-label="Move down"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSection(idx)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                        section.enabled
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 ring-1 ring-emerald-200'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {section.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {section.enabled ? 'Visible' : 'Hidden'}
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 grid gap-2 sm:grid-cols-5">
                  <input
                    value={section.titleEn}
                    onChange={(e) => updateSectionField(idx, 'titleEn', e.target.value)}
                    placeholder="English title"
                    className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold sm:col-span-2"
                  />
                  <input
                    value={section.titleKn}
                    onChange={(e) => updateSectionField(idx, 'titleKn', e.target.value)}
                    placeholder="Kannada title"
                    className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold sm:col-span-2"
                  />
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={section.maxItems}
                    onChange={(e) =>
                      updateSectionField(idx, 'maxItems', Math.max(2, Math.min(30, Number(e.target.value) || 8)))
                    }
                    aria-label="Max items"
                    className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-bold tabular-nums"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Consistent Unified Sticky Save/Sync Bar Across All 4 Tabs (visible when dirty on global tabs, or always on store tab) */}
      <StickyBottomBar
        visible={!pickerOpen && (subTab === 'stores' ? Boolean(storeForm) : JSON.stringify(config) !== savedConfigSnapshot)}
        aboveDock={aboveDock}
        ariaLabel="Save storefront merchandising changes"
      >
        <div className="flex items-center justify-between gap-3">
          <StickySummary
            primaryText={
              subTab === 'stores'
                ? storeForm?.name?.en || 'Select a store'
                : subTab === 'verticals'
                  ? 'Explore Local Stores Verticals'
                  : subTab === 'carousel'
                    ? 'Homepage Carousel Rules'
                    : 'Homepage Sections & Categories'
            }
            secondaryText={
              subTab === 'stores'
                ? `Pinned ${pinnedForStore.length}/3 · Bestsellers ${bestsellersForStore.length}`
                : 'Applies live to Customer Portal'
            }
          />
          <StickyButton
            variant="primary"
            loading={saving}
            disabled={subTab === 'stores' && !storeForm}
            onClick={() => {
              if (subTab === 'stores') {
                void handleSaveStoreMerchandise();
              } else {
                void handleSaveGlobalConfig();
              }
            }}
            className="shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{subTab === 'stores' ? 'Save & Sync Store' : 'Save & Sync'}</span>
          </StickyButton>
        </div>
      </StickyBottomBar>

      {/* Branded Searchable Store Selector */}
      <BrandedSelectionSheet
        open={storeSelectorOpen}
        onClose={() => setStoreSelectorOpen(false)}
        title="Select Store to Merchandise"
        subtitle="Search by English or Kannada store name, owner, or Store ID"
        searchable
        searchPlaceholder="Search stores, owners, or ID..."
        value={selectedStoreId}
        onChange={(val) => setSelectedStoreId(val)}
        options={stores.map((s) => {
          const verticalLabel =
            STORE_VERTICALS.find((v) => v.id === s.storeCategory)?.labelEn ||
            s.storeCategory ||
            'General Store';
          return {
            value: s.id,
            label: s.name?.en || s.id,
            secondaryLabel: s.name?.kn && s.name.kn !== s.name?.en ? s.name.kn : undefined,
            metadata: `${s.itemCount ?? 0} items · ${verticalLabel} · ${
              s.isOpen === false ? 'Closed' : 'Open'
            }${s.ownerName ? ` · ${s.ownerName}` : ''}`,
            searchText: `${s.id} ${s.ownerName || ''} ${s.cityId}`,
            badge: s.isOpen === false ? 'Closed' : 'Open',
            badgeTone: s.isOpen === false ? 'rose' : 'emerald',
            logoUrl: s.logoUrl || undefined,
            icon: <Store className="h-4 w-4" />,
          };
        })}
      />

      {/* Branded Store Vertical Picker */}
      <BrandedSelectionSheet
        open={verticalTagSheetOpen}
        onClose={() => setVerticalTagSheetOpen(false)}
        title="Select Store Vertical Tag"
        searchable
        searchPlaceholder="Search vertical category..."
        value={storeForm?.storeCategory || ''}
        onChange={(val) => {
          if (storeForm) setStoreForm({ ...storeForm, storeCategory: val });
        }}
        options={[
          {
            value: '',
            label: 'Auto-detect',
            metadata: 'Infer automatically from store name and items',
          },
          ...STORE_VERTICALS.filter((v) => v.id !== 'all').map((v) => ({
            value: v.id,
            label: v.labelEn,
            secondaryLabel: v.labelKn,
            metadata: v.subtitleEn,
          })),
        ]}
      />

      {/* Branded WCAG AA Theme Accent Picker */}
      <BrandedSelectionSheet
        open={themeAccentSheetOpen}
        onClose={() => setThemeAccentSheetOpen(false)}
        title="WCAG AA Store Theme Accent"
        value={storeForm?.accentHex || '#1E3A8A'}
        onChange={(val) => {
          if (storeForm) setStoreForm({ ...storeForm, accentHex: val });
        }}
        options={[
          ...themePresets.map((p) => ({
            value: p.accentHex,
            label: p.label,
            metadata: `${p.accentHex} · WCAG AA verified foreground contrast`,
            swatchHex: p.accentHex,
          })),
          ...(!themePresets.some(
            (p) => p.accentHex.toLowerCase() === (storeForm?.accentHex || '').toLowerCase()
          ) && storeForm?.accentHex
            ? [
                {
                  value: storeForm.accentHex,
                  label: 'Custom Accent',
                  metadata: storeForm.accentHex,
                  swatchHex: storeForm.accentHex,
                },
              ]
            : []),
        ]}
      />

      {/* Branded Storefront Template Override Picker */}
      <BrandedSelectionSheet
        open={templateSheetOpen}
        onClose={() => setTemplateSheetOpen(false)}
        title="Admin Storefront Template Override"
        value={storeForm?.adminTemplateOverride || ''}
        onChange={(val) => {
          if (storeForm) {
            setStoreForm({
              ...storeForm,
              adminTemplateOverride: val as StorefrontDisplayTemplate | '',
            });
          }
        }}
        options={[
          {
            value: '',
            label: 'Use Seller / Vertical Default',
            metadata: 'Follows seller Store Design choice or vertical default',
          },
          ...DISPLAY_TEMPLATES_META.map((tpl) => ({
            value: tpl.id,
            label: `Override: ${tpl.labelEn}`,
            secondaryLabel: tpl.labelKn,
            metadata: tpl.descriptionEn,
          })),
        ]}
      />

      {/* Branded Vertical Icon Picker */}
      <BrandedSelectionSheet
        open={verticalIconEditIdx !== null}
        onClose={() => setVerticalIconEditIdx(null)}
        title="Select Vertical Icon"
        value={verticalIconEditIdx !== null ? verticals[verticalIconEditIdx]?.iconKey || '' : ''}
        onChange={(val) => {
          if (verticalIconEditIdx !== null) {
            updateVertical(verticalIconEditIdx, {
              iconKey: val as StoreVerticalRule['iconKey'],
            });
          }
        }}
        options={ICON_OPTIONS.map((opt) => ({
          value: opt.key,
          label: opt.label,
        }))}
      />
    </div>
  );
}
