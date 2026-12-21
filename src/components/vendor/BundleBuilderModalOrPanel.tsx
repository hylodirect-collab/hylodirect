'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Layers,
  Minus,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { apiFetch } from '@/lib/api/client';
import type { CategoryConfig } from '@/types/admin';
import type { StoreItem } from '@/types/inventory';
import type { BundleConstituent, StoreBundle } from '@/types/phase4';

interface Props {
  storeItems: StoreItem[];
  categories: CategoryConfig[];
  onChanged?: () => void;
}

export function BundleBuilderModalOrPanel({ storeItems, categories, onChanged }: Props) {
  const [bundles, setBundles] = useState<StoreBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'bundles');
  const [bundlePrice, setBundlePrice] = useState('');
  const [imageUrl, setImageUrl] = useState<string[]>([]);
  const [selected, setSelected] = useState<Array<{ item: StoreItem; qtyPerBundle: number }>>([]);

  // Paginated & debounced shelf picker (10 items per page)
  const [pickerQuery, setPickerQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [pickerPage, setPickerPage] = useState(1);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(pickerQuery.trim().toLowerCase());
      setPickerPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [pickerQuery]);

  const loadBundles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v1/vendor/bundles?limit=25');
      if (!res.ok) throw new Error('Could not load bundles.');
      const data = (await res.json()) as { bundles?: StoreBundle[] };
      setBundles(data.bundles || []);
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to load bundles.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBundles();
  }, [loadBundles]);

  const eligibleShelf = useMemo(() => {
    return storeItems.filter((item) => {
      if (item.isAvailable === false) return false;
      if (!debouncedQuery) return true;
      return (
        item.name.en.toLowerCase().includes(debouncedQuery) ||
        (item.brand || '').toLowerCase().includes(debouncedQuery) ||
        (item.sellerSku || '').toLowerCase().includes(debouncedQuery) ||
        item.unit.toLowerCase().includes(debouncedQuery)
      );
    });
  }, [storeItems, debouncedQuery]);

  const pickerPageSize = 10;
  const totalPickerPages = Math.max(1, Math.ceil(eligibleShelf.length / pickerPageSize));
  const pagedPickerItems = eligibleShelf.slice(
    (pickerPage - 1) * pickerPageSize,
    pickerPage * pickerPageSize
  );

  const totalConstituentMrp = useMemo(() => {
    return selected.reduce(
      (sum, entry) =>
        sum +
        Math.max(Number(entry.item.mrp || 0), Number(entry.item.sellingPrice || 0)) *
          entry.qtyPerBundle,
      0
    );
  }, [selected]);

  const totalConstituentSelling = useMemo(() => {
    return selected.reduce(
      (sum, entry) => sum + Number(entry.item.sellingPrice || 0) * entry.qtyPerBundle,
      0
    );
  }, [selected]);

  const derivedStock = useMemo(() => {
    if (selected.length === 0) return 0;
    let minVal = Infinity;
    for (const entry of selected) {
      const stock =
        typeof entry.item.stockQty === 'number' ? Math.max(0, Math.floor(entry.item.stockQty)) : 50;
      const possible = Math.floor(stock / Math.max(1, entry.qtyPerBundle));
      if (possible < minVal) minVal = possible;
    }
    return Number.isFinite(minVal) ? minVal : 0;
  }, [selected]);

  const parsedBundlePrice = Math.round(Number(bundlePrice || 0));
  const estimatedSavings =
    parsedBundlePrice > 0 ? Math.max(0, totalConstituentMrp - parsedBundlePrice) : 0;

  const resetBuilder = () => {
    setEditingId(null);
    setNameEn('');
    setNameKn('');
    setDescription('');
    setCategoryId(categories[0]?.id || 'bundles');
    setBundlePrice('');
    setImageUrl([]);
    setSelected([]);
    setPickerQuery('');
  };

  const openEditBundle = (b: StoreBundle) => {
    setEditingId(b.id);
    setNameEn(b.name.en);
    setNameKn(b.name.kn || '');
    setDescription(b.description || '');
    setCategoryId(b.categoryId || categories[0]?.id || 'bundles');
    setBundlePrice(String(b.bundlePrice));
    setImageUrl(b.imageUrl ? [b.imageUrl] : []);
    const itemMap = new Map(storeItems.map((i) => [i.id, i]));
    const matched = (b.constituents || [])
      .map((c: BundleConstituent) => {
        const match = itemMap.get(c.storeItemId);
        return match ? { item: match, qtyPerBundle: c.qtyPerBundle } : null;
      })
      .filter((x): x is { item: StoreItem; qtyPerBundle: number } => Boolean(x));
    setSelected(matched);
    setShowBuilder(true);
    setFeedback(null);
  };

  const toggleItem = (item: StoreItem) => {
    setSelected((prev) => {
      const exists = prev.some((x) => x.item.id === item.id);
      if (exists) return prev.filter((x) => x.item.id !== item.id);
      if (prev.length >= 12) return prev;
      return [...prev, { item, qtyPerBundle: 1 }];
    });
  };

  const changeItemQty = (storeItemId: string, delta: number) => {
    setSelected((prev) =>
      prev.map((entry) =>
        entry.item.id === storeItemId
          ? { ...entry, qtyPerBundle: Math.max(1, Math.min(20, entry.qtyPerBundle + delta)) }
          : entry
      )
    );
  };

  const handleSave = async (intent: 'draft' | 'publish') => {
    setFeedback(null);
    if (nameEn.trim().length < 3) {
      setFeedback({ kind: 'err', text: 'Enter a bundle name (at least 3 characters).' });
      return;
    }
    if (selected.length < 2) {
      setFeedback({ kind: 'err', text: 'Select at least 2 distinct items from your store shelf.' });
      return;
    }
    if (!Number.isFinite(parsedBundlePrice) || parsedBundlePrice <= 0) {
      setFeedback({ kind: 'err', text: 'Enter a valid bundle selling price.' });
      return;
    }
    if (parsedBundlePrice > totalConstituentMrp) {
      setFeedback({
        kind: 'err',
        text: `Bundle price (₹${parsedBundlePrice}) cannot exceed combined MRP (₹${totalConstituentMrp}).`,
      });
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch('/api/v1/vendor/bundles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          nameEn: nameEn.trim(),
          nameKn: nameKn.trim() || undefined,
          description: description.trim() || undefined,
          categoryId,
          bundlePrice: parsedBundlePrice,
          mrp: totalConstituentMrp,
          imageUrl: imageUrl[0] || undefined,
          constituents: selected.map((s) => ({
            storeItemId: s.item.id,
            qtyPerBundle: s.qtyPerBundle,
          })),
          intent,
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save bundle.');
      setFeedback({ kind: 'ok', text: data.message || 'Bundle saved!' });
      resetBuilder();
      setShowBuilder(false);
      await loadBundles();
      onChanged?.();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (bundleId: string, action: 'PAUSE' | 'RESUME' | 'DELETE') => {
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/vendor/bundles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundleId, action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Bundle update failed.');
      await loadBundles();
      onChanged?.();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Could not update bundle.' });
    }
  };

  return (
    <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#1E3A8A]" />
            <h3 className="text-base font-extrabold text-slate-900">Combos & Bundled Kits</h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Package 2+ shelf items together. Stock auto-calculates & deducts atomically from constituents.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showBuilder) {
              setShowBuilder(false);
              resetBuilder();
            } else {
              resetBuilder();
              setShowBuilder(true);
            }
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-extrabold text-[#F59E0B] shadow-2xs hover:bg-[#172D6E]"
        >
          <Plus className="h-4 w-4" />
          {showBuilder ? 'Close Builder' : 'Create Bundle / Combo'}
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showBuilder && (
        <div className="space-y-4 rounded-2xl border border-[#1E3A8A]/20 bg-slate-50/70 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Bundle Title (English) *</label>
              <input
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                maxLength={80}
                placeholder="e.g., Monthly Breakfast Value Combo"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Bundle Title (Kannada, optional)</label>
              <input
                value={nameKn}
                onChange={(e) => setNameKn(e.target.value)}
                maxLength={80}
                placeholder="e.g., ಮಾಸಿಕ ಉಪಹಾರ ಕಾಂಬೋ"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Category</label>
              <BrandedSelectField
                value={categoryId}
                onChange={setCategoryId}
                title="Bundle category"
                searchable
                options={[
                  ...categories.map((category) => ({
                    value: category.id,
                    label: category.name.en,
                  })),
                  { value: 'bundles', label: 'Combos & Value Kits' },
                ]}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Bundle Selling Price (₹) *
              </label>
              <input
                type="number"
                min={1}
                value={bundlePrice}
                onChange={(e) => setBundlePrice(e.target.value)}
                placeholder={totalConstituentSelling > 0 ? `Suggest ₹${Math.round(totalConstituentSelling * 0.9)}` : 'e.g., 249'}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-[#1E3A8A]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">Description (optional)</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={280}
                placeholder="Short summary of what makes this kit great value..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              />
            </div>
          </div>

          <ProductImageUploader
            images={imageUrl}
            onChange={setImageUrl}
            maxImages={1}
            compactSingle
            label="Custom Bundle Image (optional)"
            helperText="Leave empty to automatically use the primary item's image."
          />

          {/* Selected Constituents Summary + Derived Stock */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-slate-900">
                Included Items ({selected.length}/12 · min 2 required)
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                  Combined MRP: ₹{totalConstituentMrp}
                </span>
                <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  Buyer Saves: ₹{estimatedSavings}
                </span>
                <span
                  className={`rounded-lg px-2 py-0.5 ${
                    derivedStock > 0 ? 'bg-blue-50 text-[#1E3A8A]' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  Auto Stock: {derivedStock} bundles
                </span>
              </div>
            </div>

            {selected.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">Pick at least 2 items from your shelf below.</p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {selected.map(({ item, qtyPerBundle }) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {item.name.en} ({item.unit})
                      </p>
                      <p className="text-[10px] text-slate-500">
                        ₹{item.sellingPrice} each · Shelf stock:{' '}
                        {typeof item.stockQty === 'number' ? item.stockQty : '50+'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => changeItemQty(item.id, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-6 text-center text-xs font-extrabold text-slate-900">
                        {qtyPerBundle}×
                      </span>
                      <button
                        type="button"
                        onClick={() => changeItemQty(item.id, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleItem(item)}
                        className="ml-1 rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                        aria-label="Remove item from bundle"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Paginated Shelf Picker */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Search your shelf items to add to bundle..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900"
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {pagedPickerItems.map((item) => {
                const isPicked = selected.some((s) => s.item.id === item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleItem(item)}
                    className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                      isPicked
                        ? 'border-[#1E3A8A] bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <HyloShimmerImage
                      src={item.imageUrl}
                      alt={item.name.en}
                      className="h-10 w-10 shrink-0 rounded-lg bg-slate-50"
                      imgClassName="object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900">{item.name.en}</p>
                      <p className="text-[10px] text-slate-500">
                        {item.unit} · ₹{item.sellingPrice}
                      </p>
                    </div>
                    {isPicked ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E3A8A]" />
                    ) : (
                      <Plus className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {totalPickerPages > 1 && (
              <div className="flex items-center justify-between pt-1 text-[11px] font-bold text-slate-600">
                <span>
                  Page {pickerPage} of {totalPickerPages}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={pickerPage <= 1}
                    onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={pickerPage >= totalPickerPages}
                    onClick={() => setPickerPage((p) => Math.min(totalPickerPages, p + 1))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('draft')}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('publish')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-extrabold text-white"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
              {saving ? 'Saving...' : 'Publish Bundle'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      ) : bundles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <Package className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-1.5 text-xs font-bold text-slate-700">No combos or bundles yet</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Increase average order value by bundling everyday staples together.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {bundles.map((b) => (
            <div
              key={b.id}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center"
            >
              <HyloShimmerImage
                src={b.imageUrl}
                alt={b.name.en}
                className="h-14 w-14 shrink-0 rounded-xl bg-slate-50"
                imgClassName="object-contain p-1"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[#1E3A8A] px-2 py-0.5 text-[10px] font-extrabold text-[#F59E0B]">
                    COMBO · {b.constituents.length} items
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      b.status === 'APPROVED' && b.isAvailable
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {b.isAvailable ? b.status : 'PAUSED'}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600">
                    Derived Stock: {b.availableStock ?? 0}
                  </span>
                </div>
                <p className="truncate text-sm font-extrabold text-slate-900">
                  {b.name.en} · ₹{b.bundlePrice}{' '}
                  <span className="text-xs font-medium text-slate-400 line-through">₹{b.mrp}</span>
                </p>
                <p className="truncate text-[11px] text-slate-600">
                  Includes: {b.constituents.map((c) => `${c.qtyPerBundle}× ${c.name.en}`).join(', ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEditBundle(b)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void runAction(b.id, b.isAvailable ? 'PAUSE' : 'RESUME')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700"
                >
                  {b.isAvailable ? (
                    <>
                      <PauseCircle className="h-3.5 w-3.5 text-amber-600" /> Pause
                    </>
                  ) : (
                    <>
                      <PlayCircle className="h-3.5 w-3.5 text-emerald-600" /> Resume
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void runAction(b.id, 'DELETE')}
                  className="rounded-lg border border-rose-200 px-2 py-1.5 text-xs font-bold text-rose-700"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
