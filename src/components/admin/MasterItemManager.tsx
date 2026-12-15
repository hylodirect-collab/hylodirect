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
  ChevronsLeft,
  ChevronsRight,
  Package,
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

  // Reset to page 1 whenever filters or page size change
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
      const tokensArr: string[] = Array.isArray(item.searchTokens) ? (item.searchTokens as string[]) : [];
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
    <div className="space-y-5">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 px-4 py-3 text-xs font-bold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Toolbar Card */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1E3A8A]">
                Master Product Library ({items.length} Total SKUs)
              </h2>
              <p className="text-xs text-slate-500">
                Central bilingual catalog available for 1-tap onboarding by Shiggaon store owners.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-[#1E3A8A]/90"
          >
            <Plus className="h-4 w-4" />
            {showAddForm ? 'Close Add Form' : 'Add Master SKU'}
          </button>
        </div>

        {/* Collapsible Add New Master Item Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddMasterItem}
            className="space-y-3 rounded-xl border border-[#1E3A8A]/20 bg-slate-50 p-4"
          >
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#1E3A8A]">
              New Master Catalog Item
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                required
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                placeholder="Item Name (English) *"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                required
                value={newKn}
                onChange={(e) => setNewKn(e.target.value)}
                placeholder="Item Name (Kannada) *"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                required
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Pack Size / Unit (e.g. 1 kg, 200 ml) *"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <select
                value={newCategoryId}
                onChange={(e) => setNewCategoryId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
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
                placeholder="Reference MRP (INR)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                value={newSelling}
                onChange={(e) => setNewSelling(e.target.value)}
                placeholder="Suggested Selling Price (INR)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                value={newTokens}
                onChange={(e) => setNewTokens(e.target.value)}
                placeholder="Phonetic search keywords (e.g. togari bele, akki)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
              />
              <button
                type="submit"
                disabled={savingNew}
                className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
              >
                {savingNew ? 'Saving...' : 'Save to Master Library'}
              </button>
            </div>
          </form>
        )}

        {/* Search, Category Filter & Page Size Controls */}
        <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by English, Kannada, pack size, or phonetic keyword..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-3 pl-9 text-xs focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">All Categories ({items.length})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name?.en}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value={20}>20 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
          </div>
        </div>
      </div>

      {/* Paginated Master Items Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">Loading Master Library...</p>
        ) : totalItems === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No items match your current filter. Try clearing the search box or category filter.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Item (English / Kannada)</th>
                    <th className="px-4 py-3">Pack / Unit</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Ref MRP</th>
                    <th className="px-4 py-3 text-right">Suggested Price</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedItems.map((item) => {
                    const isEditing = editingId === item.id;
                    const cat = categoryMap.get(item.categoryId);

                    return (
                      <tr key={item.id} className="transition hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          {isEditing ? (
                            <div className="space-y-1.5">
                              <input
                                value={editEn}
                                onChange={(e) => setEditEn(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                              />
                              <input
                                value={editKn}
                                onChange={(e) => setEditKn(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                              />
                            </div>
                          ) : (
                            <div>
                              <p className="font-bold text-slate-900">{item.name?.en}</p>
                              <p className="text-[11px] text-slate-500">{item.name?.kn}</p>
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 font-medium text-slate-700">
                          {isEditing ? (
                            <input
                              value={editUnit}
                              onChange={(e) => setEditUnit(e.target.value)}
                              className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                            />
                          ) : (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              {item.unit}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {cat?.name?.en || item.categoryId}
                        </td>

                        <td className="px-4 py-3 text-right text-slate-500">
                          {isEditing ? (
                            <input
                              type="number"
                              value={editMrp}
                              onChange={(e) => setEditMrp(e.target.value)}
                              className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs"
                            />
                          ) : (
                            `INR ${item.suggestedMrp ?? 0}`
                          )}
                        </td>

                        <td className="px-4 py-3 text-right font-extrabold text-[#1E3A8A]">
                          {isEditing ? (
                            <input
                              type="number"
                              value={editSelling}
                              onChange={(e) => setEditSelling(e.target.value)}
                              className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs"
                            />
                          ) : (
                            `INR ${item.suggestedSellingPrice ?? 0}`
                          )}
                        </td>

                        <td className="px-4 py-3 text-right">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => saveEdit(item.id)}
                                title="Save"
                                className="rounded-lg bg-[#10B981] p-1.5 text-white hover:bg-[#10B981]/90"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                title="Cancel"
                                className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEdit(item)}
                                title="Edit item"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#1E3A8A]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                title="Delete item"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Clear Pagination Controls Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3">
              <p className="text-xs text-slate-600">
                Showing <strong>{startIndex + 1}</strong> to <strong>{endIndex}</strong> of{' '}
                <strong>{totalItems}</strong> items
              </p>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage(1)}
                  title="First page"
                  className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </button>

                <span className="px-2.5 text-xs font-bold text-[#1E3A8A]">
                  Page {safePage} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  title="Last page"
                  className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}