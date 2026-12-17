'use client';

import { ProductListSkeleton } from '@/components/common/HyloSkeletons';

import { useEffect, useState } from 'react';
import { Plus, Trash2, Upload, CheckCircle2 } from 'lucide-react';
import { deleteAdminData, listAdminData, upsertAdminData } from '@/lib/api/admin-client';
import { uploadImageToCloudinary } from '@/lib/cloudinary/uploadWebP';
import { CategoryConfig } from '@/types/admin';

export function CategoriesManager() {
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadStats, setUploadStats] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCategories = async () => {
    try {
      const list = await listAdminData<CategoryConfig>('categories');
      setCategories(list.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99)));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load categories.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadCategories);
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    setUploadStats(null);
    try {
      const result = await uploadImageToCloudinary(file, 'hylodirect/categories');
      setImageUrl(result.secureUrl);
      const kb = (result.sizeBytes / 1024).toFixed(1);
      setUploadStats(`Compressed to WebP (${result.width}x${result.height}px, ${kb} KB)`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = nameEn
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    if (!id) return;

    setSaving(true);
    setError(null);
    try {
      await upsertAdminData('categories', id, {
          name: { en: nameEn.trim(), kn: nameKn.trim() || nameEn.trim() },
          imageUrl: imageUrl.trim(),
          sortOrder: Number(sortOrder) || 1,
          isActive: true,
          updatedAt: new Date().toISOString(),
        });
      setNameEn('');
      setNameKn('');
      setImageUrl('');
      setUploadStats(null);
      await loadCategories();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save category.');
    } finally {
      setSaving(false);
    }
  };

  const removeCategory = async (id: string) => {
    try {
      await deleteAdminData('categories', id);
      await loadCategories();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Could not remove category.');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveCategory}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
      >
        <div>
          <h2 className="text-base font-bold text-[#1E3A8A]">Add Store / Product Category</h2>
          <p className="text-xs text-slate-600">
            Images are automatically resized to max 600x600px and compressed to WebP under 80 KB before upload.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            required
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder="Category (English) e.g. Groceries & Kirana"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            value={nameKn}
            onChange={(e) => setNameKn(e.target.value)}
            placeholder="Category (Kannada)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min={1}
            required
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            placeholder="Display order (1, 2, 3...)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#1E3A8A]/30 bg-[#1E3A8A]/5 px-4 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-[#1E3A8A]/10">
            <Upload className="h-4 w-4" />
            {uploading ? 'Compressing & Uploading...' : 'Upload Category Image (Auto WebP < 80KB)'}
            <input
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={handleFileChange}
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

        {imageUrl && (
          <img
            src={imageUrl}
            alt="Category preview"
            className="h-16 w-16 rounded-xl border border-slate-200 object-cover"
          />
        )}

        {error && <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={saving || uploading}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] py-2.5 text-sm font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Save Bilingual Category
        </button>
      </form>

      <div className="grid gap-3 sm:grid-cols-2">
        {loading ? (
          <div className="sm:col-span-2">
            <ProductListSkeleton count={4} />
          </div>
        ) : (
          categories.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-3.5"
            >
              <div className="flex items-center gap-3">
                {cat.imageUrl ? (
                  <img
                    src={cat.imageUrl}
                    alt={cat.name?.en}
                    className="h-12 w-12 rounded-xl border border-slate-100 object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-400">
                    #{cat.sortOrder}
                  </div>
                )}
                <div>
                  <p className="text-sm font-bold text-slate-900">{cat.name?.en}</p>
                  <p className="text-xs text-slate-600">{cat.name?.kn}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeCategory(cat.id)}
                aria-label="Delete category"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}