'use client';

import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { ProductListSkeleton } from '@/components/common/HyloSkeletons';
import { StickyBar, StickyButton } from '@/components/common/StickyActionSystem';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { AdminListPaginator, type AdminPageSize } from '@/components/admin/AdminListPaginator';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createAdminData,
  deleteAdminData,
  listAdminData,
  listAdminDataPage,
  updateAdminData,
} from '@/lib/api/admin-client';

type PageSize = AdminPageSize;

interface CategoryOption {
  id: string;
  en: string;
  kn: string;
}

interface MasterItemRecord {
  id: string;
  name?: { en?: string; kn?: string };
  nameEn?: string;
  nameKn?: string;
  brand?: string;
  barcode?: string;
  packSize?: string;
  unit?: string;
  variantGroupId?: string;
  variantLabel?: { en?: string; kn?: string };
  mrp?: number;
  price?: number;
  categoryId?: string;
  imageUrl?: string;
  searchTokens?: string[];
}

function normalizeBarcodeDigits(raw: string): string {
  return raw.replace(/\D/g, '').trim();
}

interface Props {
  onDataChanged?: () => void;
}

async function fetchMasterCatalog(opts?: { cursor?: string | null; categoryId?: string }) {
  const [page, rawCategories] = await Promise.all([
    listAdminDataPage<MasterItemRecord>('master_items', {
      limit: 50,
      cursor: opts?.cursor,
      categoryId: opts?.categoryId,
    }),
    listAdminData<CategoryOption & { sortOrder?: number; name?: { en?: string; kn?: string } }>('categories'),
  ]);
  const categories = rawCategories
    .map((category) => ({
      id: category.id,
      en: category.name?.en || category.id,
      kn: category.name?.kn || '',
      sortOrder: Number(category.sortOrder ?? 999),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ id, en, kn }) => ({ id, en, kn }));
  return { categories, items: page.items, nextCursor: page.nextCursor, hasMore: page.hasMore };
}

function getCategoryCount(counts: Record<string, number>, id: string) {
  return counts[id] || 0;
}

export function MasterItemManager({ onDataChanged }: Props) {
  const [items, setItems] = useState<MasterItemRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Search, category filter & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Add new SKU form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newEn, setNewEn] = useState('');
  const [newKn, setNewKn] = useState('');
  const [newPack, setNewPack] = useState('');
  const [newVariantGroup, setNewVariantGroup] = useState('');
  const [newVariantLabelEn, setNewVariantLabelEn] = useState('');
  const [newVariantLabelKn, setNewVariantLabelKn] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newCatId, setNewCatId] = useState('');
  const [savingNew, setSavingNew] = useState(false);
  const [newBrand, setNewBrand] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newSystemSku, setNewSystemSku] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newImages, setNewImages] = useState<string[]>([]);
  const [editBrand, setEditBrand] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editImages, setEditImages] = useState<string[]>([]);

  // Inline edit & delete confirmation
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editKn, setEditKn] = useState('');
  const [editPack, setEditPack] = useState('');
  const [editVariantGroup, setEditVariantGroup] = useState('');
  const [editVariantLabelEn, setEditVariantLabelEn] = useState('');
  const [editVariantLabelKn, setEditVariantLabelKn] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [deletingTarget, setDeletingTarget] = useState<MasterItemRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { maxHeightPx: editModalMaxHeight } = useVisualViewportHeight(Boolean(editingId) || showAddForm, 16);

  useEffect(() => {
    if (!editingId && !showAddForm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[data-hylo-selection-sheet="true"]')) return;
      e.preventDefault();
      if (editingId) setEditingId(null);
      else setShowAddForm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingId, showAddForm]);

  const applyCatalog = (result: Awaited<ReturnType<typeof fetchMasterCatalog>>, append = false) => {
    setCategories(result.categories);
    setItems((prev) => {
      if (!append) return result.items;
      const seen = new Set(prev.map((p) => p.id));
      return [...prev, ...result.items.filter((i) => !seen.has(i.id))];
    });
    setNextCursor(result.nextCursor);
    setHasMore(result.hasMore);
    setNewCatId((current) => current || result.categories[0]?.id || '');
  };

  const loadMoreCatalog = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await fetchMasterCatalog({ cursor: nextCursor, categoryId: selectedCategory });
      applyCatalog(result, true);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not load more SKUs.');
    } finally {
      setLoadingMore(false);
    }
  };

  const loadCatalog = async () => {
    try {
      setLoading(true);
      applyCatalog(await fetchMasterCatalog());
      setErrorMsg(null);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not load master catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void fetchMasterCatalog()
      .then((result) => {
        if (active) {
          applyCatalog(result);
          setErrorMsg(null);
        }
      })
      .catch((error: unknown) => {
        if (active) setErrorMsg(error instanceof Error ? error.message : 'Could not load master catalog.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const categoryMap = useMemo(() => {
    const map: Record<string, CategoryOption> = {};
    for (const c of categories) map[c.id] = c;
    return map;
  }, [categories]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      const cid = item.categoryId || 'uncategorized';
      counts[cid] = (counts[cid] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (!q) return true;
      const en = (item.name?.en || item.nameEn || '').toLowerCase();
      const kn = (item.name?.kn || item.nameKn || '').toLowerCase();
      const barcode = (item.barcode || '').toLowerCase();
      const tokens = (item.searchTokens || []).join(' ').toLowerCase();
      return en.includes(q) || kn.includes(q) || barcode.includes(q) || tokens.includes(q);
    });
  }, [items, selectedCategory, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedItems = filteredItems.slice(startIndex, startIndex + pageSize);

  const handleAddSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEn.trim()) return;
    setSavingNew(true);
    setToast(null);
    try {
      const enVal = newEn.trim();
      const knVal = newKn.trim() || enVal;
      const packVal = newPack.trim() || '1 unit';
      const priceVal = Math.max(0, Number(newPrice) || 0);
      const cleanBarcode = normalizeBarcodeDigits(newBarcode);
      const tokens = `${enVal} ${knVal} ${packVal} ${newBrand} ${cleanBarcode}`
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

      await createAdminData('master_items', {
        name: { en: enVal, kn: knVal },
        packSize: packVal,
        unit: packVal,
        ...(newBrand.trim() ? { brand: newBrand.trim() } : {}),
        ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
        ...(newSystemSku.trim() ? { systemSku: newSystemSku.trim() } : {}),
        ...(newDescription.trim() ? { description: newDescription.trim() } : {}),
        ...(newImages.length > 0 ? { imageUrl: newImages[0], images: newImages } : {}),
        ...(newVariantGroup.trim() ? { variantGroupId: newVariantGroup.trim() } : {}),
        ...(newVariantLabelEn.trim() || newVariantLabelKn.trim()
          ? {
              variantLabel: {
                en: newVariantLabelEn.trim() || packVal,
                kn: newVariantLabelKn.trim() || newVariantLabelEn.trim() || packVal,
              },
            }
          : {}),
        mrp: priceVal,
        price: priceVal,
        categoryId: newCatId || categories[0]?.id || 'groceries-kirana',
        searchTokens: tokens,
        isActive: true,
        updatedAt: new Date().toISOString(),
      });

      setNewEn('');
      setNewKn('');
      setNewPack('');
      setNewBrand('');
      setNewBarcode('');
      setNewSystemSku('');
      setNewDescription('');
      setNewImages([]);
      setNewVariantGroup('');
      setNewVariantLabelEn('');
      setNewVariantLabelKn('');
      setNewPrice('');
      setShowAddForm(false);
      setToast(`Added "${enVal}" to Master Library.`);
      await loadCatalog();
      onDataChanged?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not add this SKU.');
    } finally {
      setSavingNew(false);
    }
  };

  const startEditing = (item: MasterItemRecord) => {
    setDeletingTarget(null);
    setEditingId(item.id);
    setEditEn(item.name?.en || item.nameEn || '');
    setEditKn(item.name?.kn || item.nameKn || '');
    setEditPack(item.packSize || item.unit || '');
    setEditVariantGroup(item.variantGroupId || '');
    setEditVariantLabelEn(item.variantLabel?.en || '');
    setEditVariantLabelKn(item.variantLabel?.kn || '');
    setEditPrice(String(item.mrp ?? item.price ?? 0));
    setEditCatId(item.categoryId || categories[0]?.id || '');
    const ext = item as unknown as {
      brand?: string;
      barcode?: string;
      images?: string[];
    };
    setEditBrand(ext.brand || '');
    setEditBarcode(ext.barcode || '');
    setEditImages(
      Array.isArray(ext.images) && ext.images.length > 0
        ? ext.images
        : item.imageUrl
          ? [item.imageUrl]
          : []
    );
  };

  const handleSaveEdit = async (id: string) => {
    setBusyId(id);
    try {
      const priceVal = Math.max(0, Number(editPrice) || 0);
      await updateAdminData('master_items', id, {
        name: { en: editEn.trim(), kn: editKn.trim() || editEn.trim() },
        packSize: editPack.trim(),
        unit: editPack.trim(),
        brand: editBrand.trim(),
        barcode: normalizeBarcodeDigits(editBarcode),
        ...(editImages.length > 0 ? { imageUrl: editImages[0], images: editImages } : {}),
        variantGroupId: editVariantGroup.trim(),
        variantLabel:
          editVariantLabelEn.trim() || editVariantLabelKn.trim()
            ? {
                en: editVariantLabelEn.trim() || editPack.trim(),
                kn: editVariantLabelKn.trim() || editVariantLabelEn.trim() || editPack.trim(),
              }
            : null,
        mrp: priceVal,
        price: priceVal,
        categoryId: editCatId,
        updatedAt: new Date().toISOString(),
      });
      setEditingId(null);
      setToast('SKU updated.');
      await loadCatalog();
      onDataChanged?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update this SKU.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (item: MasterItemRecord, reason?: string) => {
    setBusyId(item.id);
    try {
      const res = await deleteAdminData('master_items', item.id, reason);
      setDeletingTarget(null);
      setToast(
        `Moved "${item.name?.en || item.nameEn || item.id}" to Trash (${res.linkedCount ?? 0} linked listing(s) preserved).`
      );
      await loadCatalog();
      onDataChanged?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not remove this SKU.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {/* Persistent Sticky Action Strip: Search, Export, Add SKU */}
      <StickyBar position="inline-top" ariaLabel="Master catalogue tools">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => {
                setCurrentPage(1);
                setSearchQuery(e.target.value);
              }}
              placeholder="Search items in English or Kannada (ನಂದಿನಿ, ಅಕ್ಕಿ)..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-2 pr-3 pl-10 text-xs text-slate-900 dark:text-slate-100 shadow-2xs focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              const rows = [
                ['id', 'name_en', 'name_kn', 'brand', 'barcode', 'pack', 'mrp', 'categoryId'],
                ...filteredItems.map((it) => {
                  const ext = it as unknown as { brand?: string; barcode?: string };
                  return [
                    it.id,
                    it.name?.en || it.nameEn || '',
                    it.name?.kn || it.nameKn || '',
                    ext.brand || '',
                    ext.barcode || '',
                    it.packSize || it.unit || '',
                    String(it.mrp ?? it.price ?? 0),
                    it.categoryId || '',
                  ];
                }),
              ];
              const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'hylodirect-master-catalogue.csv';
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Export CSV
          </button>

          <StickyButton
            variant="primary"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="min-h-10 px-3.5 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>{showAddForm ? 'Close Form' : 'Add Master SKU'}</span>
          </StickyButton>
        </div>
      </StickyBar>

      {/* Add New Master SKU Portal Modal (matches Edit Master SKU modal, above bottom dock) */}
      {showAddForm && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-master-sku-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingNew) setShowAddForm(false);
          }}
          className="fixed inset-0 z-[65] flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
        >
          <form
            onSubmit={handleAddSku}
            style={editModalMaxHeight ? { maxHeight: `${editModalMaxHeight}px` } : undefined}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl sm:max-w-lg sm:rounded-3xl"
          >
            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="min-w-0">
                <h3 id="add-master-sku-title" className="truncate text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  Add New Master SKU
                </h3>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">Creates a shared catalog entry for sellers</p>
              </div>
              <button
                type="button"
                disabled={savingNew}
                onClick={() => setShowAddForm(false)}
                aria-label="Close add SKU modal"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Labelled Form Body */}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
              {((newEn.trim().length >= 3 &&
                items.some((it) =>
                  (it.name?.en || it.nameEn || '').toLowerCase().includes(newEn.trim().toLowerCase())
                )) ||
                (newBarcode.trim() &&
                  items.some(
                    (it) =>
                      ((it as unknown as { barcode?: string }).barcode || '').toLowerCase() ===
                      newBarcode.trim().toLowerCase()
                  ))) && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  Possible duplicate detected in Master Catalogue — verify before saving.
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <div>
                  <label htmlFor="add-sku-name-en" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Name (EN) *
                  </label>
                  <input
                    id="add-sku-name-en"
                    required
                    value={newEn}
                    onChange={(e) => setNewEn(e.target.value)}
                    placeholder="e.g. Nandini Full Cream Milk"
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="add-sku-name-kn" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Name (KN)
                  </label>
                  <input
                    id="add-sku-name-kn"
                    value={newKn}
                    onChange={(e) => setNewKn(e.target.value)}
                    placeholder="e.g. ನಂದಿನಿ ಹಾಲು"
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="add-sku-pack" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Pack Size
                    </label>
                    <input
                      id="add-sku-pack"
                      value={newPack}
                      onChange={(e) => setNewPack(e.target.value)}
                      placeholder="e.g. 500 ml, 1 kg"
                      className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-sku-mrp" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      MRP (₹)
                    </label>
                    <input
                      id="add-sku-mrp"
                      type="number"
                      min={0}
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      placeholder="0"
                      className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="add-sku-brand" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Brand
                    </label>
                    <input
                      id="add-sku-brand"
                      value={newBrand}
                      onChange={(e) => setNewBrand(e.target.value)}
                      placeholder="e.g. Nandini"
                      className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-sku-barcode" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Barcode (Optional)
                    </label>
                    <input
                      id="add-sku-barcode"
                      inputMode="numeric"
                      value={newBarcode}
                      onChange={(e) => setNewBarcode(normalizeBarcodeDigits(e.target.value))}
                      placeholder="e.g. 8901058851434"
                      className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Category
                    </label>
                    <BrandedSelectField
                      value={newCatId}
                      onChange={setNewCatId}
                      title="Choose product category"
                      placeholder="Select category"
                      searchable
                      options={categories.map((category) => ({
                        value: category.id,
                        label: `${category.en}${category.kn ? ` (${category.kn})` : ''}`,
                        searchText: category.id,
                      }))}
                      className="h-[38px] min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-sku-variant-group" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Variant Group
                    </label>
                    <input
                      id="add-sku-variant-group"
                      value={newVariantGroup}
                      onChange={(e) => setNewVariantGroup(e.target.value)}
                      placeholder="e.g. nandini-milk"
                      className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <div>
                  <label htmlFor="add-sku-vlabel-en" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Variant Label (EN)
                  </label>
                  <input
                    id="add-sku-vlabel-en"
                    value={newVariantLabelEn}
                    onChange={(e) => setNewVariantLabelEn(e.target.value)}
                    placeholder="e.g. 500 ml"
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="add-sku-vlabel-kn" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Variant Label (KN)
                  </label>
                  <input
                    id="add-sku-vlabel-kn"
                    value={newVariantLabelKn}
                    onChange={(e) => setNewVariantLabelKn(e.target.value)}
                    placeholder="e.g. 500 ಮಿ.ಲೀ"
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="add-sku-code" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    SKU Code (Optional)
                  </label>
                  <input
                    id="add-sku-code"
                    value={newSystemSku}
                    onChange={(e) => setNewSystemSku(e.target.value)}
                    placeholder="e.g. HYLO-MILK-500"
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="add-sku-desc" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Description (Optional)
                  </label>
                  <input
                    id="add-sku-desc"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Short note"
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <ProductImageUploader
                  images={newImages}
                  onChange={setNewImages}
                  maxImages={3}
                  compactStrip
                  label="Photos"
                />
              </div>
            </div>

            {/* Solid Opaque Sticky Footer */}
            <div className="sticky bottom-0 z-10 flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={savingNew}
                onClick={() => setShowAddForm(false)}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingNew || !newEn.trim()}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{savingNew ? 'Saving...' : 'Save SKU'}</span>
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Horizontally Scrollable Category Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => {
            setCurrentPage(1);
            setSelectedCategory('all');
          }}
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
            selectedCategory === 'all'
              ? 'bg-[#1E3A8A] text-white'
              : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          All ({items.length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setCurrentPage(1);
              setSelectedCategory(cat.id);
            }}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              selectedCategory === cat.id
                ? 'bg-[#1E3A8A] text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {cat.en} ({getCategoryCount(categoryCounts, cat.id)})
          </button>
        ))}
      </div>

      {/* Page Size Selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 text-xs shadow-2xs">
          <span className="px-1.5 font-semibold text-slate-500 dark:text-slate-400">Show:</span>
          {([10, 20, 50] as PageSize[]).map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => {
                setCurrentPage(1);
                setPageSize(size);
              }}
              className={`min-w-[30px] rounded-lg px-2 py-1 font-bold tabular-nums transition ${
                pageSize === size
                  ? 'bg-[#1E3A8A] text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {size}
            </button>
          ))}
        </div>

        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {filteredItems.length} matching SKUs
        </span>
      </div>

      {/* Bilingual SKU List in Bounded Scrollable Container */}
      {loading ? (
        <ProductListSkeleton count={5} />
      ) : errorMsg ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void loadCatalog()}
            className="rounded-lg bg-white dark:bg-slate-900 px-3 py-1.5 font-bold text-rose-700 dark:text-rose-300 shadow-xs"
          >
            Retry
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No SKUs match your search.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="min-h-[240px] max-h-[calc(100dvh-20rem)] flex-1 space-y-2 overflow-y-auto touch-pan-y pr-0.5">
            {paginatedItems.map((item) => {
              const isBusy = busyId === item.id;
              const enName = item.name?.en || item.nameEn || item.id;
              const knName = item.name?.kn || item.nameKn || '';
              const pack = item.packSize || item.unit || '—';
              const price = item.mrp ?? item.price;
              const cat = item.categoryId ? categoryMap[item.categoryId] : undefined;

              return (
                <div
                  key={item.id}
                  className="space-y-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs"
                >
                  {/* Row 1: Thumbnail + Title + Inline Edit / Delete Icon Actions */}
                  <div className="flex min-w-0 items-center gap-2.5">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt={enName}
                        className="h-11 w-11 shrink-0 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 object-contain p-1"
                      />
                    ) : (
                      <div
                        aria-label="No product image"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-[#1E3A8A]/70 dark:text-blue-300"
                      >
                        <Package className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold leading-snug text-slate-900 dark:text-slate-100">
                        {enName}
                      </p>
                      {knName && knName !== enName && (
                        <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                          {knName}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEditing(item)}
                        aria-label={`Edit ${enName}`}
                        title="Edit SKU"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeletingTarget(item)}
                        aria-label={`Delete ${enName}`}
                        title="Delete SKU"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-slate-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/35 disabled:opacity-45"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Short Full-Width Metadata */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[54px] text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{pack}</span>
                    {cat && (
                      <span className="truncate">· {cat.en}</span>
                    )}
                    {typeof price === 'number' && price > 0 && (
                      <span className="font-bold text-slate-800 dark:text-slate-200">· ₹{price}</span>
                    )}
                    {item.barcode && (
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">· #{item.barcode}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Labelled Edit Master SKU Modal / Bottom Sheet (portaled above bottom dock) */}
          {editingId && typeof document !== 'undefined' && createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-master-sku-title"
              onClick={(e) => {
                if (e.target === e.currentTarget && busyId !== editingId) setEditingId(null);
              }}
              className="fixed inset-0 z-[65] flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
            >
              <div
                style={editModalMaxHeight ? { maxHeight: `${editModalMaxHeight}px` } : undefined}
                className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl sm:max-w-lg sm:rounded-3xl"
              >
                {/* Modal Header */}
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
                  <div className="min-w-0">
                    <h3 id="edit-master-sku-title" className="truncate text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
                      Edit Master SKU
                    </h3>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{editEn || editingId}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === editingId}
                    onClick={() => setEditingId(null)}
                    aria-label="Close edit SKU modal"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Scrollable Labelled Form Body */}
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
                  <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                    <div>
                      <label htmlFor="edit-sku-name-en" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Name (EN) *
                      </label>
                      <input
                        id="edit-sku-name-en"
                        value={editEn}
                        onChange={(e) => setEditEn(e.target.value)}
                        placeholder="e.g. Nandini Full Cream Milk"
                        className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-name-kn" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Name (KN)
                      </label>
                      <input
                        id="edit-sku-name-kn"
                        value={editKn}
                        onChange={(e) => setEditKn(e.target.value)}
                        placeholder="e.g. ನಂದಿನಿ ಹಾಲು"
                        className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="edit-sku-pack" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                          Pack Size
                        </label>
                        <input
                          id="edit-sku-pack"
                          value={editPack}
                          onChange={(e) => setEditPack(e.target.value)}
                          placeholder="e.g. 500 ml, 1 kg"
                          className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="edit-sku-mrp" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                          MRP (₹)
                        </label>
                        <input
                          id="edit-sku-mrp"
                          type="number"
                          min={0}
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          placeholder="0"
                          className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="edit-sku-brand" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                          Brand
                        </label>
                        <input
                          id="edit-sku-brand"
                          value={editBrand}
                          onChange={(e) => setEditBrand(e.target.value)}
                          placeholder="e.g. Nandini"
                          className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                          Category
                        </label>
                        <BrandedSelectField
                          value={editCatId}
                          onChange={setEditCatId}
                          title="Choose product category"
                          placeholder="Select category"
                          searchable
                          options={categories.map((category) => ({
                            value: category.id,
                            label: `${category.en}${category.kn ? ` (${category.kn})` : ''}`,
                            searchText: category.id,
                          }))}
                          className="h-[38px] min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="edit-sku-variant-group" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                          Variant Group
                        </label>
                        <input
                          id="edit-sku-variant-group"
                          value={editVariantGroup}
                          onChange={(e) => setEditVariantGroup(e.target.value)}
                          placeholder="e.g. nandini-milk"
                          className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="edit-sku-barcode" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                          Barcode (Optional)
                        </label>
                        <input
                          id="edit-sku-barcode"
                          inputMode="numeric"
                          value={editBarcode}
                          onChange={(e) => setEditBarcode(normalizeBarcodeDigits(e.target.value))}
                          placeholder="e.g. 8901058851434"
                          className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                    <div>
                      <label htmlFor="edit-sku-vlabel-en" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Variant Label (EN)
                      </label>
                      <input
                        id="edit-sku-vlabel-en"
                        value={editVariantLabelEn}
                        onChange={(e) => setEditVariantLabelEn(e.target.value)}
                        placeholder="e.g. 500 ml"
                        className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-vlabel-kn" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Variant Label (KN)
                      </label>
                      <input
                        id="edit-sku-vlabel-kn"
                        value={editVariantLabelKn}
                        onChange={(e) => setEditVariantLabelKn(e.target.value)}
                        placeholder="e.g. 500 ಮಿ.ಲೀ"
                        className="min-h-[38px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                    <ProductImageUploader
                      images={editImages}
                      onChange={setEditImages}
                      maxImages={3}
                      compactStrip
                      label="Photos"
                    />
                  </div>
                </div>

                {/* Solid Opaque Sticky Footer */}
                <div className="sticky bottom-0 z-10 flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    disabled={busyId === editingId}
                    onClick={() => setEditingId(null)}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyId === editingId || !editEn.trim()}
                    onClick={() => void handleSaveEdit(editingId)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>{busyId === editingId ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

          <ConfirmModal
            open={Boolean(deletingTarget)}
            onClose={() => setDeletingTarget(null)}
            onConfirm={(extra) => {
              if (deletingTarget) return handleConfirmDelete(deletingTarget, extra?.reason);
            }}
            busy={Boolean(deletingTarget && busyId === deletingTarget.id)}
            severity="danger"
            title={`Move "${deletingTarget?.name?.en || deletingTarget?.nameEn || ''}" to Trash?`}
            entityName={deletingTarget?.packSize || deletingTarget?.unit || deletingTarget?.id}
            description="Soft-deleting removes this Master SKU from seller catalog selection while keeping all historical orders intact."
            recoveryHint="Recoverable from Admin Trash within your retention window."
            showReasonInput
            confirmLabel="Move to Trash"
          />

          {/* Unified Pagination Footer */}
          <AdminListPaginator
            totalFiltered={filteredItems.length}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setCurrentPage(1);
              setPageSize(size);
            }}
            currentPage={safePage}
            onPageChange={setCurrentPage}
            itemLabel="SKUs"
            hasMoreServer={hasMore && Boolean(nextCursor)}
            loadingMore={loadingMore}
            onLoadMoreServer={() => void loadMoreCatalog()}
          />
        </div>
      )}
    </div>
  );
}
