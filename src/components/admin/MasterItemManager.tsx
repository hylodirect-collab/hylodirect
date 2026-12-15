'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { MasterItem } from '@/types/catalog';

interface CategoryOption {
  id: string;
  name?: { en?: string; kn?: string };
  sortOrder?: number;
}

interface Props {
  onDataChanged?: () => void;
}

export function MasterItemManager({ onDataChanged }: Props) {
  const [items, setItems] = useState<MasterItem[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Filter & Pagination States
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Add New SKU Form States
  const [showAddForm, setShowAddForm] = useState(false);
  const [newEn, setNewEn] = useState('');
  const [newKn, setNewKn] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newMrp, setNewMrp] = useState('');
  const [newSelling, setNewSelling] = useState('');
  const [newTokens, setNewTokens] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  // Inline Edit States
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editKn, setEditKn] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editMrp, setEditMrp] = useState('');
  const [editSelling, setEditSelling] = useState('');

  const loadMasterData = async () => {
    setLoading(true);
    try {
      const [itemsSnap, catsSnap] = await Promise.all([
        getDocs(collection(clientDb, 'master_items')),
        getDocs(collection(clientDb, 'categories')),
      ]);

      const catList = catsSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as CategoryOption))
        .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
      setCategories(catList);
      if (catList.length > 0 && !newCategoryId) {
        setNewCategoryId(catList[0].id);
      }

      const itemList = itemsSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as MasterItem))
        .sort((a, b) => (a.name?.en || '').localeCompare(b.name?.en || ''));
      setItems(itemList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMasterData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, pageSize]);

  const categoryMap = useMemo(() => {
    const categoryLookup = new Map<string, CategoryOption>();
    for (const c of categories) {
      categoryLookup.set(c.id, c);
    }
    return categoryLookup;
  }, [categories]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const inEn = (item.name?.en || '').toLowerCase().includes(q);
      const inKn = (item.name?.kn || '').toLowerCase().includes(q);
      const inUnit = (item.unit || '').toLowerCase().includes(q);
      const tokensArr: string[] = Array.isArray(item.searchTokens)
        ? (item.searchTokens as string[])
        : [];
      const inTokens = tokensArr.some((t: string) => t.toLowerCase().includes(q));
      return inEn || inKn || inUnit || inTokens;
    });
  }, [items, categoryFilter, searchQuery]);

  const totalItems = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const paginatedItems = useMemo(
    () => filteredItems.slice(startIndex, endIndex),
    [filteredItems, startIndex, endIndex]
  );

  const handleAddMasterItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEn.trim() || !newUnit.trim()) return;
    setSavingNew(true);
    setToast(null);
    try {
      const slug = `${newEn.trim()}-${newUnit.trim()}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

      const tokens = Array.from(
        new Set(
          `${newEn} ${newKn} ${newUnit} ${newTokens}`
            .toLowerCase()
            .split(/[\s,;|/()-]+/)
            .map((s) => s.trim())
            .filter((s) => s.length >= 2)
        )
      );

      await setDoc(
        doc(clientDb, 'master_items', slug),
        {
          name: {
            en: newEn.trim(),
            kn: newKn.trim() || newEn.trim(),
          },
          unit: newUnit.trim(),
          categoryId: newCategoryId || categories[0]?.id || 'groceries-kirana',
          imageUrl: '',
          searchTokens: tokens,
          suggestedMrp: Number(newMrp) || 0,
          suggestedSellingPrice: Number(newSelling) || Number(newMrp) || 0,
          isActive: true,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      setNewEn('');
      setNewKn('');
      setNewUnit('');
      setNewMrp('');
      setNewSelling('');
      setNewTokens('');
      setShowAddForm(false);
      setToast(`Added "${newEn.trim()} (${newUnit.trim()})" to Master Library.`);
      await loadMasterData();
      onDataChanged?.();
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (item: MasterItem) => {
    setEditingId(item.id);
    setEditEn(item.name?.en || '');
    setEditKn(item.name?.kn || '');
    setEditUnit(item.unit || '');
    setEditMrp(String(item.suggestedMrp ?? 0));
    setEditSelling(String(item.suggestedSellingPrice ?? 0));
  };

  const saveEdit = async (id: string) => {
    await updateDoc(doc(clientDb, 'master_items', id), {
      name: { en: editEn.trim(), kn: editKn.trim() || editEn.trim() },
      unit: editUnit.trim(),
      suggestedMrp: Number(editMrp) || 0,
      suggestedSellingPrice: Number(editSelling) || 0,
      updatedAt: new Date().toISOString(),
    });
    setEditingId(null);
    setToast('Master item updated.');
    await loadMasterData();
  };

  const handleDelete = async (item: MasterItem) => {
    if (!window.confirm(`Delete "${item.name?.en} (${item.unit})" from Master Library?`)) {
      return;
    }
    await deleteDoc(doc(clientDb, 'master_items', item.id));
    setToast(`Deleted "${item.name?.en}".`);
    await loadMasterData();
    onDataChanged?.();
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Search, Category Filter & Add SKU Controls */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter items..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-w-[180px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="all">All Categories ({items.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name?.en}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E3A8A] bg-white px-3.5 py-2 text-xs font-bold text-[#1E3A8A] transition hover:bg-[#1E3A8A]/5"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showAddForm ? 'Close Form' : 'Add SKU'}</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddMasterItem}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
          >
            <p className="text-[11px] font-bold tracking-wider text-[#1E3A8A] uppercase">
              New Master Catalog Item
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                required
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                placeholder="Item Name (English) *"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                required
                value={newKn}
                onChange={(e) => setNewKn(e.target.value)}
                placeholder="Item Name (Kannada) *"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                required
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Pack / Unit (e.g. 1 kg) *"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <select
                value={newCategoryId}
                onChange={(e) => setNewCategoryId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name?.en}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                value={newMrp}
                onChange={(e) => setNewMrp(e.target.value)}
                placeholder="Ref MRP (INR)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                value={newSelling}
                onChange={(e) => setNewSelling(e.target.value)}
                placeholder="Suggested Selling Price (INR)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                value={newTokens}
                onChange={(e) => setNewTokens(e.target.value)}
                placeholder="Phonetic search keywords (e.g. togari bele, akki)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
              />
              <button
                type="submit"
                disabled={savingNew}
                className="rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-[#F59E0B] hover:bg-[#1E3A8A]/95 disabled:opacity-50"
              >
                {savingNew ? 'Saving...' : 'Save SKU'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Paginated SKU Cards */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading Master Library...
        </div>
      ) : totalItems === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No items match your current filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {paginatedItems.map((item) => {
            const isEditing = editingId === item.id;
            const cat = categoryMap.get(item.categoryId);

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs transition hover:border-slate-300"
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        value={editEn}
                        onChange={(e) => setEditEn(e.target.value)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        value={editKn}
                        onChange={(e) => setEditKn(e.target.value)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        value={editUnit}
                        onChange={(e) => setEditUnit(e.target.value)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        value={editMrp}
                        onChange={(e) => setEditMrp(e.target.value)}
                        placeholder="MRP"
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        value={editSelling}
                        onChange={(e) => setEditSelling(e.target.value)}
                        placeholder="Suggested Price"
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => saveEdit(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900">
                        {item.name?.en}{' '}
                        {item.name?.kn && (
                          <span className="font-semibold text-slate-700">
                            ({item.name.kn})
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {cat?.name?.en || item.categoryId}
                      </p>
                      <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                        MRP: <span className="font-bold text-slate-900">INR {item.suggestedMrp ?? 0}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        Suggested:{' '}
                        <span className="font-bold text-[#1E3A8A]">
                          INR {item.suggestedSellingPrice ?? 0}
                        </span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {item.unit}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          aria-label="Edit item"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-[#1E3A8A]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          aria-label="Delete item"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Bottom Mobile-Friendly Pagination Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-2xs">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>

            <span className="text-xs font-medium text-slate-600 tabular-nums">
              Page <strong className="text-slate-900">{safePage}</strong> of{' '}
              <strong className="text-slate-900">{totalPages}</strong>
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#1E3A8A] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>

              <select
                aria-label="Items per page"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              >
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}