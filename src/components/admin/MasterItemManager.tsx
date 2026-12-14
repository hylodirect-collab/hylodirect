'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { PackagePlus, Trash2, Upload, FileSpreadsheet, CheckCircle2, Search } from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';
import { uploadImageToCloudinary } from '@/lib/cloudinary/uploadWebP';
import { CategoryConfig } from '@/types/admin';
import { MasterItem } from '@/types/catalog';

function buildSearchTokens(nameEn: string, nameKn: string, unit: string, extraTokens: string): string[] {
  const raw = `${nameEn} ${nameKn} ${unit} ${extraTokens}`
    .toLowerCase()
    .split(/[\s,;|/()-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  return Array.from(new Set(raw));
}

export function MasterItemManager() {
  const [items, setItems] = useState<MasterItem[]>([]);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState('');

  // Single item form state
  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [unit, setUnit] = useState('1 kg');
  const [categoryId, setCategoryId] = useState('');
  const [phoneticTokens, setPhoneticTokens] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadStats, setUploadStats] = useState<string | null>(null);

  // Bulk CSV state
  const [csvText, setCsvText] = useState('');
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    const [catSnap, itemSnap] = await Promise.all([
      getDocs(collection(clientDb, 'categories')),
      getDocs(collection(clientDb, 'master_items')),
    ]);

    const catList = catSnap.docs.map((d) => ({ id: d.id, ...d.data() } as CategoryConfig));
    setCategories(catList);
    if (!categoryId && catList.length > 0) {
      setCategoryId(catList[0].id);
    }

    const itemList = itemSnap.docs
      .map((d) => ({ id: d.id, ...d.data() } as MasterItem))
      .sort((a, b) => (a.name?.en || '').localeCompare(b.name?.en || ''));
    setItems(itemList);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    setUploadStats(null);
    try {
      const res = await uploadImageToCloudinary(file, 'hylodirect/master-items');
      setImageUrl(res.secureUrl);
      setUploadStats(`WebP ready (${res.width}x${res.height}px, ${(res.sizeBytes / 1024).toFixed(1)} KB)`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = `${nameEn}-${unit}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    if (!slug) return;

    setSaving(true);
    setError(null);
    try {
      const searchTokens = buildSearchTokens(nameEn, nameKn, unit, phoneticTokens);
      await setDoc(
        doc(clientDb, 'master_items', slug),
        {
          name: { en: nameEn.trim(), kn: nameKn.trim() || nameEn.trim() },
          unit: unit.trim(),
          categoryId: categoryId || 'general',
          imageUrl: imageUrl.trim(),
          searchTokens,
          isActive: true,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      setNameEn('');
      setNameKn('');
      setPhoneticTokens('');
      setImageUrl('');
      setUploadStats(null);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  // Bulk CSV format per line: nameEn, nameKn, unit, categoryId, phoneticTokens
  const handleBulkCsvImport = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) return;

    setSaving(true);
    setBulkStatus(null);
    setError(null);

    try {
      const batch = writeBatch(clientDb);
      let count = 0;

      for (const line of lines) {
        if (line.toLowerCase().startsWith('nameen,')) continue; // skip optional header
        const [rawEn = '', rawKn = '', rawUnit = '1 pc', rawCat = '', rawTokens = ''] = line
          .split(',')
          .map((c) => c.trim());

        if (!rawEn) continue;
        const slug = `${rawEn}-${rawUnit}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '');

        const resolvedCat = rawCat || categoryId || 'general';
        const ref = doc(clientDb, 'master_items', slug);
        batch.set(
          ref,
          {
            name: { en: rawEn, kn: rawKn || rawEn },
            unit: rawUnit || '1 pc',
            categoryId: resolvedCat,
            imageUrl: '',
            searchTokens: buildSearchTokens(rawEn, rawKn, rawUnit, rawTokens),
            isActive: true,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        count++;
      }

      await batch.commit();
      setCsvText('');
      setBulkStatus(`Imported ${count} bilingual SKUs into Master Library.`);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bulk CSV import failed');
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async (id: string) => {
    await deleteDoc(doc(clientDb, 'master_items', id));
    await loadData();
  };

  const visibleItems = items.filter((item) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return (
      item.name?.en?.toLowerCase().includes(q) ||
      item.name?.kn?.toLowerCase().includes(q) ||
      item.searchTokens?.some((t) => t.includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Single Master SKU Form */}
      <form
        onSubmit={handleCreateItem}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
      >
        <div>
          <h2 className="text-base font-bold text-[#1E3A8A]">Add Master Library SKU</h2>
          <p className="text-xs text-slate-600">
            Shared catalog items let store owners add inventory in one tap with zero duplicate image uploads.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            required
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder="Item Name (English) e.g. Toor Dal"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            value={nameKn}
            onChange={(e) => setNameKn(e.target.value)}
            placeholder="Item Name (Kannada)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Pack / Unit (e.g. 1 kg, 500 ml, 1 pc)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {categories.length === 0 && <option value="general">general (Add categories first)</option>}
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name?.en} ({cat.name?.kn})
              </option>
            ))}
          </select>
          <input
            value={phoneticTokens}
            onChange={(e) => setPhoneticTokens(e.target.value)}
            placeholder="Phonetic Kannada/Local search keywords (e.g. togari bele, bele)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#1E3A8A]/30 bg-[#1E3A8A]/5 px-4 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-[#1E3A8A]/10">
            <Upload className="h-4 w-4" />
            {uploading ? 'Compressing WebP...' : 'Upload Product Photo (Auto WebP < 80KB)'}
            <input
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={handleImageUpload}
              className="hidden"
            />
          </label>
          {uploadStats && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#10B981]">
              <CheckCircle2 className="h-4 w-4" />
              {uploadStats}
            </span>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={saving || uploading}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] py-2.5 text-sm font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
        >
          <PackagePlus className="h-4 w-4" />
          Save to Master Library
        </button>
      </form>

      {/* Bulk CSV Import */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-[#10B981]" />
          <div>
            <h3 className="text-sm font-bold text-[#1E3A8A]">Fast Bulk CSV Import (Up to 400 SKUs/batch)</h3>
            <p className="text-xs text-slate-600">
              Format per line: <code className="rounded bg-slate-100 px-1">nameEn, nameKn, unit, categoryId, phoneticTokens</code>
            </p>
          </div>
        </div>

        <textarea
          rows={4}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={"Toor Dal, \u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6, 1 kg, groceries-kirana, togari bele\nSunflower Oil, \u0CB8\u0CC2\u0CB0\u0CCD\u0CAF\u0C95\u0CBE\u0C82\u0CA4\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6, 1 L, groceries-kirana, enne cooking oil"}
          className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
        />

        {bulkStatus && (
          <p className="rounded-lg bg-[#10B981]/10 p-2.5 text-xs font-semibold text-[#10B981]">
            {bulkStatus}
          </p>
        )}

        <button
          type="button"
          disabled={saving || !csvText.trim()}
          onClick={handleBulkCsvImport}
          className="rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A]/90 disabled:opacity-50"
        >
          Import CSV Lines
        </button>
      </div>

      {/* Master Item Directory */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-800">
            Master Library ({visibleItems.length} SKUs)
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter English, Kannada, phonetic..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs"
            />
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading Master Library...</p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="flex items-center gap-3">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name?.en}
                      className="h-11 w-11 rounded-lg border border-slate-100 object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-500">
                      {item.unit}
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {item.name?.en} <span className="font-normal text-slate-500">({item.unit})</span>
                    </p>
                    <p className="text-xs text-slate-600">{item.name?.kn}</p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      Tokens: {item.searchTokens?.slice(0, 5).join(', ')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  aria-label="Delete master item"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}