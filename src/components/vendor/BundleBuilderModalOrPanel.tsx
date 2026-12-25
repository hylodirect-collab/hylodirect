'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Minus,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { HyloActionLoader } from '@/components/common/HyloLoaders';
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
  const [optionalOpen, setOptionalOpen] = useState(false);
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
    const id = window.setTimeout(() => {
      void loadBundles();
    }, 0);
    return () => window.clearTimeout(id);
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
    setOptionalOpen(false);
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
    <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-5">
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Layers className="h-4 w-4 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
            <h3 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
              {showBuilder
                ? editingId
                  ? 'Edit Bundle'
                  : 'Create Bundle'
                : 'Combos & Bundled Kits'}
            </h3>
          </div>
          {!showBuilder && (
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
              Bundle 2+ shelf items together. Stock auto-syncs &amp; deducts atomically.
            </p>
          )}
        </div>
        {showBuilder ? (
          <button
            type="button"
            onClick={() => {
              setShowBuilder(false);
              resetBuilder();
            }}
            aria-label="Close bundle builder"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              resetBuilder();
              setShowBuilder(true);
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] shadow-2xs hover:bg-[#172D6E]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Bundle</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-bold ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showBuilder && (
        <div className="space-y-2.5">
          {/* 1. Bundle Basics Card (Open by Default) */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/50 p-2.5">
            <label className="block text-[11px] font-bold text-slate-700">
              Bundle Title (English) *
              <input
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                maxLength={80}
                placeholder="e.g., Monthly Breakfast Value Combo"
                className="hd-field mt-1 min-h-9 w-full px-3 text-sm text-slate-900 sm:text-xs"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0 text-[11px] font-bold text-slate-700">
                Category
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
                  className="mt-1 min-h-9 w-full py-1 text-xs font-bold text-slate-800"
                />
              </label>
              <label className="block min-w-0 text-[11px] font-bold text-slate-700">
                Bundle Price (₹) *
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  value={bundlePrice}
                  onChange={(e) => setBundlePrice(e.target.value)}
                  placeholder={
                    totalConstituentSelling > 0
                      ? `~₹${Math.round(totalConstituentSelling * 0.9)}`
                      : 'e.g., 249'
                  }
                  className="hd-field mt-1 min-h-9 w-full px-2.5 text-sm font-bold text-[#1E3A8A] sm:text-xs"
                />
              </label>
            </div>
            {/* Compact inline summary strip */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-bold tabular-nums">
              <span className="rounded-lg bg-slate-200/70 px-2 py-0.5 text-slate-700">
                MRP: ₹{totalConstituentMrp}
              </span>
              <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-emerald-800 ring-1 ring-emerald-200/70">
                Saves: ₹{estimatedSavings}
              </span>
              <span
                className={`rounded-lg px-2 py-0.5 ${
                  derivedStock > 0
                    ? 'bg-blue-50 text-[#1E3A8A] ring-1 ring-blue-200/70'
                    : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/70'
                }`}
              >
                Stock: {derivedStock}
              </span>
            </div>
          </div>

          {/* 2. Included Items Card (Bounded Scrollable Shelf Picker) */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-slate-900">
                Included Items{' '}
                <span className="font-bold text-slate-500">
                  ({selected.length}/12 · min 2)
                </span>
              </p>
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="text-[11px] font-bold text-rose-600 hover:underline"
                >
                  Clear all
                </button>
              )}
            </div>

            {/* Selected items compact chip row */}
            {selected.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selected.map(({ item, qtyPerBundle }) => (
                  <span
                    key={item.id}
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-[#1E3A8A]/25 bg-blue-50/70 py-0.5 pr-1 pl-2 text-[11px] font-bold text-[#1E3A8A]"
                  >
                    <span className="max-w-[120px] truncate">{item.name.en}</span>
                    <button
                      type="button"
                      onClick={() => changeItemQty(item.id, -1)}
                      aria-label={`Decrease ${item.name.en} quantity`}
                      className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[#1E3A8A] ring-1 ring-slate-200"
                    >
                      <Minus className="h-2.5 w-2.5" />
                    </button>
                    <span className="min-w-4 text-center tabular-nums">{qtyPerBundle}×</span>
                    <button
                      type="button"
                      onClick={() => changeItemQty(item.id, 1)}
                      aria-label={`Increase ${item.name.en} quantity`}
                      className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[#1E3A8A] ring-1 ring-slate-200"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleItem(item)}
                      aria-label={`Remove ${item.name.en}`}
                      className="flex h-4 w-4 items-center justify-center rounded-full text-rose-600 hover:bg-rose-100"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Slim search input */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Search shelf items..."
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-slate-100/90 pr-3 pl-8 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#1E3A8A]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/10 sm:text-xs"
              />
            </div>

            {/* Compact bounded scrollable shelf picker */}
            <div className="max-h-[220px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100">
              {pagedPickerItems.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  No matching shelf items found.
                </p>
              ) : (
                pagedPickerItems.map((item) => {
                  const isPicked = selected.some((s) => s.item.id === item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleItem(item)}
                      className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition ${
                        isPicked
                          ? 'bg-blue-50/75'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <HyloShimmerImage
                        src={item.imageUrl}
                        alt={item.name.en}
                        className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 bg-slate-50"
                        imgClassName="object-contain p-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold leading-tight text-slate-900">
                          {item.name.en}
                        </p>
                        <p className="truncate text-[10px] font-medium text-slate-500">
                          {item.unit} · ₹{item.sellingPrice}
                        </p>
                      </div>
                      {isPicked ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
                      ) : (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#1E3A8A]">
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {totalPickerPages > 1 && (
              <div className="flex items-center justify-between pt-0.5 text-[11px] font-bold text-slate-600 tabular-nums">
                <span>
                  Page {pickerPage} / {totalPickerPages}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={pickerPage <= 1}
                    onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3 w-3" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={pickerPage >= totalPickerPages}
                    onClick={() => setPickerPage((p) => Math.min(totalPickerPages, p + 1))}
                    className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-[#1E3A8A] px-2 text-[#F59E0B] disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. Collapsed Optional Details Accordion */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <button
              type="button"
              aria-expanded={optionalOpen}
              onClick={() => setOptionalOpen((v) => !v)}
              className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-extrabold text-[#1E3A8A] hover:bg-slate-50"
            >
              <span className="truncate">
                Optional Details (Kannada Title, Description, Custom Image)
              </span>
              {optionalOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              )}
            </button>
            {optionalOpen && (
              <div className="space-y-2.5 border-t border-slate-100 bg-slate-50/50 p-2.5">
                <label className="block text-[11px] font-bold text-slate-700">
                  Bundle Title (Kannada)
                  <input
                    value={nameKn}
                    onChange={(e) => setNameKn(e.target.value)}
                    maxLength={80}
                    placeholder="e.g., ಮಾಸಿಕ ಉಪಹಾರ ಕಾಂಬೋ"
                    className="hd-field mt-1 min-h-9 w-full px-3 text-xs text-slate-900"
                  />
                </label>
                <label className="block text-[11px] font-bold text-slate-700">
                  Description
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={280}
                    placeholder="Short summary of what makes this kit great value..."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                  />
                </label>
                <ProductImageUploader
                  images={imageUrl}
                  onChange={setImageUrl}
                  maxImages={1}
                  compactStrip
                  label="Custom Bundle Image"
                />
              </div>
            )}
          </div>

          {/* 4. Side-by-Side Action Footer */}
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('draft')}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('publish')}
              className="inline-flex min-h-[42px] flex-[1.4] items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] shadow-sm hover:bg-[#14295F] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Publish Bundle</span>
            </button>
          </div>
        </div>
      )}

      <HyloActionLoader
        open={saving}
        message={editingId ? 'Updating your bundle...' : 'Saving your bundle...'}
        submessage="Syncing combo items and auto-calculated stock."
      />

      {loading ? (
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      ) : bundles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <Package className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-1.5 text-xs font-bold text-slate-700">No combos or bundles yet</p>
          <p className="mt-0.5 text-xs text-slate-500">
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
                  <span className="rounded-full bg-[#1E3A8A] px-2 py-0.5 text-xs font-extrabold text-[#F59E0B]">
                    COMBO · {b.constituents.length} items
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                      b.status === 'APPROVED' && b.isAvailable
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {b.isAvailable ? b.status : 'PAUSED'}
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    Derived Stock: {b.availableStock ?? 0}
                  </span>
                </div>
                <p className="truncate text-sm font-extrabold text-slate-900">
                  {b.name.en} · ₹{b.bundlePrice}{' '}
                  <span className="text-xs font-medium text-slate-400 line-through">₹{b.mrp}</span>
                </p>
                <p className="truncate text-xs text-slate-600">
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
