'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Edit3,
  FileSpreadsheet,
  Package,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { getSwrCache, setSwrCache } from '@/lib/cache/client-swr-cache';
import { HyloActionLoader, HyloButtonLoader } from '@/components/common/HyloLoaders';
import {
  HyloShimmerImage,
  ProductListSkeleton,
} from '@/components/common/HyloSkeletons';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { SellerImageSubmissionSlots } from '@/components/vendor/SellerImageSubmissionSlots';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { BrandedSelectField, BrandedSelectionSheet } from '@/components/common/BrandedSelectionSheet';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HoldToConfirmButton } from '@/components/ui/glass-controls';
import { BundleBuilderModalOrPanel } from '@/components/vendor/BundleBuilderModalOrPanel';
import { LowCatalogueWarningBanner } from '@/components/vendor/LowCatalogueWarningBanner';
import { OfferPosterModal } from '@/components/vendor/OfferPosterModal';
import { SellerBasketTemplatesModal } from '@/components/vendor/SellerBasketTemplatesModal';
import { StudioPolishModal } from '@/components/vendor/StudioPolishModal';
import { TitleCleanupButton } from '@/components/vendor/TitleCleanupButton';
import { VoiceInventoryBar } from '@/components/vendor/VoiceInventoryBar';
import { BillToCsvImporterPanel } from '@/components/vendor/BillToCsvImporterPanel';
import { ShoppingBasket, Sparkles, Wand2 } from 'lucide-react';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
import {
  StickyBulkActionBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';
import { CategoryConfig } from '@/types/admin';
import { MasterItem, StoreProfile } from '@/types/catalog';
import { StoreItem } from '@/types/inventory';
import type { BarcodeLookupResult, MasterBarcodeMatch } from '@/lib/barcode/types';

const BarcodeScannerModal = dynamic(
  () => import('@/components/seller/BarcodeScannerModal').then((m) => m.BarcodeScannerModal),
  { ssr: false }
);

interface Props {
  store: StoreProfile;
  initialSubTab?: 'shelf' | 'master' | 'create_sku' | 'bundles' | 'restock';
  onInventoryChanged?: () => void;
}

interface SuggestedMaster {
  id: string;
  name: { en: string; kn?: string };
  unit: string;
  brand?: string;
  categoryId: string;
  imageUrl: string;
  suggestedMrp: number;
  suggestedSellingPrice: number;
}

type ShelfStatusFilter = 'all' | 'approved' | 'pending' | 'draft' | 'changes' | 'out_of_stock';
type PageSize = 10 | 20 | 50;

const PRODUCT_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: 'Draft', cls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300' },
  PENDING_APPROVAL: { label: 'Pending Review', cls: 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200' },
  APPROVED: { label: 'Approved', cls: 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300' },
  CHANGES_REQUESTED: { label: 'Changes Needed', cls: 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300' },
  REJECTED: { label: 'Rejected', cls: 'bg-rose-600 text-white' },
};

export function VendorInventoryManager({
  store,
  initialSubTab = 'shelf',
  onInventoryChanged,
}: Props) {
  const locale = useLocale() === 'kn' ? 'kn' : 'en';
  const isKn = locale === 'kn';
  const tBarcode = useTranslations('barcodeScanner');
  const tImageSubmissions = useTranslations('imageSubmissions');
  const tPoster = useTranslations('offerPoster');
  const tBasket = useTranslations('usualBaskets');
  const tStudio = useTranslations('studioPolish');
  const tBillCsv = useTranslations('billCsvImport');
  const [csvSheetMode, setCsvSheetMode] = useState<'ai_bill' | 'direct'>('ai_bill');
  const [posterModalOpen, setPosterModalOpen] = useState(false);
  const [basketModalOpen, setBasketModalOpen] = useState(false);
  const [studioPolishOpen, setStudioPolishOpen] = useState(false);
  const [studioInitialItem, setStudioInitialItem] = useState<StoreItem | null>(null);
  const [subTab, setSubTab] = useState<'shelf' | 'master' | 'create_sku' | 'bundles' | 'restock'>(initialSubTab);
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [storeItems, setStoreItems] = useState<StoreItem[]>([]);
  const [restockItems, setRestockItems] = useState<StoreItem[]>([]);
  const [restockCursor, setRestockCursor] = useState<string | null>(null);
  const [restockHasMore, setRestockHasMore] = useState(false);
  const [restockLoading, setRestockLoading] = useState(false);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [minProductsRequired, setMinProductsRequired] = useState(10);
  const [maxImages, setMaxImages] = useState(5);
  const [maxSizeMb, setMaxSizeMb] = useState(5);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // My Shelf state
  const [shelfSearch, setShelfSearch] = useState('');
  const [shelfCategory, setShelfCategory] = useState('all');
  const [shelfStatus, setShelfStatus] = useState<ShelfStatusFilter>('all');
  const [shelfPage, setShelfPage] = useState(1);
  const [shelfPageSize, setShelfPageSize] = useState<PageSize>(10);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [removingItemTarget, setRemovingItemTarget] = useState<StoreItem | null>(null);
  const [bulkDeleteModalOpen, setBulkDeleteModalOpen] = useState(false);
  const [inlineStock, setInlineStock] = useState<Record<string, string>>({});
  const [inlinePrice, setInlinePrice] = useState<Record<string, string>>({});
  const [selectedShelfIds, setSelectedShelfIds] = useState<string[]>([]);
  const [csvMenuOpen, setCsvMenuOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Master Catalogue paginated selection state (default 10 items per page)
  const [masterSearch, setMasterSearch] = useState('');
  const [debouncedMasterSearch, setDebouncedMasterSearch] = useState('');
  const [masterCategory, setMasterCategory] = useState('all');
  const [masterBrand, setMasterBrand] = useState('all');
  const [masterBrands, setMasterBrands] = useState<string[]>([]);
  const [masterPageSize, setMasterPageSize] = useState<10 | 20 | 50>(10);
  const [masterCatalogTotal, setMasterCatalogTotal] = useState<number | null>(null);
  const [unfilteredAvailableMasterCount, setUnfilteredAvailableMasterCount] = useState<number | null>(null);
  const [masterFilteredTotal, setMasterFilteredTotal] = useState<number | null>(null);
  const [storeItemTotalCount, setStoreItemTotalCount] = useState<number | null>(null);
  const [storeItemActiveCount, setStoreItemActiveCount] = useState<number | null>(null);
  const [masterNextCursor, setMasterNextCursor] = useState<string | null>(null);
  const [masterHasMore, setMasterHasMore] = useState(false);
  const [masterLoading, setMasterLoading] = useState(false);
  const [masterError, setMasterError] = useState<string | null>(null);
  const masterAbortRef = useRef<AbortController | null>(null);
  const masterSearchRef = useRef<HTMLInputElement | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [selectedMastersMap, setSelectedMastersMap] = useState<Map<string, MasterItem>>(() => new Map());
  const selectedMasterIds = useMemo(
    () => Array.from(selectedMastersMap.keys()),
    [selectedMastersMap]
  );
  const [bulkAddingMasters, setBulkAddingMasters] = useState(false);
  const [masterPageIndex, setMasterPageIndex] = useState(1);
  const [masterCursorStack, setMasterCursorStack] = useState<Array<string | null>>([null]);
  const [draftMrp, setDraftMrp] = useState<Record<string, string>>({});
  const [draftPrice, setDraftPrice] = useState<Record<string, string>>({});
  const [draftQty, setDraftQty] = useState<Record<string, string>>({});

  // Create New SKU (Option B) state
  const [skuNameEn, setSkuNameEn] = useState('');
  const [skuNameKn, setSkuNameKn] = useState('');
  const [skuBrand, setSkuBrand] = useState('');
  const [skuCategoryId, setSkuCategoryId] = useState('');
  const [skuSubcategory, setSkuSubcategory] = useState('');
  const [skuDescription, setSkuDescription] = useState('');
  const [skuUnit, setSkuUnit] = useState('');
  const [skuSellerCode, setSkuSellerCode] = useState('');
  const [skuBarcode, setSkuBarcode] = useState('');
  const [skuAttrSize, setSkuAttrSize] = useState('');
  const [skuAttrColor, setSkuAttrColor] = useState('');
  const [skuAttrMaterial, setSkuAttrMaterial] = useState('');
  const [skuAttrWeight, setSkuAttrWeight] = useState('');
  const [skuMrp, setSkuMrp] = useState('');
  const [skuSellingPrice, setSkuSellingPrice] = useState('');
  const [skuStockQty, setSkuStockQty] = useState('25');
  const [skuImages, setSkuImages] = useState<string[]>([]);
  const [skuMoreDetailsOpen, setSkuMoreDetailsOpen] = useState(false);
  const [creatingSku, setCreatingSku] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestedMaster[]>([]);
  const [skuPendingMasterReview, setSkuPendingMasterReview] = useState(false);
  const [skuScanBanner, setSkuScanBanner] = useState<{
    mode: 'open_api' | 'not_found';
    barcode: string;
  } | null>(null);

  // Barcode scanner & Master match review modal state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedMasterMatch, setScannedMasterMatch] = useState<MasterBarcodeMatch | null>(null);
  const [scannedSellingPrice, setScannedSellingPrice] = useState('');
  const [scannedStockQty, setScannedStockQty] = useState('25');
  const [scannedMasterError, setScannedMasterError] = useState<string | null>(null);
  const [savingScannedMaster, setSavingScannedMaster] = useState(false);

  // Edit store item modal
  const [editingItem, setEditingItem] = useState<StoreItem | null>(null);
  const [editNameEn, setEditNameEn] = useState('');
  const [editNameKn, setEditNameKn] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editMrp, setEditMrp] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDescKn, setEditDescKn] = useState('');
  const [editImages, setEditImages] = useState<string[]>([]);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Bulk CSV modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvErrors, setCsvErrors] = useState<Array<{ row: number; message: string }>>([]);
  const { maxHeightPx: modalMaxHeightPx } = useVisualViewportHeight(
    Boolean(editingItem || csvOpen || scannedMasterMatch),
    20
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      setSubTab(initialSubTab);
    }, 0);
    return () => window.clearTimeout(id);
  }, [initialSubTab]);

  const revalidateStoreCatalog = async () => {
    await apiFetch('/api/v1/cache/revalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cityId: store.cityId }),
    }).catch(() => undefined);
  };

  const seedMasterDrafts = useCallback((masters: MasterItem[]) => {
    if (masters.length === 0) return;
    const initialMrp: Record<string, string> = {};
    const initialPrice: Record<string, string> = {};
    const initialQty: Record<string, string> = {};
    for (const m of masters) {
      if (m.suggestedMrp && m.suggestedMrp > 0) initialMrp[m.id] = String(m.suggestedMrp);
      if (m.suggestedSellingPrice && m.suggestedSellingPrice > 0) {
        initialPrice[m.id] = String(m.suggestedSellingPrice);
      } else if (m.suggestedMrp && m.suggestedMrp > 0) {
        initialPrice[m.id] = String(m.suggestedMrp);
      }
      initialQty[m.id] = '25';
    }
    setDraftMrp((prev) => ({ ...initialMrp, ...prev }));
    setDraftPrice((prev) => ({ ...initialPrice, ...prev }));
    setDraftQty((prev) => ({ ...initialQty, ...prev }));
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const response = await apiFetch('/api/v1/vendor/inventory?scope=shelf');
      const result = (await response.json()) as {
        masterTotalCount?: number;
        storeItemTotalCount?: number;
        storeItemActiveCount?: number;
        storeItems?: StoreItem[];
        categories?: CategoryConfig[];
        settings?: {
          minProductsBeforeSubmission?: number;
          maxImagesPerProduct?: number;
          maxImageSizeMb?: number;
        };
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || 'Could not load store inventory.');

      const mine = (result.storeItems || []).sort((a, b) =>
        (a.name?.en || '').localeCompare(b.name?.en || '')
      );
      const stockDraft: Record<string, string> = {};
      const priceDraft: Record<string, string> = {};
      for (const item of mine) {
        stockDraft[item.id] = String(item.stockQty ?? (item.isAvailable ? 25 : 0));
        priceDraft[item.id] = String(item.sellingPrice);
      }

      if (typeof result.masterTotalCount === 'number') {
        setMasterCatalogTotal(result.masterTotalCount);
      }
      if (typeof result.storeItemTotalCount === 'number') {
        setStoreItemTotalCount(result.storeItemTotalCount);
      }
      if (typeof result.storeItemActiveCount === 'number') {
        setStoreItemActiveCount(result.storeItemActiveCount);
      }
      setUnfilteredAvailableMasterCount(null);
      setStoreItems(mine);
      setCategories(result.categories || []);
      if (result.categories?.[0] && !skuCategoryId) {
        setSkuCategoryId(result.categories[0].id);
      }
      if (
        typeof result.settings?.minProductsBeforeSubmission === 'number' &&
        result.settings.minProductsBeforeSubmission > 0
      ) {
        setMinProductsRequired(result.settings.minProductsBeforeSubmission);
      }
      if (result.settings?.maxImagesPerProduct) setMaxImages(result.settings.maxImagesPerProduct);
      if (result.settings?.maxImageSizeMb) setMaxSizeMb(result.settings.maxImageSizeMb);
      setInlineStock(stockDraft);
      setInlinePrice(priceDraft);
      setErrorMsg(null);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not load store inventory.');
    } finally {
      setLoading(false);
    }
  }, [skuCategoryId]);

  const loadRestockPage = useCallback(
    async (cursor: string | null = null, append = false) => {
      setRestockLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({ scope: 'restock', limit: '20' });
        if (cursor) params.set('storeCursor', cursor);
        const response = await apiFetch(`/api/v1/vendor/inventory?${params.toString()}`);
        const result = (await response.json()) as {
          storeItems?: StoreItem[];
          nextStoreCursor?: string | null;
          hasMoreStoreItems?: boolean;
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || 'Could not load items to restock.');
        const page = result.storeItems || [];
        setRestockItems((previous) => {
          if (!append) return page;
          const seen = new Set(previous.map((item) => item.id));
          return [...previous, ...page.filter((item) => !seen.has(item.id))];
        });
        const stockDraft: Record<string, string> = {};
        for (const item of page) stockDraft[item.id] = String(item.stockQty ?? 0);
        setInlineStock((previous) => ({ ...previous, ...stockDraft }));
        setRestockCursor(result.nextStoreCursor || null);
        setRestockHasMore(Boolean(result.hasMoreStoreItems));
      } catch (error) {
        setErrorMsg(error instanceof Error ? error.message : 'Could not load items to restock.');
      } finally {
        setRestockLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (subTab !== 'restock') return;
    const id = window.setTimeout(() => {
      void loadRestockPage();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadRestockPage, subTab, store.id]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAll, store.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedMasterSearch(masterSearch.trim());
    }, 260);
    return () => window.clearTimeout(timer);
  }, [masterSearch]);

  const loadMasterPage = useCallback(
    async (cursor: string | null, append: boolean) => {
      const cacheKey = `vendor_master:${store.id}:${masterCategory}:${masterBrand}:${debouncedMasterSearch}:${masterPageSize}:${cursor || 'first'}`;
      type MasterPagePayload = {
        masterItems?: MasterItem[];
        masterTotalCount?: number;
        nextMasterCursor?: string | null;
        hasMoreMasters?: boolean;
        brands?: string[];
        error?: string;
      };

      const cached = getSwrCache<MasterPagePayload>(cacheKey, 180_000);
      if (cached.data && !cached.isStale) {
        const list = cached.data.masterItems || [];
        seedMasterDrafts(list);
        setMasterItems((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...list.filter((m) => !seen.has(m.id))];
        });
        if (typeof cached.data.masterTotalCount === 'number') {
          setMasterFilteredTotal(cached.data.masterTotalCount);
          if (masterCategory === 'all' && masterBrand === 'all' && !debouncedMasterSearch) {
            setUnfilteredAvailableMasterCount(cached.data.masterTotalCount);
          }
        }
        setMasterNextCursor(cached.data.nextMasterCursor || null);
        setMasterHasMore(Boolean(cached.data.hasMoreMasters));
        if (Array.isArray(cached.data.brands)) setMasterBrands(cached.data.brands);
        setMasterError(null);
        setMasterLoading(false);
        return;
      }

      masterAbortRef.current?.abort();
      const controller = new AbortController();
      masterAbortRef.current = controller;

      if (!append) setMasterLoading(true);
      setMasterError(null);

      try {
        const qs = new URLSearchParams({
          scope: 'master',
          excludeShelf: '1',
          limit: String(masterPageSize),
          categoryId: masterCategory,
          brand: masterBrand,
        });
        if (debouncedMasterSearch) qs.set('q', debouncedMasterSearch);
        if (cursor) qs.set('masterCursor', cursor);

        const response = await apiFetch(`/api/v1/vendor/inventory?${qs.toString()}`, {
          signal: controller.signal,
        });
        const result = (await response.json()) as MasterPagePayload;
        if (!response.ok) throw new Error(result.error || 'Could not load Master Catalogue.');
        if (controller.signal.aborted) return;

        const list = result.masterItems || [];
        setSwrCache(cacheKey, result);
        seedMasterDrafts(list);
        setMasterItems((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...list.filter((m) => !seen.has(m.id))];
        });
        if (typeof result.masterTotalCount === 'number') {
          setMasterFilteredTotal(result.masterTotalCount);
          if (masterCategory === 'all' && masterBrand === 'all' && !debouncedMasterSearch) {
            setUnfilteredAvailableMasterCount(result.masterTotalCount);
          }
        }
        setMasterNextCursor(result.nextMasterCursor || null);
        setMasterHasMore(Boolean(result.hasMoreMasters));
        if (Array.isArray(result.brands)) setMasterBrands(result.brands);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setMasterError(err instanceof Error ? err.message : 'Unable to load Master Catalogue.');
      } finally {
        if (!controller.signal.aborted) {
          setMasterLoading(false);
        }
      }
    },
    [
      store.id,
      masterCategory,
      masterBrand,
      debouncedMasterSearch,
      masterPageSize,
      seedMasterDrafts,
    ]
  );

  useEffect(() => {
    if (subTab !== 'master') return;
    const id = window.setTimeout(() => {
      setMasterPageIndex(1);
      setMasterCursorStack([null]);
      void loadMasterPage(null, false);
    }, 0);
    return () => {
      window.clearTimeout(id);
      masterAbortRef.current?.abort();
    };
  }, [subTab, loadMasterPage]);

  // Debounced similar Master SKU check while seller enters a new SKU
  useEffect(() => {
    if (subTab !== 'create_sku') return;
    if (skuNameEn.trim().length < 3 && skuBarcode.trim().length < 4) {
      const clearId = window.setTimeout(() => {
        setSuggestions([]);
      }, 0);
      return () => window.clearTimeout(clearId);
    }
    const timer = window.setTimeout(() => {
      void apiFetch('/api/v1/vendor/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'suggest_matches',
          nameEn: skuNameEn,
          brand: skuBrand,
          barcode: skuBarcode,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { suggestions?: SuggestedMaster[] } | null) => {
          if (d?.suggestions) setSuggestions(d.suggestions);
        })
        .catch(() => undefined);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [subTab, skuNameEn, skuBrand, skuBarcode]);

  const addedMasterIds = useMemo(
    () => new Set(storeItems.map((si) => si.masterItemId)),
    [storeItems]
  );

  const shelfMasterCount = useMemo(
    () =>
      storeItems.filter(
        (si) => si.masterItemId && !si.masterItemId.startsWith('custom-')
      ).length,
    [storeItems]
  );

  const masterTabBadgeCount = useMemo(() => {
    if (unfilteredAvailableMasterCount !== null) {
      return unfilteredAvailableMasterCount;
    }
    if (masterCatalogTotal === null) return null;
    return Math.max(0, masterCatalogTotal - shelfMasterCount);
  }, [masterCatalogTotal, shelfMasterCount, unfilteredAvailableMasterCount]);

  const eligibleShelfCount = useMemo(() => {
    if (store.isApproved && typeof storeItemActiveCount === 'number') {
      return storeItemActiveCount;
    }
    if (!store.isApproved && typeof storeItemTotalCount === 'number') {
      return storeItemTotalCount;
    }
    return storeItems.filter((item) => {
      const st = item.status || 'APPROVED';
      if (st === 'REJECTED' || st === 'CHANGES_REQUESTED') return false;
      if (store.isApproved) {
        return st === 'APPROVED' && item.isAvailable !== false;
      }
      return true;
    }).length;
  }, [storeItems, store.isApproved, storeItemTotalCount, storeItemActiveCount]);

  const filteredShelf = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    return storeItems.filter((item) => {
      const st = item.status || 'APPROVED';
      if (shelfCategory !== 'all' && item.categoryId !== shelfCategory) return false;
      if (shelfStatus === 'approved' && st !== 'APPROVED') return false;
      if (shelfStatus === 'pending' && st !== 'PENDING_APPROVAL') return false;
      if (shelfStatus === 'draft' && st !== 'DRAFT') return false;
      if (shelfStatus === 'changes' && st !== 'CHANGES_REQUESTED' && st !== 'REJECTED') return false;
      if (
        shelfStatus === 'out_of_stock' &&
        item.isAvailable &&
        (item.stockQty === undefined || item.stockQty > 0)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name?.en?.toLowerCase().includes(q) ||
        item.name?.kn?.toLowerCase().includes(q) ||
        (item.sellerSku || '').toLowerCase().includes(q) ||
        (item.brand || '').toLowerCase().includes(q) ||
        (item.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [storeItems, shelfSearch, shelfCategory, shelfStatus]);

  const totalShelfPages = Math.max(1, Math.ceil(filteredShelf.length / shelfPageSize));
  const paginatedShelf = filteredShelf.slice(
    (shelfPage - 1) * shelfPageSize,
    shelfPage * shelfPageSize
  );

  // Hide items already added to the seller's shelf so Master Catalogue stays actionable
  const paginatedMasters = useMemo(
    () => masterItems.filter((m) => !addedMasterIds.has(m.id)),
    [masterItems, addedMasterIds]
  );

  const handleBulkAddMasters = async () => {
    const targets = Array.from(selectedMastersMap.values());
    if (targets.length === 0) return;
    setBulkAddingMasters(true);
    setErrorMsg(null);
    setToast(null);
    try {
      const rows = targets.map((m) => {
        const mrp = Math.max(0, Number(draftMrp[m.id] || m.suggestedMrp || m.suggestedSellingPrice || 0));
        const selling = Math.max(1, Number(draftPrice[m.id] || m.suggestedSellingPrice || m.suggestedMrp || 0));
        const qty = Math.max(0, Math.floor(Number(draftQty[m.id] || '25')));
        return {
          masterItemId: m.id,
          mrp: Math.max(mrp, selling),
          sellingPrice: selling,
          stockQty: qty,
        };
      });

      const response = await apiFetch('/api/v1/vendor/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'bulk_import', rows }),
      });
      const json = (await response.json().catch(() => ({}))) as {
        importedCount?: number;
        errors?: Array<{ row: number; message: string }>;
        error?: string;
      };
      if (!response.ok) {
        setErrorMsg(json.error || 'Could not add selected items to your shelf.');
        return;
      }

      const addedCount = Number(json.importedCount || 0);
      const errList = Array.isArray(json.errors) ? json.errors : [];
      if (addedCount > 0) {
        setSelectedMastersMap(new Map());
        void revalidateStoreCatalog();
        void loadAll();
        onInventoryChanged?.();
        setToast(
          `Added ${addedCount} ${addedCount === 1 ? 'item' : 'items'} to your shelf${
            errList.length > 0 ? ` (${errList.length} skipped)` : '.'
          }`
        );
      }
      if (errList.length > 0 && addedCount === 0) {
        setErrorMsg(`Could not add selected items: ${errList[0].message}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add selected items.');
    } finally {
      setBulkAddingMasters(false);
    }
  };

  const handleAddMasterProduct = async (masterId: string, labelEn: string, fallbackMrp = 0, fallbackPrice = 0) => {
    const selling = Number(draftPrice[masterId] ?? fallbackPrice ?? fallbackMrp);
    const mrp = Number(draftMrp[masterId] ?? fallbackMrp ?? selling) || selling;
    const qty = Math.max(0, Math.floor(Number(draftQty[masterId] ?? 25)));
    if (!selling || selling <= 0 || mrp < selling) {
      setErrorMsg('Enter a valid selling price (> 0 and <= MRP) before adding.');
      return;
    }

    setAddingId(masterId);
    setToast(null);
    setErrorMsg(null);
    try {
      const response = await apiFetch('/api/v1/vendor/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          masterItemId: masterId,
          mrp: Math.max(mrp, selling),
          sellingPrice: selling,
          stockQty: qty,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not add product.');
      await revalidateStoreCatalog();
      setToast(`Added "${labelEn}" to your store shelf.`);
      await loadAll();
      onInventoryChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add product.');
    } finally {
      setAddingId(null);
    }
  };

  const handleCreateCustomSku = async (asDraft: boolean) => {
    setErrorMsg(null);
    setToast(null);
    const mrp = Number(skuMrp);
    const selling = Number(skuSellingPrice);
    const qty = Math.max(0, Math.floor(Number(skuStockQty || '0')));

    if (!skuNameEn.trim() || !skuCategoryId || !skuUnit.trim() || !selling || !mrp || mrp < selling) {
      setErrorMsg('Fill in Product Name, Category, Pack Size/Unit, MRP, and Selling Price (<= MRP).');
      return;
    }

    setCreatingSku(true);
    try {
      const res = await apiFetch('/api/v1/vendor/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'custom_sku',
          nameEn: skuNameEn,
          nameKn: skuNameKn,
          brand: skuBrand,
          categoryId: skuCategoryId,
          subcategory: skuSubcategory,
          description: skuDescription,
          unit: skuUnit,
          sellerSku: skuSellerCode,
          barcode: skuBarcode,
          pendingMasterReview: skuPendingMasterReview,
          attributes: {
            size: skuAttrSize,
            color: skuAttrColor,
            material: skuAttrMaterial,
            weight: skuAttrWeight,
          },
          mrp,
          sellingPrice: selling,
          stockQty: qty,
          images: skuImages,
          asDraft,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not create SKU.');

      setSkuNameEn('');
      setSkuNameKn('');
      setSkuBrand('');
      setSkuSubcategory('');
      setSkuDescription('');
      setSkuUnit('');
      setSkuSellerCode('');
      setSkuBarcode('');
      setSkuAttrSize('');
      setSkuAttrColor('');
      setSkuAttrMaterial('');
      setSkuAttrWeight('');
      setSkuMrp('');
      setSkuSellingPrice('');
      setSkuImages([]);
      setSuggestions([]);
      setSkuPendingMasterReview(false);
      setSkuScanBanner(null);
      setToast(
        asDraft
          ? 'Saved new product as Draft.'
          : 'New SKU created and queued for Admin Master Catalogue review!'
      );
      await loadAll();
      onInventoryChanged?.();
      setSubTab('shelf');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create SKU.');
    } finally {
      setCreatingSku(false);
    }
  };

  const handleBarcodeResolved = (result: BarcodeLookupResult) => {
    setScannerOpen(false);
    setErrorMsg(null);
    setToast(null);

    if (result.source === 'master') {
      const m = result.masterItem;
      const defaultPrice =
        m.suggestedSellingPrice > 0 ? m.suggestedSellingPrice : m.mrp > 0 ? m.mrp : 0;
      setScannedMasterMatch(result);
      setScannedSellingPrice(defaultPrice > 0 ? String(defaultPrice) : '');
      setScannedStockQty('25');
      setScannedMasterError(null);
      return;
    }

    if (result.source === 'open_api') {
      setSkuNameEn(result.draft.name);
      setSkuNameKn('');
      setSkuBrand(result.draft.brand);
      setSkuSubcategory('');
      setSkuDescription('');
      setSkuUnit(result.draft.quantity);
      setSkuSellerCode('');
      setSkuBarcode(result.barcode);
      setSkuAttrSize('');
      setSkuAttrColor('');
      setSkuAttrMaterial('');
      setSkuAttrWeight('');
      setSkuMrp('');
      setSkuSellingPrice('');
      setSkuStockQty('10');
      setSkuImages(result.draft.thumbnailUrl ? [result.draft.thumbnailUrl] : []);
      setSkuPendingMasterReview(true);
      setSkuScanBanner({ mode: 'open_api', barcode: result.barcode });
      setSkuMoreDetailsOpen(true);
      setSubTab('create_sku');
      return;
    }

    // not_found -> open standard Quick-Add form with barcode pre-filled
    setSkuNameEn('');
    setSkuNameKn('');
    setSkuBrand('');
    setSkuSubcategory('');
    setSkuDescription('');
    setSkuUnit('');
    setSkuSellerCode('');
    setSkuBarcode(result.barcode);
    setSkuAttrSize('');
    setSkuAttrColor('');
    setSkuAttrMaterial('');
    setSkuAttrWeight('');
    setSkuMrp('');
    setSkuSellingPrice('');
    setSkuStockQty('25');
    setSkuImages([]);
    setSkuPendingMasterReview(false);
    setSkuScanBanner({ mode: 'not_found', barcode: result.barcode });
    setSkuMoreDetailsOpen(true);
    setSubTab('create_sku');
  };

  const handleSubmitScannedMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scannedMasterMatch) return;
    const m = scannedMasterMatch.masterItem;
    const selling = Number(scannedSellingPrice);
    const effectiveMrp = m.mrp > 0 ? m.mrp : selling;
    const qty = Math.max(0, Math.floor(Number(scannedStockQty || '0')));

    if (!Number.isFinite(selling) || selling <= 0 || effectiveMrp < selling) {
      setScannedMasterError(tBarcode('invalidPriceError'));
      return;
    }

    setSavingScannedMaster(true);
    setScannedMasterError(null);
    try {
      const response = await apiFetch('/api/v1/vendor/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          masterItemId: m.id,
          mrp: effectiveMrp,
          sellingPrice: selling,
          stockQty: qty,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not add product.');
      await revalidateStoreCatalog();
      setScannedMasterMatch(null);
      setToast(`Added "${m.nameEn}" to your store shelf.`);
      await loadAll();
      onInventoryChanged?.();
    } catch (err) {
      setScannedMasterError(err instanceof Error ? err.message : 'Could not add product.');
    } finally {
      setSavingScannedMaster(false);
    }
  };

  const handleQuickPatch = async (item: StoreItem, stockOverride?: number) => {
    const rawQty = stockOverride ?? Number(inlineStock[item.id] ?? item.stockQty ?? 0);
    if (!Number.isFinite(rawQty) || rawQty < 0) {
      setErrorMsg(`Stock quantity for "${item.name?.en}" must be 0 or more.`);
      return;
    }
    const qty = Math.floor(rawQty);
    const price = Number(inlinePrice[item.id] ?? item.sellingPrice);
    if (!Number.isFinite(price) || price <= 0 || price > item.mrp) {
      setErrorMsg(`Selling price for "${item.name?.en}" must be > 0 and <= MRP (INR ${item.mrp}).`);
      return;
    }
    setBusyItemId(item.id);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeItemId: item.id,
          stockQty: qty,
          sellingPrice: price,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update product.');
      await revalidateStoreCatalog();
      setToast(`Updated stock & price for "${item.name?.en}".`);
      if (subTab === 'restock' && qty > 0) {
        setRestockItems((previous) => previous.filter((entry) => entry.id !== item.id));
      }
      await loadAll();
      onInventoryChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const toggleAvailability = async (item: StoreItem) => {
    const nextAvail = !item.isAvailable;
    setBusyItemId(item.id);
    try {
      const res = await apiFetch('/api/v1/vendor/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeItemId: item.id, isAvailable: nextAvail }),
      });
      if (!res.ok) throw new Error('Could not toggle availability.');
      await revalidateStoreCatalog();
      setStoreItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, isAvailable: nextAvail } : x))
      );
      if ((item.status || 'APPROVED') === 'APPROVED') {
        setStoreItemActiveCount((prev) =>
          typeof prev === 'number' ? Math.max(0, prev + (nextAvail ? 1 : -1)) : prev
        );
      }
      onInventoryChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const confirmRemoveItem = async () => {
    if (!removingItemTarget) return;
    const id = removingItemTarget.id;
    setBusyItemId(id);
    try {
      const res = await apiFetch(`/api/v1/vendor/inventory?storeItemId=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Could not delete product.');
      await revalidateStoreCatalog();
      setStoreItems((prev) => prev.filter((x) => x.id !== id));
      setToast(`Removed "${removingItemTarget.name?.en}" from your store shelf.`);
      setRemovingItemTarget(null);
      onInventoryChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Remove failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const openEditModal = (item: StoreItem) => {
    setEditingItem(item);
    setEditError(null);
    setEditNameEn(item.name?.en || '');
    setEditNameKn(item.name?.kn || '');
    setEditUnit(item.unit || '');
    setEditCategoryId(item.categoryId || categories[0]?.id || '');
    setEditBrand(item.brand || '');
    setEditBarcode(item.barcode || '');
    setEditPrice(String(item.sellingPrice));
    setEditMrp(String(item.mrp));
    setEditStock(String(item.stockQty ?? (item.isAvailable ? 25 : 0)));
    setEditDesc(item.description || '');
    setEditDescKn(item.descriptionKn || '');
    setEditImages(
      Array.isArray(item.images) && item.images.length > 0
        ? item.images
        : item.imageUrl && !item.imageUrl.includes('default-product')
          ? [item.imageUrl]
          : []
    );
  };

  const saveEditModal = async (resubmit = false) => {
    if (!editingItem) return;
    const cleanNameEn = editNameEn.trim();
    const cleanUnit = editUnit.trim();
    const mrpVal = Number(editMrp);
    const priceVal = Number(editPrice);
    const stockVal = Math.max(0, Math.floor(Number(editStock || '0')));

    if (!cleanNameEn || !cleanUnit || !editCategoryId) {
      setEditError('Product Name (English), Category, and Unit / Pack Size are required.');
      return;
    }
    if (!Number.isFinite(priceVal) || priceVal <= 0 || !Number.isFinite(mrpVal) || mrpVal < priceVal) {
      setEditError('Selling price must be greater than 0 and less than or equal to MRP.');
      return;
    }
    if (!Number.isFinite(stockVal) || stockVal < 0) {
      setEditError('Stock quantity must be 0 or more.');
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/vendor/inventory', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeItemId: editingItem.id,
          nameEn: cleanNameEn,
          nameKn: editNameKn.trim(),
          unit: cleanUnit,
          categoryId: editCategoryId,
          brand: editBrand.trim(),
          barcode: editBarcode.trim(),
          mrp: mrpVal,
          sellingPrice: priceVal,
          stockQty: stockVal,
          description: editDesc.trim(),
          descriptionKn: editDescKn.trim(),
          images: editImages,
          resubmit,
          publish: resubmit,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save product edits.');
      await revalidateStoreCatalog();
      setEditingItem(null);
      setToast(resubmit ? 'Product updated and submitted for review!' : 'Product details updated.');
      await loadAll();
      onInventoryChanged?.();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingEdit(false);
    }
  };

  const exportCsv = (subset?: StoreItem[]) => {
    const source = subset && subset.length > 0 ? subset : storeItems;
    const header = 'masterItemId,nameEn,unit,mrp,sellingPrice,stockQty,status,available\n';
    const lines = source.map((i) =>
      [
        i.masterItemId,
        `"${String(i.name?.en || '').replace(/"/g, '""')}"`,
        `"${i.unit}"`,
        i.mrp,
        i.sellingPrice,
        i.stockQty ?? 25,
        i.status || 'APPROVED',
        i.isAvailable ? 'true' : 'false',
      ].join(',')
    );
    const blob = new Blob([header + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${store.id}-inventory.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkAvailability = async (isAvailable: boolean) => {
    if (selectedShelfIds.length === 0) return;
    const itemIds = [...selectedShelfIds];
    setBulkBusy(true);
    setErrorMsg(null);
    try {
      const results = await Promise.allSettled(
        itemIds.map(async (id) => {
          const response = await apiFetch('/api/v1/vendor/inventory', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ storeItemId: id, isAvailable }),
          });
          const payload = (await response.json()) as { error?: string };
          if (!response.ok) throw new Error(payload.error || 'Could not update product.');
        })
      );
      await revalidateStoreCatalog();
      await loadAll();
      onInventoryChanged?.();
      const failures = results.filter((result) => result.status === 'rejected');
      if (failures.length > 0) {
        const firstError = failures[0].status === 'rejected' ? failures[0].reason : null;
        setErrorMsg(
          `${failures.length} of ${itemIds.length} products could not be updated.${
            firstError instanceof Error ? ` ${firstError.message}` : ''
          }`
        );
        return;
      }
      setToast(`${isAvailable ? 'Activated' : 'Deactivated'} ${itemIds.length} selected product(s).`);
      setSelectedShelfIds([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedShelfIds.length === 0) return;
    const itemIds = [...selectedShelfIds];
    setBulkBusy(true);
    setErrorMsg(null);
    try {
      const results = await Promise.allSettled(
        itemIds.map(async (id) => {
          const response = await apiFetch(
            `/api/v1/vendor/inventory?storeItemId=${encodeURIComponent(id)}`,
            {
            method: 'DELETE',
            }
          );
          const payload = (await response.json()) as { error?: string };
          if (!response.ok) throw new Error(payload.error || 'Could not delete product.');
        })
      );
      await revalidateStoreCatalog();
      await loadAll();
      onInventoryChanged?.();
      const failures = results.filter((result) => result.status === 'rejected');
      if (failures.length > 0) {
        const firstError = failures[0].status === 'rejected' ? failures[0].reason : null;
        setErrorMsg(
          `${failures.length} of ${itemIds.length} products could not be deleted.${
            firstError instanceof Error ? ` ${firstError.message}` : ''
          }`
        );
        return;
      }
      setToast(`Deleted ${itemIds.length} selected product(s).`);
      setSelectedShelfIds([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk delete failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkCsvImport = async () => {
    setCsvBusy(true);
    setCsvErrors([]);
    try {
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const dataLines = lines[0]?.toLowerCase().startsWith('masteritemid') ? lines.slice(1) : lines;
      const rows = dataLines.map((line) => {
        const [masterItemId = '', mrp = '', sellingPrice = '', stockQty = '25'] = line
          .split(',')
          .map((c) => c.trim());
        return { masterItemId, mrp: Number(mrp), sellingPrice: Number(sellingPrice), stockQty: Number(stockQty) };
      });
      const res = await apiFetch('/api/v1/vendor/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'bulk_import', rows }),
      });
      const json = (await res.json()) as {
        importedCount?: number;
        errors?: Array<{ row: number; message: string }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Import failed.');
      setCsvErrors(json.errors || []);
      if (json.importedCount && json.importedCount > 0) {
        setToast(`Imported ${json.importedCount} product(s) from CSV!`);
        await loadAll();
        onInventoryChanged?.();
        if (!json.errors || json.errors.length === 0) setCsvOpen(false);
      }
    } catch (err) {
      setCsvErrors([{ row: 0, message: err instanceof Error ? err.message : 'Bulk import failed.' }]);
    } finally {
      setCsvBusy(false);
    }
  };

  const showTextileAttributes = /care|personal|home|pooja/i.test(skuCategoryId);

  return (
    <StickyContainer
      hasBottomBar={selectedShelfIds.length > 0}
      className="w-full min-w-0 max-w-full space-y-2.5 overflow-x-clip pb-2 lg:pb-6"
    >
      {errorMsg && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 text-white"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}
      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
          <span>{toast}</span>
        </div>
      )}

      {/* High-Density Inventory Controls: Row 1 Switch + Row 2 Non-Wrapping Action Bar */}
      {subTab === 'restock' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3">
          <div>
            <p className="text-sm font-bold text-amber-950 dark:text-amber-200">Restock Shelf</p>
            <p className="text-xs text-amber-900 dark:text-amber-200">Showing only items with zero stock.</p>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('shelf')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-amber-950 dark:text-amber-200"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to My Shelf
          </button>
        </div>
      ) : (
      <div className="space-y-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-2xs">
        <div
          role="tablist"
          aria-label="Catalogue view"
          className="grid w-full grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'shelf'}
            onClick={() => setSubTab('shelf')}
            className={`min-h-9 min-w-0 truncate rounded-lg px-2 py-1.5 text-xs font-bold transition ${
              subTab === 'shelf'
                ? 'bg-brand text-accent shadow-2xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-brand dark:hover:text-blue-300'
            }`}
          >
            My Shelf ({storeItemTotalCount ?? storeItems.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'master'}
            onClick={() => setSubTab('master')}
            className={`min-h-9 min-w-0 truncate rounded-lg px-2 py-1.5 text-xs font-bold transition ${
              subTab === 'master'
                ? 'bg-brand text-accent shadow-2xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-brand dark:hover:text-blue-300'
            }`}
          >
            Master Catalogue{masterTabBadgeCount !== null ? ` (${masterTabBadgeCount})` : ''}
          </button>
        </div>

        {/* Fixed 4-column single-row action bar (100% visible on 360px-430px without horizontal scroll) */}
        <div className="grid w-full grid-cols-4 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-xl bg-accent px-1.5 py-1.5 text-xs font-bold whitespace-nowrap text-slate-900 shadow-2xs transition hover:bg-amber-400 sm:gap-1.5 sm:px-2.5 sm:text-xs"
          >
            <ScanBarcode className="h-3.5 w-3.5 shrink-0 text-slate-900" aria-hidden="true" />
            <span className="truncate sm:hidden">Scan</span>
            <span className="hidden truncate sm:inline">{tBarcode('scanButton')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSkuScanBanner(null);
              setSkuPendingMasterReview(false);
              setSubTab('create_sku');
            }}
            className={`inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-xs font-bold whitespace-nowrap transition sm:gap-1.5 sm:px-2.5 sm:text-xs ${
              subTab === 'create_sku'
                ? 'border border-brand dark:border-blue-400 bg-brand text-white shadow-2xs'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Plus
              className={`h-3.5 w-3.5 shrink-0 ${
                subTab === 'create_sku' ? 'text-accent' : 'text-brand dark:text-blue-300'
              }`}
              aria-hidden="true"
            />
            <span className="truncate sm:hidden">SKU</span>
            <span className="hidden truncate sm:inline">Add SKU</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('bundles')}
            className={`inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-xs font-bold whitespace-nowrap transition sm:gap-1.5 sm:px-2.5 sm:text-xs ${
              subTab === 'bundles'
                ? 'border border-brand dark:border-blue-400 bg-brand text-white shadow-2xs'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Package
              className={`h-3.5 w-3.5 shrink-0 ${
                subTab === 'bundles' ? 'text-accent' : 'text-brand dark:text-blue-300'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">Bundle</span>
          </button>
          <button
            type="button"
            onClick={() => setCsvMenuOpen(true)}
            aria-label="CSV Import and Export"
            className={`inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-xs font-bold whitespace-nowrap transition sm:gap-1.5 sm:px-2.5 sm:text-xs ${
              csvMenuOpen || csvOpen
                ? 'border border-brand dark:border-blue-400 bg-brand text-white shadow-2xs'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet
              className={`h-3.5 w-3.5 shrink-0 ${
                csvMenuOpen || csvOpen ? 'text-accent' : 'text-success'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">CSV</span>
          </button>
        </div>

        <BrandedSelectionSheet
          open={csvMenuOpen}
          onClose={() => setCsvMenuOpen(false)}
          title="Inventory CSV Tools"
          subtitle="Export current shelf items or bulk import from Master Catalogue."
          value=""
          options={[
            {
              value: 'export',
              label: 'Export Shelf CSV',
              metadata: `${storeItems.length} shelf items`,
              icon: <Download className="h-4 w-4" />,
              disabled: storeItems.length === 0,
            },
            {
              value: 'import',
              label: 'Bulk CSV Import',
              metadata: 'Paste masterItemId,mrp,sellingPrice,stockQty rows',
              icon: <FileSpreadsheet className="h-4 w-4" />,
            },
          ]}
          onChange={(action) => {
            if (action === 'export') exportCsv();
            if (action === 'import') setCsvOpen(true);
          }}
        />
      </div>
      )}

      {subTab === 'restock' ? (
        restockLoading && restockItems.length === 0 ? (
          <ProductListSkeleton count={4} />
        ) : errorMsg && restockItems.length === 0 ? (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-6 text-center">
            <p className="text-sm font-bold text-rose-900 dark:text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadRestockPage()}
              className="mt-3 min-h-11 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white"
            >
              Retry
            </button>
          </div>
        ) : restockItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 p-8 text-center">
            {restockHasMore && restockCursor ? (
              <>
                <p className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
                  Checking for out-of-stock shelf items…
                </p>
                <button
                  type="button"
                  disabled={restockLoading}
                  onClick={() => void loadRestockPage(restockCursor, true)}
                  className="mt-3 min-h-11 rounded-xl border border-emerald-400 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-emerald-950 dark:text-emerald-200 disabled:opacity-50"
                >
                  {restockLoading ? 'Loading...' : 'Continue searching'}
                </button>
              </>
            ) : (
              <>
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-700 dark:text-emerald-300" />
                <p className="mt-2 text-sm font-bold text-emerald-950 dark:text-emerald-200">All shelf items are stocked</p>
                <p className="mt-1 text-xs text-emerald-900 dark:text-emerald-200">No products currently have zero stock.</p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              {restockItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
                >
                  <div className="flex min-w-[180px] flex-1 items-center gap-3">
                    <HyloShimmerImage
                      src={item.imageUrl}
                      alt={item.name?.en || 'Product'}
                      className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                      imgClassName="object-contain p-1"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{item.name?.en}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{item.brand || item.unit} · INR {item.sellingPrice}</p>
                    </div>
                  </div>
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Stock</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={inlineStock[item.id] ?? '0'}
                        onChange={(event) =>
                          setInlineStock((previous) => ({
                            ...previous,
                            [item.id]: event.target.value,
                          }))
                        }
                        className="min-h-11 w-20 rounded-lg border border-slate-300 dark:border-slate-700 px-2 text-sm font-bold text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busyItemId === item.id}
                      onClick={() => void handleQuickPatch(item)}
                      className="min-h-11 rounded-xl bg-brand px-3.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      disabled={busyItemId === item.id}
                      onClick={() =>
                        void handleQuickPatch(
                          item,
                          Math.max(0, Number(inlineStock[item.id] ?? item.stockQty ?? 0)) + 1
                        )
                      }
                      className="min-h-11 rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 disabled:opacity-50"
                    >
                      + Stock
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {restockHasMore && restockCursor && (
              <button
                type="button"
                disabled={restockLoading}
                onClick={() => void loadRestockPage(restockCursor, true)}
                className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-brand dark:text-blue-300 disabled:opacity-50"
              >
                {restockLoading ? 'Loading...' : 'Load More Out-of-Stock Items'}
              </button>
            )}
          </div>
        )
      ) : loading ? (
        <ProductListSkeleton count={5} />
      ) : subTab === 'bundles' ? (
        <BundleBuilderModalOrPanel
          storeItems={storeItems}
          categories={categories}
          onChanged={() => {
            void loadAll();
            onInventoryChanged?.();
          }}
        />
      ) : subTab === 'shelf' ? (
        <div className="w-full min-w-0 max-w-full space-y-3 overflow-hidden">
          <LowCatalogueWarningBanner
            currentCount={eligibleShelfCount}
            minRequired={minProductsRequired}
            totalShelfCount={storeItemTotalCount ?? storeItems.length}
            isKn={isKn}
            isStoreApproved={Boolean(store.isApproved)}
            ctaLabel={isKn ? 'ಮಾಸ್ಟರ್‌ನಿಂದ ಸೇರಿಸಿ' : 'Add from Master Catalogue'}
            onAction={() => setSubTab('master')}
          />
          {/* Unified Bounded Scrollable My Shelf Card (fills viewport cleanly above bottom dock) */}
          <div
            className={`flex min-h-[300px] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs ${
              eligibleShelfCount < minProductsRequired
                ? 'h-[calc(100dvh-19.5rem-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-18.5rem)]'
                : 'h-[calc(100dvh-14.75rem-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-14.25rem)]'
            }`}
          >
            {/* Compact Filter Header (no redundant duplicate title line) */}
            <div className="shrink-0 space-y-1.5 border-b border-slate-100 dark:border-slate-800 p-2">
              <div className="flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={shelfSearch}
                    onChange={(e) => {
                      setShelfSearch(e.target.value);
                      setShelfPage(1);
                    }}
                    placeholder="Search items, SKU..."
                    className="min-h-[44px] w-full rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 pr-3 pl-8 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-brand/60 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-brand/10 sm:h-9 sm:min-h-9 sm:text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={storeItems.length === 0}
                  onClick={() => setPosterModalOpen(true)}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-brand px-2.5 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45 sm:min-h-9"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                  <span>{tPoster('openBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={storeItems.length === 0}
                  onClick={() => {
                    setStudioInitialItem(null);
                    setStudioPolishOpen(true);
                  }}
                  aria-label={tStudio('openBtn')}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-subtle px-2.5 text-xs font-semibold whitespace-nowrap text-ink transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45 sm:min-h-9"
                >
                  <Wand2 className="h-3.5 w-3.5 shrink-0 text-brand dark:text-accent" aria-hidden="true" />
                  <span className="hidden md:inline">{tStudio('openBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={storeItems.length === 0}
                  onClick={() => setBasketModalOpen(true)}
                  aria-label={tBasket('sellerOpenBtn')}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-subtle px-2.5 text-xs font-semibold whitespace-nowrap text-ink transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45 sm:min-h-9"
                >
                  <ShoppingBasket className="h-3.5 w-3.5 shrink-0 text-brand dark:text-accent" aria-hidden="true" />
                  <span className="hidden sm:inline">{tBasket('sellerOpenBtn')}</span>
                </button>
              </div>
              <VoiceInventoryBar
                store={store}
                items={storeItems}
                onSearchQuery={(query) => {
                  setShelfSearch(query);
                  setShelfPage(1);
                }}
                onItemPatched={(storeItemId, patch) => {
                  setStoreItems((prev) =>
                    prev.map((row) => (row.id === storeItemId ? { ...row, ...patch } : row))
                  );
                }}
                onItemDeleted={(storeItemId) => {
                  setStoreItems((prev) => prev.filter((row) => row.id !== storeItemId));
                }}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <BrandedSelectField
                  title="Filter by product category"
                  ariaLabel="Filter by product category"
                  value={shelfCategory}
                  onChange={(category) => {
                    setShelfCategory(category);
                    setShelfPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Categories' },
                    ...categories.map((category) => ({
                      value: category.id,
                      label: category.name?.en || category.id,
                      searchText: category.id,
                    })),
                  ]}
                  searchable
                  className="min-h-9 w-full py-1 text-xs"
                />
                <BrandedSelectField
                  title="Filter by product status"
                  ariaLabel="Filter by product status"
                  value={shelfStatus}
                  onChange={(status) => {
                    setShelfStatus(status as ShelfStatusFilter);
                    setShelfPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Status' },
                    { value: 'approved', label: 'Approved' },
                    { value: 'pending', label: 'Pending Review' },
                    { value: 'draft', label: 'Drafts' },
                    { value: 'changes', label: 'Changes Needed / Rejected' },
                    { value: 'out_of_stock', label: 'Out of Stock' },
                  ]}
                  className="min-h-9 w-full py-1 text-xs"
                />
              </div>
            </div>

            {/* Bounded Scrollable List Container (seamless scroll chaining to outer page) */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2">

          {paginatedShelf.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-6 text-center">
              <Package className="mx-auto h-7 w-7 text-slate-300" />
              <p className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">No products match this view</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add items from Master Catalogue or create a new SKU.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-bold text-slate-900"
                >
                  <ScanBarcode className="h-4 w-4 text-slate-900" aria-hidden="true" />
                  <span>{tBarcode('scanButton')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('master')}
                  className="min-h-11 rounded-xl bg-brand px-3.5 text-xs font-bold text-white"
                >
                  Browse Master Catalogue
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('create_sku')}
                  className="min-h-11 rounded-xl border border-brand/25 dark:border-blue-700/55 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-brand dark:text-blue-300"
                >
                  Create New SKU
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {paginatedShelf.map((item) => {
                const stKey = item.status || 'APPROVED';
                const badge = PRODUCT_STATUS_BADGE[stKey] || PRODUCT_STATUS_BADGE.APPROVED;
                const priceDraft = inlinePrice[item.id] ?? String(item.sellingPrice);
                const stockDraft = inlineStock[item.id] ?? String(item.stockQty ?? 25);
                const isDirty =
                  priceDraft.trim() !== String(item.sellingPrice) ||
                  stockDraft.trim() !== String(item.stockQty ?? 25);
                const categoryName =
                  categories.find((c) => c.id === item.categoryId)?.name?.en || item.categoryId;

                return (
                  <div
                    key={item.id}
                    className="box-border w-full min-w-0 max-w-full space-y-2 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-2xs"
                  >
                    {/* Row 1: Checkbox + Thumbnail + 2-Line Title & Pack/MRP + Compact Edit/Delete */}
                    <div className="flex items-start gap-2">
                      <label className="mt-1 flex h-8 w-5 shrink-0 cursor-pointer items-center justify-center">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.name?.en || item.id}`}
                          checked={selectedShelfIds.includes(item.id)}
                          onChange={(e) =>
                            setSelectedShelfIds((prev) =>
                              e.target.checked
                                ? [...prev, item.id]
                                : prev.filter((id) => id !== item.id)
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-brand"
                        />
                      </label>
                      <HyloShimmerImage
                        src={item.imageUrl}
                        alt={item.name?.en || 'Product'}
                        className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                        imgClassName="object-contain p-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-[13px] font-bold leading-snug text-slate-950 dark:text-slate-50 sm:text-sm">
                              {item.name?.en}
                            </p>
                            <p className="mt-0.5 truncate text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                              {item.unit || '1 Unit'}
                              {categoryName ? ` · ${categoryName}` : ''} · MRP ₹{item.mrp}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              aria-label={`Edit ${item.name?.en || 'product'}`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2 text-xs font-bold text-brand dark:text-blue-300 transition hover:border-brand/35 dark:hover:border-blue-700 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                            >
                              <Edit3 className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyItemId === item.id}
                              onClick={() => setRemovingItemTarget(item)}
                              aria-label={`Remove product ${item.name?.en || item.id}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/35"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        {item.moderationNote && (
                          <p className="mt-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                            Admin note: {item.moderationNote}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Row 2: Compact Labelled Price + -10/+10 Qty Stepper + Status/Active + Save */}
                    <div className="flex w-full items-end gap-1.5 border-t border-slate-100 dark:border-slate-800 pt-2">
                      <div className="flex w-[70px] shrink-0 flex-col gap-0.5">
                        <span className="text-xs font-bold leading-normal text-slate-500 dark:text-slate-400">Price</span>
                        <label className="flex h-9 w-full items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 focus-within:border-brand dark:focus-within:border-accent focus-within:bg-white dark:focus-within:bg-slate-900">
                          <span>₹</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            aria-label={`Selling price for ${item.name?.en}`}
                            value={priceDraft}
                            onChange={(e) =>
                              setInlinePrice((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="h-full w-full min-w-0 border-0 bg-transparent text-xs font-bold text-slate-900 dark:text-slate-100 outline-none focus:ring-0"
                          />
                        </label>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-xs font-bold leading-normal text-slate-500 dark:text-slate-400">Qty</span>
                        <div className="flex h-9 w-full min-w-0 items-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 focus-within:border-brand dark:focus-within:border-accent focus-within:bg-white dark:focus-within:bg-slate-900">
                          <button
                            type="button"
                            aria-label={`Decrease quantity by 10 for ${item.name?.en}`}
                            onClick={() =>
                              setInlineStock((prev) => {
                                const curr = Math.floor(Number(prev[item.id] ?? item.stockQty ?? 0) || 0);
                                return { ...prev, [item.id]: String(Math.max(0, curr - 10)) };
                              })
                            }
                            className="flex h-full shrink-0 items-center justify-center border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                          >
                            -10
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            aria-label={`Stock quantity for ${item.name?.en}`}
                            value={stockDraft}
                            onChange={(e) =>
                              setInlineStock((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="h-full w-full min-w-0 border-0 bg-transparent px-0.5 text-center text-xs font-bold text-slate-900 dark:text-slate-100 outline-none focus:ring-0"
                          />
                          <button
                            type="button"
                            aria-label={`Increase quantity by 10 for ${item.name?.en}`}
                            onClick={() =>
                              setInlineStock((prev) => {
                                const curr = Math.floor(Number(prev[item.id] ?? item.stockQty ?? 0) || 0);
                                return { ...prev, [item.id]: String(curr + 10) };
                              })
                            }
                            className="flex h-full shrink-0 items-center justify-center border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 text-xs font-bold text-brand dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                          >
                            +10
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyItemId === item.id}
                        onClick={() => void toggleAvailability(item)}
                        title={badge.label}
                        className={`inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-bold transition ${
                          stKey !== 'APPROVED'
                            ? badge.cls
                            : item.isAvailable
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 ring-1 ring-emerald-200'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700'
                        }`}
                      >
                        {item.isAvailable ? (
                          <ToggleRight className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {stKey !== 'APPROVED'
                            ? badge.label
                            : item.isAvailable
                              ? 'Active'
                              : 'Paused'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!isDirty || busyItemId === item.id}
                        onClick={() => void handleQuickPatch(item)}
                        className={`inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-xs font-bold transition ${
                          isDirty
                            ? 'bg-brand text-white shadow-2xs hover:bg-brand-hover'
                            : 'cursor-default border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 text-slate-400'
                        } disabled:opacity-70`}
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

            </div>

            {/* Persistent Bottom Pagination Footer with Round 10 / 20 / 50 Chips */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80 px-2.5 py-2">
              <div className="flex items-center gap-1" role="group" aria-label="Items per page">
                {([10, 20, 50] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={shelfPageSize === sz}
                    onClick={() => {
                      if (shelfPageSize === sz) return;
                      setShelfPageSize(sz);
                      setShelfPage(1);
                    }}
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold tabular-nums transition ${
                      shelfPageSize === sz
                        ? 'bg-brand text-accent shadow-2xs'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-brand/40'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {shelfPage} / {Math.max(1, totalShelfPages)}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={shelfPage <= 1}
                  onClick={() => setShelfPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={shelfPage >= totalShelfPages}
                  onClick={() => setShelfPage((p) => Math.min(totalShelfPages, p + 1))}
                  className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-brand px-2 text-xs font-bold text-accent hover:bg-brand-hover disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : subTab === 'master' ? (
        <div className="w-full min-w-0 max-w-full space-y-3 overflow-hidden">
          <LowCatalogueWarningBanner
            currentCount={eligibleShelfCount}
            minRequired={minProductsRequired}
            totalShelfCount={storeItemTotalCount ?? storeItems.length}
            isKn={isKn}
            isStoreApproved={Boolean(store.isApproved)}
            ctaLabel={isKn ? 'ಹೊಸ SKU ರಚಿಸಿ' : 'Create New SKU'}
            onAction={() => setSubTab('create_sku')}
          />
          {/* Compact Bounded Scrollable Master Catalogue Card (fills viewport cleanly above bottom dock) */}
          <div
            className={`flex min-h-[300px] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs ${
              eligibleShelfCount < minProductsRequired
                ? 'h-[calc(100dvh-19.5rem-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-18.5rem)]'
                : 'h-[calc(100dvh-14.75rem-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-14.25rem)]'
            }`}
          >
            {/* Compact Filter Header (no redundant duplicate title line) */}
            <div className="shrink-0 space-y-1.5 border-b border-slate-100 dark:border-slate-800 p-2">
              <div className="relative w-full">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={masterSearchRef}
                  type="search"
                  value={masterSearch}
                  onChange={(e) => setMasterSearch(e.target.value)}
                  placeholder="Search items, SKU..."
                  aria-label="Search master catalogue"
                  className="h-9 w-full rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 pr-9 pl-8 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-brand/60 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-brand/10 sm:text-xs"
                />
                {masterSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      masterAbortRef.current?.abort();
                      setMasterSearch('');
                      setDebouncedMasterSearch('');
                      masterSearchRef.current?.focus();
                    }}
                    aria-label="Clear master catalogue search"
                    className="absolute top-1/2 right-0.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className={`grid gap-1.5 ${masterBrands.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <BrandedSelectField
                  title="Filter master catalogue by category"
                  ariaLabel="Filter master catalogue by category"
                  value={masterCategory}
                  onChange={setMasterCategory}
                  options={[
                    { value: 'all', label: 'All Categories' },
                    ...categories.map((category) => ({
                      value: category.id,
                      label: category.name?.en || category.id,
                      searchText: category.id,
                    })),
                  ]}
                  searchable
                  className="min-h-9 w-full py-1 text-xs"
                />
                {masterBrands.length > 0 && (
                  <BrandedSelectField
                    title="Filter master catalogue by brand"
                    ariaLabel="Filter master catalogue by brand"
                    value={masterBrand}
                    onChange={setMasterBrand}
                    options={[
                      { value: 'all', label: 'All Brands' },
                      ...masterBrands.map((brand) => ({ value: brand, label: brand })),
                    ]}
                    searchable
                    className="min-h-9 w-full py-1 text-xs"
                  />
                )}
              </div>

              {selectedMasterIds.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 dark:border-emerald-700/70 dark:bg-emerald-950/60">
                  <button
                    type="button"
                    disabled={bulkAddingMasters}
                    onClick={() => setSelectedMastersMap(new Map())}
                    className="text-xs font-bold text-slate-700 hover:underline disabled:opacity-50 dark:text-slate-200"
                  >
                    Clear ({selectedMasterIds.length})
                  </button>
                  <button
                    type="button"
                    disabled={bulkAddingMasters}
                    onClick={() => void handleBulkAddMasters()}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white shadow-2xs hover:bg-emerald-600 disabled:opacity-75"
                  >
                    {bulkAddingMasters ? (
                      <HyloButtonLoader label={`Adding ${selectedMasterIds.length}...`} />
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add Selected ({selectedMasterIds.length})</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Bounded Scrollable List Container (seamless scroll chaining to outer page) */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {masterError ? (
                <div
                  role="alert"
                  className="m-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs font-semibold text-rose-800 dark:text-rose-300"
                >
                  <span>{masterError}</span>
                  <button
                    type="button"
                    onClick={() => void loadMasterPage(null, false)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-rose-700 px-3 text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                </div>
              ) : masterLoading ? (
                <div className="p-3">
                  <ProductListSkeleton count={5} />
                </div>
              ) : paginatedMasters.length === 0 ? (
                <div className="m-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    {masterItems.length > 0
                      ? 'All items on this page are already on your shelf'
                      : 'No matching Master products found'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {masterItems.length > 0 && masterHasMore
                      ? 'Tap Next below to browse more items not yet added.'
                      : 'Create this product as a new SKU and Admin will review & add it.'}
                  </p>
                  {!(masterItems.length > 0 && masterHasMore) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSkuNameEn(masterSearch);
                        setSubTab('create_sku');
                      }}
                      className="mt-3 min-h-10 rounded-xl bg-brand px-4 text-xs font-bold text-white"
                    >
                      Create &ldquo;{masterSearch || 'New Product'}&rdquo; as SKU
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedMasters.map((m) => {
                    const checked = selectedMastersMap.has(m.id);
                    const catLabel = categories.find((c) => c.id === m.categoryId)?.name?.en;
                    const metaLabel = m.brand?.trim() || catLabel || '';
                    return (
                      <div
                        key={m.id}
                        className={`space-y-2 px-2.5 py-2.5 transition ${
                          checked
                            ? 'bg-blue-50/70 dark:bg-blue-950/45'
                            : 'bg-white hover:bg-slate-50/70 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${m.name?.en || m.id}`}
                            checked={checked}
                            onChange={(e) =>
                              setSelectedMastersMap((prev) => {
                                const next = new Map(prev);
                                if (e.target.checked) {
                                  next.set(m.id, m);
                                } else {
                                  next.delete(m.id);
                                }
                                return next;
                              })
                            }
                            className="mt-2 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-700 accent-brand"
                          />
                          <HyloShimmerImage
                            src={m.imageUrl}
                            alt={m.name?.en || 'Master product'}
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                            imgClassName="object-contain p-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 dark:text-slate-100 sm:text-sm">
                              {m.name?.en}
                            </p>
                            <p className="mt-0.5 truncate text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                              {m.packSize || m.unit || '1 Unit'} · MRP ₹{draftMrp[m.id] || m.suggestedMrp || '—'}
                              {metaLabel ? ` · ${metaLabel}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex w-full items-end gap-1.5">
                          <div className="flex w-[78px] shrink-0 flex-col gap-0.5">
                            <span className="text-xs font-bold leading-normal text-slate-500 dark:text-slate-400">Price</span>
                            <label className="flex h-9 w-full items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 focus-within:border-brand dark:focus-within:border-accent focus-within:bg-white dark:focus-within:bg-slate-900">
                              <span>₹</span>
                              <input
                                type="number"
                                inputMode="decimal"
                                aria-label={`Selling price for ${m.name?.en}`}
                                value={draftPrice[m.id] ?? ''}
                                onChange={(e) => setDraftPrice((p) => ({ ...p, [m.id]: e.target.value }))}
                                placeholder="0"
                                className="h-full w-full min-w-0 border-0 bg-transparent text-xs font-bold text-slate-900 dark:text-slate-100 outline-none focus:ring-0"
                              />
                            </label>
                          </div>
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="text-xs font-bold leading-normal text-slate-500 dark:text-slate-400">Qty</span>
                            <div className="flex h-9 w-full min-w-0 items-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 focus-within:border-brand dark:focus-within:border-accent focus-within:bg-white dark:focus-within:bg-slate-900">
                              <button
                                type="button"
                                aria-label={`Decrease quantity by 10 for ${m.name?.en}`}
                                onClick={() =>
                                  setDraftQty((p) => {
                                    const curr = Math.floor(Number(p[m.id] ?? '25') || 0);
                                    return { ...p, [m.id]: String(Math.max(0, curr - 10)) };
                                  })
                                }
                                className="flex h-full shrink-0 items-center justify-center border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                              >
                                -10
                              </button>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                aria-label={`Stock quantity for ${m.name?.en}`}
                                value={draftQty[m.id] ?? ''}
                                onChange={(e) => setDraftQty((p) => ({ ...p, [m.id]: e.target.value }))}
                                placeholder="0"
                                className="h-full w-full min-w-0 border-0 bg-transparent px-1 text-center text-xs font-bold text-slate-900 dark:text-slate-100 outline-none focus:ring-0"
                              />
                              <button
                                type="button"
                                aria-label={`Increase quantity by 10 for ${m.name?.en}`}
                                onClick={() =>
                                  setDraftQty((p) => {
                                    const curr = Math.floor(Number(p[m.id] ?? '25') || 0);
                                    return { ...p, [m.id]: String(curr + 10) };
                                  })
                                }
                                className="flex h-full shrink-0 items-center justify-center border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-xs font-bold text-brand dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                              >
                                +10
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={addingId === m.id || bulkAddingMasters}
                            onClick={() =>
                              void handleAddMasterProduct(
                                m.id,
                                m.name?.en || m.id,
                                m.suggestedMrp,
                                m.suggestedSellingPrice
                              )
                            }
                            className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{addingId === m.id ? '…' : 'Add'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Persistent Bottom Pagination Footer with Round 10 / 20 / 50 Chips */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80 px-2.5 py-2">
              <div className="flex items-center gap-1" role="group" aria-label="Items per page">
                {([10, 20, 50] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={masterPageSize === sz}
                    onClick={() => {
                      if (masterPageSize === sz) return;
                      setMasterPageSize(sz);
                      setMasterPageIndex(1);
                      setMasterCursorStack([null]);
                    }}
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold tabular-nums transition ${
                      masterPageSize === sz
                        ? 'bg-brand text-accent shadow-2xs'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-brand/40'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {masterPageIndex} /{' '}
                {masterFilteredTotal !== null
                  ? Math.max(1, Math.ceil(masterFilteredTotal / masterPageSize))
                  : masterHasMore
                    ? `${masterPageIndex}+`
                    : masterPageIndex}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={masterPageIndex <= 1 || masterLoading}
                  onClick={() => {
                    const prevIdx = Math.max(1, masterPageIndex - 1);
                    const prevCursor = masterCursorStack[prevIdx - 1] ?? null;
                    setMasterPageIndex(prevIdx);
                    void loadMasterPage(prevCursor, false);
                  }}
                  className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={!masterHasMore || !masterNextCursor || masterLoading}
                  onClick={() => {
                    const nextCursor = masterNextCursor;
                    if (!nextCursor) return;
                    setMasterCursorStack((prev) => {
                      const next = prev.slice(0, masterPageIndex);
                      next.push(nextCursor);
                      return next;
                    });
                    setMasterPageIndex((p) => p + 1);
                    void loadMasterPage(nextCursor, false);
                  }}
                  className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-brand px-2 text-xs font-bold text-accent hover:bg-brand-hover disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Option B: Create a New SKU */
        <div className="space-y-2.5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs sm:p-5">
          <LowCatalogueWarningBanner
            currentCount={eligibleShelfCount}
            minRequired={minProductsRequired}
            totalShelfCount={storeItemTotalCount ?? storeItems.length}
            isKn={isKn}
            isStoreApproved={Boolean(store.isApproved)}
            ctaLabel={isKn ? 'ಮಾಸ್ಟರ್‌ನಿಂದ ಸೇರಿಸಿ' : 'Add from Master Catalogue'}
            onAction={() => setSubTab('master')}
          />
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="hd-eyebrow">Option B • Custom Product</p>
              <h3 className="mt-0.5 text-sm font-bold text-slate-950 dark:text-slate-50 sm:text-base">
                Create a New Store SKU
              </h3>
              <p className="text-xs leading-snug text-slate-500 dark:text-slate-400">
                Admin reviews &amp; syncs without altering your price or stock.
              </p>
            </div>
            {!skuScanBanner && (
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-brand/20 dark:border-blue-700/50 bg-accent px-3 text-xs font-bold whitespace-nowrap text-brand-hover shadow-2xs hover:bg-amber-400"
              >
                <ScanBarcode className="h-3.5 w-3.5 text-brand dark:text-blue-300" aria-hidden="true" />
                <span>{tBarcode('scanButton')}</span>
              </button>
            )}
          </div>

          {skuScanBanner && (
            <div className="flex items-start justify-between gap-2.5 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-950 dark:text-amber-200">
              <div className="min-w-0 space-y-0.5">
                <p className="font-bold">
                  {skuScanBanner.mode === 'open_api'
                    ? tBarcode('openApiBannerTitle', { barcode: skuScanBanner.barcode })
                    : tBarcode('notFoundBannerTitle', { barcode: skuScanBanner.barcode })}
                </p>
                <p className="text-xs leading-snug text-amber-900 dark:text-amber-200">
                  {skuScanBanner.mode === 'open_api'
                    ? tBarcode('openApiBannerSubtitle')
                    : tBarcode('notFoundBannerSubtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-amber-400/60 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-brand dark:text-blue-300 shadow-2xs hover:bg-amber-100/50"
              >
                {tBarcode('rescanButton')}
              </button>
            </div>
          )}

          {/* Live Duplicate / Master Match Suggestion Banner */}
          {suggestions.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/75 dark:bg-amber-950/50 p-3.5">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 text-accent" />
                Similar products already exist in Master Catalogue
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <HyloShimmerImage
                        src={s.imageUrl}
                        alt={s.name.en}
                        className="h-10 w-10 shrink-0 rounded-lg"
                        imgClassName="object-contain"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">{s.name.en}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{s.unit}</p>
                      </div>
                    </div>
                    {addedMasterIds.has(s.id) ? (
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">On Shelf</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMasterSearch(s.name.en);
                          setSubTab('master');
                        }}
                        className="shrink-0 rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-white"
                      >
                        Use This
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const skuMrpNum = Number(skuMrp);
            const skuSellNum = Number(skuSellingPrice);
            const skuPctOff =
              Number.isFinite(skuMrpNum) && Number.isFinite(skuSellNum) && skuMrpNum > skuSellNum && skuMrpNum > 0
                ? Math.round(((skuMrpNum - skuSellNum) / skuMrpNum) * 100)
                : 0;
            return (
              <div className="space-y-2.5">
                {/* 1. Essentials Card (Open by Default) */}
                <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-2.5">
                  <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span>Product Name (English) *</span>
                    <input
                      value={skuNameEn}
                      onChange={(e) => setSkuNameEn(e.target.value)}
                      placeholder="e.g. Organic Jaggery Powder"
                      className="hd-field min-h-9 w-full min-w-0 px-3 text-sm sm:text-xs"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>Category *</span>
                      <BrandedSelectField
                        title="Product category"
                        ariaLabel="Product category"
                        value={skuCategoryId}
                        onChange={setSkuCategoryId}
                        options={categories.map((category) => ({
                          value: category.id,
                          label: category.name?.en || category.id,
                          searchText: category.id,
                        }))}
                        searchable
                        className="min-h-9 w-full py-1 text-xs"
                      />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>Unit / Pack Size *</span>
                      <input
                        value={skuUnit}
                        onChange={(e) => setSkuUnit(e.target.value)}
                        placeholder="e.g. 500 g, 1 L"
                        className="hd-field min-h-9 w-full min-w-0 px-2.5 text-sm sm:text-xs"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span className="truncate">MRP (₹) *</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={skuMrp}
                        onChange={(e) => setSkuMrp(e.target.value)}
                        placeholder="120"
                        className="hd-field min-h-9 w-full min-w-0 px-2 text-sm font-bold sm:text-xs"
                      />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span className="truncate">Price (₹) *</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={skuSellingPrice}
                        onChange={(e) => setSkuSellingPrice(e.target.value)}
                        placeholder="105"
                        className="hd-field min-h-9 w-full min-w-0 px-2 text-sm font-bold sm:text-xs"
                      />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span className="truncate">Stock Qty *</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={skuStockQty}
                        onChange={(e) => setSkuStockQty(e.target.value)}
                        className="hd-field min-h-9 w-full min-w-0 px-2 text-sm font-bold sm:text-xs"
                      />
                    </label>
                  </div>
                  {skuPctOff > 0 && (
                    <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-900/45 px-2.5 py-0.5 text-xs font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                      {skuPctOff}% OFF · Save ₹{skuMrpNum - skuSellNum}
                    </span>
                  )}
                </div>

                {/* 2. Compact Horizontal Photos Strip */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                  <ProductImageUploader
                    images={skuImages}
                    onChange={setSkuImages}
                    maxImages={maxImages}
                    maxSizeMb={maxSizeMb}
                    compactStrip
                  />
                </div>

                {/* 3. Collapsed Optional Details Accordion */}
                <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <button
                    type="button"
                    aria-expanded={skuMoreDetailsOpen}
                    onClick={() => setSkuMoreDetailsOpen((v) => !v)}
                    className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold text-brand dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span className="truncate">
                      Optional Details (Brand, Kannada, Barcode, Description)
                    </span>
                    {skuMoreDetailsOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    )}
                  </button>
                  {skuMoreDetailsOpen && (
                    <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-3">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                          <span>Product Name (ಕನ್ನಡ)</span>
                          <input
                            value={skuNameKn}
                            onChange={(e) => setSkuNameKn(e.target.value)}
                            placeholder="ಸಾವಯವ ಬೆಲ್ಲದ ಪುಡಿ"
                            className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                          />
                        </label>
                        <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                          <span>Brand</span>
                          <input
                            value={skuBrand}
                            onChange={(e) => setSkuBrand(e.target.value)}
                            placeholder="e.g. Local Harvest"
                            className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                          />
                        </label>
                        <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                          <span>Subcategory</span>
                          <input
                            value={skuSubcategory}
                            onChange={(e) => setSkuSubcategory(e.target.value)}
                            placeholder="e.g. Sweeteners"
                            className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                          />
                        </label>
                        <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                          <span>Weight / Volume</span>
                          <input
                            value={skuAttrWeight}
                            onChange={(e) => setSkuAttrWeight(e.target.value)}
                            placeholder="500 g"
                            className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                          />
                        </label>
                        <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                          <span>Size / Variant</span>
                          <input
                            value={skuAttrSize}
                            onChange={(e) => setSkuAttrSize(e.target.value)}
                            placeholder="Standard"
                            className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                          />
                        </label>
                        <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                          <span>Seller SKU</span>
                          <input
                            value={skuSellerCode}
                            onChange={(e) => setSkuSellerCode(e.target.value)}
                            placeholder="Auto-generated"
                            className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                          />
                        </label>
                        {showTextileAttributes && (
                          <>
                            <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                              <span>Color / Fragrance</span>
                              <input
                                value={skuAttrColor}
                                onChange={(e) => setSkuAttrColor(e.target.value)}
                                placeholder="Sandal / Herbal"
                                className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                              />
                            </label>
                            <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                              <span>Material / Type</span>
                              <input
                                value={skuAttrMaterial}
                                onChange={(e) => setSkuAttrMaterial(e.target.value)}
                                placeholder="Natural / Liquid"
                                className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                              />
                            </label>
                          </>
                        )}
                      </div>
                      <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                        <span>Barcode / EAN / UPC</span>
                        <input
                          value={skuBarcode}
                          onChange={(e) => setSkuBarcode(e.target.value)}
                          placeholder="890..."
                          className="hd-field min-h-9 w-full min-w-0 px-2.5 text-xs"
                        />
                      </label>
                      <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                        <span>Description</span>
                        <textarea
                          rows={2}
                          value={skuDescription}
                          onChange={(e) => setSkuDescription(e.target.value)}
                          placeholder="Key highlights, origin, or pack contents..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs focus:border-brand dark:focus:border-accent focus:outline-none"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* 4. Sticky Side-by-Side Footer Actions (solid white, pinned flush above bottom dock) */}
                <div className="sticky bottom-[calc(3.4375rem+env(safe-area-inset-bottom))] z-30 -mx-3 -mb-3 flex items-center gap-2 rounded-b-3xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-[0_-8px_20px_-14px_rgba(15,23,42,0.22)] sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
                  <button
                    type="button"
                    disabled={creatingSku}
                    onClick={() => void handleCreateCustomSku(true)}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold whitespace-nowrap text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={creatingSku}
                    onClick={() => void handleCreateCustomSku(false)}
                    className="inline-flex min-h-[42px] flex-[1.4] items-center justify-center rounded-xl bg-brand px-3 text-xs font-bold whitespace-nowrap text-accent shadow-sm hover:bg-brand-hover disabled:opacity-50"
                  >
                    Submit for Review
                  </button>
                </div>
              </div>
            );
          })()}
          <HyloActionLoader
            open={creatingSku}
            message="Submitting new SKU..."
            submessage="Adding to your shelf & queuing for Admin review."
          />
        </div>
      )}

      {/* Edit Item Modal (z-[60] above bottom dock, below z-[70] BrandedSelectionSheet) */}
      {editingItem && typeof document !== 'undefined' && (() => {
        const mrpNum = Number(editMrp);
        const priceNum = Number(editPrice);
        const pctOff =
          Number.isFinite(mrpNum) && Number.isFinite(priceNum) && mrpNum > priceNum && mrpNum > 0
            ? Math.round(((mrpNum - priceNum) / mrpNum) * 100)
            : 0;
        return createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-shelf-item-title"
          className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => {
            if (!savingEdit) setEditingItem(null);
          }}
        >
          <div
            style={modalMaxHeightPx ? { maxHeight: `${modalMaxHeightPx}px` } : undefined}
            className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <HyloShimmerImage
                  src={editImages[0] || editingItem.imageUrl}
                  alt={editNameEn || editingItem.name?.en || 'Product'}
                  className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                  imgClassName="object-contain p-0.5"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-brand dark:text-blue-300">
                    Edit Item
                  </p>
                  <h3 id="edit-shelf-item-title" className="truncate text-sm font-bold text-slate-950 dark:text-slate-50">
                    {editNameEn || editingItem.name?.en}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                aria-label="Close edit dialog"
                onClick={() => setEditingItem(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {editError && (
                <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-bold text-rose-800 dark:text-rose-300">
                  {editError}
                </div>
              )}

              {/* Product Photos (view, remove, replace, add via camera/gallery) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-2.5">
                <ProductImageUploader
                  images={editImages}
                  onChange={setEditImages}
                  maxImages={maxImages}
                  maxSizeMb={maxSizeMb}
                  compactStrip
                  masterFallbackNote={
                    editingItem.masterItemId &&
                    !editingItem.isSellerCreated &&
                    !editingItem.masterItemId.startsWith('custom-')
                      ? tImageSubmissions('masterImageFallbackNote')
                      : undefined
                  }
                />
                <button
                  type="button"
                  onClick={() => {
                    setStudioInitialItem(editingItem);
                    setStudioPolishOpen(true);
                  }}
                  className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-brand/25 bg-surface px-3 text-xs font-semibold text-brand transition hover:bg-surface-subtle dark:border-accent/30 dark:text-accent"
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="[&:lang(kn)]:leading-[1.4]">{tStudio('polishThisPhotoBtn')}</span>
                </button>
              </div>

              {/* Guided 3-Slot Studio Photo Submission (Admin reviewed before live swap) */}
              <SellerImageSubmissionSlots
                key={editingItem.id}
                item={editingItem}
                storeId={store.id}
                onSubmitted={(patch) => {
                  setEditingItem((prev) => (prev ? { ...prev, ...patch, imageSubmissionNote: '' } : prev));
                  setStoreItems((prev) =>
                    prev.map((row) =>
                      row.id === editingItem.id ? { ...row, ...patch, imageSubmissionNote: '' } : row
                    )
                  );
                }}
              />

              {/* AI Bilingual Title Cleanup (US-26) */}
              <TitleCleanupButton
                titleEn={editNameEn}
                titleKn={editNameKn}
                brand={editBrand}
                unit={editUnit}
                categoryName={categories.find((c) => c.id === editCategoryId)?.name?.en}
                onApply={(next) => {
                  setEditNameEn(next.titleEn);
                  setEditNameKn(next.titleKn);
                  if (next.brand) setEditBrand(next.brand);
                  if (next.unit) setEditUnit(next.unit);
                }}
              />

              {/* Name (English & Kannada) */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Product Name (English) *</span>
                  <input
                    value={editNameEn}
                    onChange={(e) => setEditNameEn(e.target.value)}
                    placeholder="Product name"
                    className="hd-field min-h-9 w-full min-w-0 px-2.5 text-sm sm:text-xs"
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Product Name (ಕನ್ನಡ)</span>
                  <input
                    value={editNameKn}
                    onChange={(e) => setEditNameKn(e.target.value)}
                    placeholder="ಕನ್ನಡ ಹೆಸರು"
                    className="hd-field min-h-9 w-full min-w-0 px-2.5 text-sm sm:text-xs"
                  />
                </label>
              </div>

              {/* Category & Unit/Pack Size */}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Category *</span>
                  <BrandedSelectField
                    title="Product category"
                    ariaLabel="Product category"
                    value={editCategoryId}
                    onChange={setEditCategoryId}
                    options={categories.map((category) => ({
                      value: category.id,
                      label: category.name?.en || category.id,
                      searchText: category.id,
                    }))}
                    searchable
                    className="min-h-9 w-full py-1 text-xs"
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Unit / Pack Size *</span>
                  <input
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    placeholder="e.g. 500 g, 1 L"
                    className="hd-field min-h-9 w-full min-w-0 px-2.5 text-sm sm:text-xs"
                  />
                </label>
              </div>

              {/* Brand & Barcode */}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Brand</span>
                  <input
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    placeholder="e.g. Aashirvaad"
                    className="hd-field min-h-9 w-full min-w-0 px-2.5 text-sm sm:text-xs"
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Barcode (EAN / UPC)</span>
                  <input
                    value={editBarcode}
                    onChange={(e) => setEditBarcode(e.target.value)}
                    placeholder="890..."
                    className="hd-field min-h-9 w-full min-w-0 px-2.5 font-mono text-sm sm:text-xs"
                  />
                </label>
              </div>

              {/* MRP, Selling Price, Stock Qty */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span className="truncate">MRP (₹) *</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={editMrp}
                      onChange={(e) => setEditMrp(e.target.value)}
                      className="hd-field min-h-9 w-full min-w-0 px-2 text-sm font-bold sm:text-xs"
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span className="truncate">Price (₹) *</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                      className="hd-field min-h-9 w-full min-w-0 px-2 text-sm font-bold sm:text-xs"
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span className="truncate">Stock Qty *</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={editStock}
                      onChange={(e) => setEditStock(e.target.value)}
                      className="hd-field min-h-9 w-full min-w-0 px-2 text-sm font-bold sm:text-xs"
                    />
                  </label>
                </div>
                {pctOff > 0 && (
                  <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-900/45 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                    {pctOff}% OFF · Save ₹{mrpNum - priceNum}
                  </span>
                )}
              </div>

              {/* Description (English & Kannada) */}
              <div className="space-y-2">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Description (English)</span>
                  <textarea
                    rows={2}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Product highlights, pack contents, or storage tips..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs focus:border-brand dark:focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Description (ಕನ್ನಡ)</span>
                  <textarea
                    rows={2}
                    value={editDescKn}
                    onChange={(e) => setEditDescKn(e.target.value)}
                    placeholder="ಉತ್ಪನ್ನದ ವಿವರಣೆ (ಐಚ್ಛಿಕ)..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs focus:border-brand dark:focus:border-accent focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Sticky Opaque Footer Above Bottom Nav Dock */}
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingItem(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() =>
                  void saveEditModal(
                    editingItem.status === 'DRAFT' ||
                      editingItem.status === 'CHANGES_REQUESTED' ||
                      editingItem.status === 'REJECTED'
                  )
                }
                className="min-h-[42px] flex-[1.4] rounded-xl bg-brand px-4 text-xs font-bold text-accent shadow-sm hover:bg-brand-hover disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>,
        document.body
        );
      })()}

      {/* Bulk CSV Import Sheet */}
      <ActionBottomSheet
        open={csvOpen}
        onClose={() => {
          if (!csvBusy) setCsvOpen(false);
        }}
        busy={csvBusy}
        title={tBillCsv('sheetTitle')}
        subtitle={
          csvSheetMode === 'ai_bill'
            ? tBillCsv('sheetSubtitleAi')
            : 'Format: masterItemId,mrp,sellingPrice,stockQty (one per line)'
        }
        className="sm:max-w-lg"
        footer={
          csvSheetMode === 'direct' ? (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCsvOpen(false)}
                className="min-h-11 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-bold text-ink-secondary hover:bg-surface-subtle"
              >
                Close
              </button>
              <button
                type="button"
                disabled={csvBusy || !csvText.trim()}
                onClick={() => void handleBulkCsvImport()}
                className="min-h-11 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {csvBusy ? 'Importing...' : 'Run Import'}
              </button>
            </div>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCsvOpen(false)}
                className="min-h-11 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-bold text-ink-secondary hover:bg-surface-subtle"
              >
                {tBillCsv('closeBtn')}
              </button>
            </div>
          )
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setCsvSheetMode('ai_bill')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
                csvSheetMode === 'ai_bill'
                  ? 'bg-brand text-white'
                  : 'border border-line bg-surface-subtle text-ink'
              }`}
            >
              {tBillCsv('tabAiBill')}
            </button>
            <button
              type="button"
              onClick={() => setCsvSheetMode('direct')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold transition ${
                csvSheetMode === 'direct'
                  ? 'bg-brand text-white'
                  : 'border border-line bg-surface-subtle text-ink'
              }`}
            >
              {tBillCsv('tabDirectCsv')}
            </button>
          </div>

          {csvSheetMode === 'ai_bill' ? (
            <BillToCsvImporterPanel
              categories={categories}
              storeItems={storeItems}
              masterItems={masterItems}
              onImported={async (count, errs) => {
                setToast(tBillCsv('importedToast', { count }));
                if (errs.length > 0) {
                  setCsvErrors(errs.map((message, idx) => ({ row: idx + 1, message })));
                } else {
                  setCsvErrors([]);
                }
                await loadAll();
                onInventoryChanged?.();
                if (errs.length === 0) setCsvOpen(false);
              }}
            />
          ) : (
            <>
              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={'masterItemId,mrp,sellingPrice,stockQty\nchana-dal-1-kg,110,98,30'}
                className="w-full rounded-xl border border-line bg-surface-subtle p-3 font-mono text-xs text-ink"
              />
              {csvErrors.length > 0 && (
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-danger/30 bg-danger-surface p-2.5 text-xs text-danger">
                  {csvErrors.map((e, i) => (
                    <p key={i}>
                      {e.row > 0 ? `Row ${e.row}: ` : ''}
                      {e.message}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </ActionBottomSheet>
      <StickyBulkActionBar
        selectedCount={selectedShelfIds.length}
        aboveDock
        onClear={() => setSelectedShelfIds([])}
      >
        <StickyButton
          variant="success"
          loading={bulkBusy}
          onClick={() => void handleBulkAvailability(true)}
          className="min-h-11 px-3 py-1.5 text-xs"
        >
          Mark Active
        </StickyButton>
        <StickyButton
          variant="secondary"
          loading={bulkBusy}
          onClick={() => void handleBulkAvailability(false)}
          className="min-h-11 px-3 py-1.5 text-xs"
        >
          Mark Inactive
        </StickyButton>
        <StickyButton
          variant="danger"
          onClick={() => setBulkDeleteModalOpen(true)}
          className="min-h-11 px-3 py-1.5 text-xs"
        >
          Delete
        </StickyButton>
      </StickyBulkActionBar>

      <ConfirmModal
        open={Boolean(removingItemTarget)}
        onClose={() => setRemovingItemTarget(null)}
        onConfirm={confirmRemoveItem}
        renderConfirmControl={({ disabled, busy, onConfirm }) => (
          <HoldToConfirmButton
            onConfirm={onConfirm}
            label={isKn ? 'ತೆಗೆದುಹಾಕಲು ಹಿಡಿದುಕೊಳ್ಳಿ' : 'Hold to remove'}
            holdingLabel={isKn ? 'ತೆಗೆದುಹಾಕಲು ಮುಂದುವರಿಸಿ…' : 'Keep holding to remove…'}
            assistiveConfirmPrompt={isKn ? 'ಈ ಉತ್ಪನ್ನವನ್ನು ತೆಗೆದುಹಾಕಬೇಕೇ?' : 'Remove this product?'}
            ariaLabel={isKn ? 'ಉತ್ಪನ್ನ ಅಳಿಸಲು ಒತ್ತಿ ಹಿಡಿಯಿರಿ' : 'Press and hold to delete product'}
            locale={locale}
            disabled={disabled}
            busy={busy}
          />
        )}
        busy={Boolean(removingItemTarget && busyItemId === removingItemTarget.id)}
        severity="danger"
        title={`Remove "${removingItemTarget?.name?.en || ''}" from your shelf?`}
        entityName={removingItemTarget?.unit}
        description="Customers will no longer see or order this product from your store."
        confirmLabel="Remove Product"
      />

      <ConfirmModal
        open={bulkDeleteModalOpen}
        onClose={() => setBulkDeleteModalOpen(false)}
        onConfirm={async () => {
          await handleBulkDelete();
          setBulkDeleteModalOpen(false);
        }}
        renderConfirmControl={({ disabled, busy, onConfirm }) => (
          <HoldToConfirmButton
            onConfirm={onConfirm}
            label={isKn ? 'ಅಳಿಸಲು ಹಿಡಿದುಕೊಳ್ಳಿ' : 'Hold to delete'}
            holdingLabel={isKn ? 'ಅಳಿಸಲು ಮುಂದುವರಿಸಿ…' : 'Keep holding to delete…'}
            assistiveConfirmPrompt={isKn ? 'ಆಯ್ದ ಉತ್ಪನ್ನಗಳನ್ನು ಅಳಿಸಬೇಕೇ?' : 'Delete selected products?'}
            ariaLabel={isKn ? 'ಆಯ್ದ ಉತ್ಪನ್ನಗಳನ್ನು ಅಳಿಸಲು ಒತ್ತಿ ಹಿಡಿಯಿರಿ' : 'Press and hold to delete selected products'}
            locale={locale}
            disabled={disabled}
            busy={busy}
          />
        )}
        busy={bulkBusy}
        severity="danger"
        title={`Remove ${selectedShelfIds.length} products from your shelf?`}
        description="All selected products will be deleted from your store inventory."
        affectedItems={storeItems
          .filter((i) => selectedShelfIds.includes(i.id))
          .map((i) => `${i.name?.en || i.id} (${i.unit})`)}
        confirmLabel={`Remove ${selectedShelfIds.length} Products`}
      />
      {scannerOpen && (
        <BarcodeScannerModal
          onClose={() => setScannerOpen(false)}
          onResolved={handleBarcodeResolved}
        />
      )}

      {scannedMasterMatch && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="scanned-master-review-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingScannedMaster) {
              setScannedMasterMatch(null);
            }
          }}
          className="fixed inset-0 z-[70] flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
        >
          <form
            onSubmit={handleSubmitScannedMaster}
            style={modalMaxHeightPx ? { maxHeight: `${modalMaxHeightPx}px` } : undefined}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-canvas dark:bg-slate-950 shadow-lg sm:max-w-md sm:rounded-3xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="min-w-0">
                <h3
                  id="scanned-master-review-title"
                  className="truncate text-sm font-bold text-brand dark:text-blue-300"
                >
                  {tBarcode('masterMatchTitle')}
                </h3>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{tBarcode('masterMatchSubtitle')}</p>
              </div>
              <button
                type="button"
                disabled={savingScannedMaster}
                onClick={() => setScannedMasterMatch(null)}
                aria-label="Close"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {/* Read-only Master Summary */}
              <div className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <HyloShimmerImage
                  src={scannedMasterMatch.masterItem.imageUrl}
                  alt={scannedMasterMatch.masterItem.nameEn}
                  className="h-16 w-16 shrink-0 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                  imgClassName="object-contain p-1"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-50">
                    {scannedMasterMatch.masterItem.nameEn}
                  </p>
                  {scannedMasterMatch.masterItem.nameKn &&
                    scannedMasterMatch.masterItem.nameKn !== scannedMasterMatch.masterItem.nameEn && (
                      <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        {scannedMasterMatch.masterItem.nameKn}
                      </p>
                    )}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {scannedMasterMatch.masterItem.brand && (
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {scannedMasterMatch.masterItem.brand}
                      </span>
                    )}
                    {scannedMasterMatch.masterItem.unit && (
                      <span>· {scannedMasterMatch.masterItem.unit}</span>
                    )}
                    <span className="font-mono text-xs">· #{scannedMasterMatch.barcode}</span>
                  </div>
                  {scannedMasterMatch.masterItem.mrp > 0 && (
                    <p className="pt-0.5 text-xs font-bold tabular-nums text-brand dark:text-blue-300">
                      {tBarcode('mrpLabel')}: ₹{scannedMasterMatch.masterItem.mrp}
                    </p>
                  )}
                </div>
              </div>

              {addedMasterIds.has(scannedMasterMatch.masterItem.id) ? (
                <div className="space-y-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
                  <p className="font-bold">{tBarcode('masterAlreadyOnShelf')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setShelfSearch(scannedMasterMatch.masterItem.nameEn);
                      setScannedMasterMatch(null);
                      setSubTab('shelf');
                    }}
                    className="inline-flex min-h-10 items-center justify-center rounded-xl bg-brand px-4 text-xs font-bold text-accent"
                  >
                    {tBarcode('viewOnShelf')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {tBarcode('sellingPriceLabel')} *
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      max={
                        scannedMasterMatch.masterItem.mrp > 0
                          ? scannedMasterMatch.masterItem.mrp
                          : undefined
                      }
                      required
                      value={scannedSellingPrice}
                      onChange={(e) => {
                        setScannedMasterError(null);
                        setScannedSellingPrice(e.target.value);
                      }}
                      className="hd-field mt-1 min-h-11 w-full px-3 text-sm font-bold"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {tBarcode('stockQtyLabel')} *
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      required
                      value={scannedStockQty}
                      onChange={(e) => {
                        setScannedMasterError(null);
                        setScannedStockQty(e.target.value);
                      }}
                      className="hd-field mt-1 min-h-11 w-full px-3 text-sm font-bold"
                    />
                  </label>
                </div>
              )}

              {scannedMasterError && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-300"
                >
                  {scannedMasterError}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={savingScannedMaster}
                onClick={() => {
                  setScannedMasterMatch(null);
                  setScannerOpen(true);
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {tBarcode('rescanButton')}
              </button>
              {!addedMasterIds.has(scannedMasterMatch.masterItem.id) && (
                <button
                  type="submit"
                  disabled={savingScannedMaster}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 text-xs font-bold text-accent hover:bg-brand-hover disabled:opacity-50"
                >
                  {savingScannedMaster ? tBarcode('addingToShelf') : tBarcode('addToShelfButton')}
                </button>
              )}
            </div>
          </form>
        </div>,
        document.body
      )}

      {posterModalOpen && (
        <OfferPosterModal
          open={posterModalOpen}
          onClose={() => setPosterModalOpen(false)}
          store={store}
          items={storeItems}
        />
      )}

      {basketModalOpen && (
        <SellerBasketTemplatesModal
          open={basketModalOpen}
          onClose={() => setBasketModalOpen(false)}
          store={store}
          items={storeItems}
        />
      )}

      {studioPolishOpen && (
        <StudioPolishModal
          open={studioPolishOpen}
          onClose={() => {
            setStudioPolishOpen(false);
            setStudioInitialItem(null);
          }}
          items={storeItems}
          initialItem={studioInitialItem}
          onItemApplied={(storeItemId, imageUrl, images) => {
            setStoreItems((prev) =>
              prev.map((row) =>
                row.id === storeItemId
                  ? { ...row, imageUrl, images, hasVerifiedImage: true }
                  : row
              )
            );
            setEditingItem((prev) =>
              prev && prev.id === storeItemId
                ? { ...prev, imageUrl, images, hasVerifiedImage: true }
                : prev
            );
            if (editingItem?.id === storeItemId) {
              setEditImages(images);
            }
          }}
        />
      )}
    </StickyContainer>
  );
}
