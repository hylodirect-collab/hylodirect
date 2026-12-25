'use client';

import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { ProductListSkeleton } from '@/components/common/HyloSkeletons';
import { StickyBar, StickyButton } from '@/components/common/StickyActionSystem';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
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

type PageSize = 10 | 20 | 50;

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

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  if (current > 3) pages.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let i = start; i <= end; i++) pages.push(i);
  if (current < total - 2) pages.push('ellipsis');
  pages.push(total);
  return pages;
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
  const { maxHeightPx: editModalMaxHeight } = useVisualViewportHeight(Boolean(editingId), 16);

  useEffect(() => {
    if (!editingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[data-hylo-selection-sheet="true"]')) return;
      e.preventDefault();
      setEditingId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingId]);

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
      const tokens = (item.searchTokens || []).join(' ').toLowerCase();
      return en.includes(q) || kn.includes(q) || tokens.includes(q);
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
      const tokens = `${enVal} ${knVal} ${packVal} ${newBrand} ${newBarcode}`
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

      await createAdminData('master_items', {
        name: { en: enVal, kn: knVal },
        packSize: packVal,
        unit: packVal,
        ...(newBrand.trim() ? { brand: newBrand.trim() } : {}),
        ...(newBarcode.trim() ? { barcode: newBarcode.trim() } : {}),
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
        barcode: editBarcode.trim(),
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
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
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
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-10 text-xs text-slate-900 shadow-2xs focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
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
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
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

      {/* Expandable Add New SKU Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSku}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
        >
          <div className="h-1 w-full bg-[#F59E0B]" />
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add New Master SKU</h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                required
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                placeholder="English Name (e.g. Nandini Full Cream Milk)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newKn}
                onChange={(e) => setNewKn(e.target.value)}
                placeholder="Kannada Name (e.g. ನಂದಿನಿ ಹಾಲು)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newPack}
                onChange={(e) => setNewPack(e.target.value)}
                placeholder="Pack Size (e.g. 500ml, 1kg)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newVariantGroup}
                onChange={(e) => setNewVariantGroup(e.target.value)}
                placeholder="Variant group ID (e.g. nandini-milk)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newVariantLabelEn}
                onChange={(e) => setNewVariantLabelEn(e.target.value)}
                placeholder="Variant label in English (e.g. 500 ml)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newVariantLabelKn}
                onChange={(e) => setNewVariantLabelKn(e.target.value)}
                placeholder="Variant label in Kannada"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="MRP / Default Price (₹)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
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
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
              />
              <input
                value={newBrand}
                onChange={(e) => setNewBrand(e.target.value)}
                placeholder="Brand (optional, e.g. Nandini)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newBarcode}
                onChange={(e) => setNewBarcode(e.target.value)}
                placeholder="Barcode / EAN (optional)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newSystemSku}
                onChange={(e) => setNewSystemSku(e.target.value)}
                placeholder="Canonical SKU Code (optional)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Short description (optional)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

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
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs font-semibold text-amber-800">
                Possible duplicate detected in Master Catalogue — verify before creating a duplicate SKU.
              </div>
            )}

            <ProductImageUploader
              images={newImages}
              onChange={setNewImages}
              maxImages={3}
              label="Master Product Images"
              helperText="Optimized WebP stored in HyloDirect self-hosted media assets."
            />
            <button
              type="submit"
              disabled={savingNew}
              className="w-full rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-bold text-[#F59E0B] disabled:opacity-50"
            >
              {savingNew ? 'Saving SKU...' : 'Save SKU to Master Library'}
            </button>
          </div>
        </form>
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
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {cat.en} ({categoryCounts[cat.id] || 0})
          </button>
        ))}
      </div>

      {/* Page Size Selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5 text-xs shadow-2xs">
          <span className="px-1.5 font-semibold text-slate-500">Show:</span>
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
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {size}
            </button>
          ))}
        </div>

        <span className="text-xs font-medium text-slate-500 tabular-nums">
          {filteredItems.length} matching SKUs
        </span>
      </div>

      {/* Bilingual SKU List */}
      {loading ? (
        <ProductListSkeleton count={5} />
      ) : errorMsg ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs font-semibold text-rose-700">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void loadCatalog()}
            className="rounded-lg bg-white px-3 py-1.5 font-bold text-rose-700 shadow-xs"
          >
            Retry
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No SKUs match your search.
        </div>
      ) : (
        <>
          <div className="space-y-2">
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
                  className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs"
                >
                  {/* Row 1: Thumbnail + Title + Inline Edit / Delete Icon Actions */}
                  <div className="flex min-w-0 items-center gap-2.5">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt={enName}
                        className="h-11 w-11 shrink-0 rounded-xl border border-slate-100 bg-slate-50 object-contain p-1"
                      />
                    ) : (
                      <div
                        aria-label="No product image"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50/70 text-[#1E3A8A]/70"
                      >
                        <Package className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold leading-snug text-slate-900">
                        {enName}
                      </p>
                      {knName && knName !== enName && (
                        <p className="truncate text-xs font-medium text-slate-500">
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
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#1E3A8A] hover:bg-slate-50 disabled:opacity-45"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeletingTarget(item)}
                        aria-label={`Delete ${enName}`}
                        title="Delete SKU"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-45"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Short Full-Width Metadata */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[54px] text-xs text-slate-500 tabular-nums">
                    <span className="font-semibold text-slate-700">{pack}</span>
                    {cat && (
                      <span className="truncate">· {cat.en}</span>
                    )}
                    {typeof price === 'number' && price > 0 && (
                      <span className="font-bold text-slate-800">· ₹{price}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Labelled Edit Master SKU Modal / Bottom Sheet */}
          {editingId && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-master-sku-title"
              onClick={(e) => {
                if (e.target === e.currentTarget && busyId !== editingId) setEditingId(null);
              }}
              className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
            >
              <div
                style={editModalMaxHeight ? { maxHeight: `${editModalMaxHeight}px` } : undefined}
                className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-[#F8FAFC] shadow-2xl sm:max-w-lg sm:rounded-3xl"
              >
                {/* Modal Header */}
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
                  <div className="min-w-0">
                    <h3 id="edit-master-sku-title" className="truncate text-sm font-extrabold text-[#1E3A8A]">
                      Edit Master SKU
                    </h3>
                    <p className="truncate text-xs text-slate-500">{editEn || editingId}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === editingId}
                    onClick={() => setEditingId(null)}
                    aria-label="Close edit SKU modal"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Scrollable Labelled Form Body */}
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                  <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="edit-sku-name-en" className="mb-1 block text-xs font-bold text-slate-700">
                        Name (EN) *
                      </label>
                      <input
                        id="edit-sku-name-en"
                        value={editEn}
                        onChange={(e) => setEditEn(e.target.value)}
                        placeholder="e.g. Nandini Full Cream Milk"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-name-kn" className="mb-1 block text-xs font-bold text-slate-700">
                        Name (KN)
                      </label>
                      <input
                        id="edit-sku-name-kn"
                        value={editKn}
                        onChange={(e) => setEditKn(e.target.value)}
                        placeholder="e.g. ನಂದಿನಿ ಹಾಲು"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-pack" className="mb-1 block text-xs font-bold text-slate-700">
                        Pack Size
                      </label>
                      <input
                        id="edit-sku-pack"
                        value={editPack}
                        onChange={(e) => setEditPack(e.target.value)}
                        placeholder="e.g. 500 ml, 1 kg"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-mrp" className="mb-1 block text-xs font-bold text-slate-700">
                        MRP (₹)
                      </label>
                      <input
                        id="edit-sku-mrp"
                        type="number"
                        min={0}
                        value={editPrice}
                        onChange={(e) => setEditPrice(e.target.value)}
                        placeholder="0"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-brand" className="mb-1 block text-xs font-bold text-slate-700">
                        Brand
                      </label>
                      <input
                        id="edit-sku-brand"
                        value={editBrand}
                        onChange={(e) => setEditBrand(e.target.value)}
                        placeholder="e.g. Nandini"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-variant-group" className="mb-1 block text-xs font-bold text-slate-700">
                        Variant Group
                      </label>
                      <input
                        id="edit-sku-variant-group"
                        value={editVariantGroup}
                        onChange={(e) => setEditVariantGroup(e.target.value)}
                        placeholder="e.g. nandini-milk"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-barcode" className="mb-1 block text-xs font-bold text-slate-700">
                        Barcode
                      </label>
                      <input
                        id="edit-sku-barcode"
                        value={editBarcode}
                        onChange={(e) => setEditBarcode(e.target.value)}
                        placeholder="EAN / UPC barcode"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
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
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
                    <div>
                      <label htmlFor="edit-sku-vlabel-en" className="mb-1 block text-xs font-bold text-slate-700">
                        Variant Label (EN)
                      </label>
                      <input
                        id="edit-sku-vlabel-en"
                        value={editVariantLabelEn}
                        onChange={(e) => setEditVariantLabelEn(e.target.value)}
                        placeholder="e.g. 500 ml"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-sku-vlabel-kn" className="mb-1 block text-xs font-bold text-slate-700">
                        Variant Label (KN)
                      </label>
                      <input
                        id="edit-sku-vlabel-kn"
                        value={editVariantLabelKn}
                        onChange={(e) => setEditVariantLabelKn(e.target.value)}
                        placeholder="e.g. 500 ಮಿ.ಲೀ"
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 sm:text-xs"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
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
                <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    disabled={busyId === editingId}
                    onClick={() => setEditingId(null)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyId === editingId || !editEn.trim()}
                    onClick={() => void handleSaveEdit(editingId)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>{busyId === editingId ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
              </div>
            </div>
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

          {/* Numbered Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600 tabular-nums">
                Showing {startIndex + 1}–{Math.min(startIndex + pageSize, filteredItems.length)} of{' '}
                {filteredItems.length}
              </span>
              {hasMore && nextCursor && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadMoreCatalog()}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-bold text-[#1E3A8A] hover:bg-blue-100 disabled:opacity-50"
                >
                  {loadingMore ? 'Loading...' : 'Load More SKUs'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>

              {getPageNumbers(safePage, totalPages).map((item, i) =>
                item === 'ellipsis' ? (
                  <span key={`e-${i}`} className="px-1 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCurrentPage(item)}
                    className={`min-w-[26px] rounded-lg px-2 py-1 text-xs font-bold tabular-nums transition ${
                      item === safePage
                        ? 'border border-[#1E3A8A] bg-blue-50 text-[#1E3A8A]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 font-semibold text-[#1E3A8A] hover:bg-blue-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
