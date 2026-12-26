'use client';

import { ProductListSkeleton } from '@/components/common/HyloSkeletons';
import { AdminListPaginator, type AdminPageSize } from '@/components/admin/AdminListPaginator';

import { useEffect, useState } from 'react';
import { Plus, Trash2, Upload, CheckCircle2 } from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { deleteAdminData, listAdminData, upsertAdminData } from '@/lib/api/admin-client';
import { uploadImageToCloudinary } from '@/lib/cloudinary/uploadWebP';
import { CategoryConfig } from '@/types/admin';

type CategoryRow = CategoryConfig & { linkedCount?: number; masterCount?: number; storeItemCount?: number };

export function CategoriesManager() {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<CategoryRow | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadStats, setUploadStats] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<AdminPageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);

  const loadCategories = async () => {
    try {
      const list = await listAdminData<CategoryRow>('categories', { withCounts: true });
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

  const confirmRemoveCategory = async (extra?: { reason?: string }) => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    setError(null);
    setToast(null);
    try {
      const res = await deleteAdminData('categories', deletingTarget.id, extra?.reason);
      setDeletingTarget(null);
      setToast(
        `Moved "${deletingTarget.name?.en}" to Trash (${res.linkedCount ?? deletingTarget.linkedCount ?? 0} linked product(s) preserved). Recoverable from Admin Trash.`
      );
      await loadCategories();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Could not remove category.');
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}
      <form
        onSubmit={handleSaveCategory}
        className="space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
      >
        <div>
          <h2 className="text-base font-bold text-[#1E3A8A] dark:text-blue-300">Add Store / Product Category</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Images are automatically resized to max 600x600px and compressed to WebP under 80 KB before upload.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="category-name-en" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              Category (English) *
            </label>
            <input
              id="category-name-en"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g. Groceries & Kirana"
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="category-name-kn" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              Category (Kannada) *
            </label>
            <input
              id="category-name-kn"
              required
              value={nameKn}
              onChange={(e) => setNameKn(e.target.value)}
              placeholder="e.g. ದಿನಸಿ ಮತ್ತು ಕಿರಾಣಿ"
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="category-sort-order" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              Sort Order *
            </label>
            <input
              id="category-sort-order"
              type="number"
              min={1}
              required
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              placeholder="1, 2, 3..."
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#1E3A8A]/30 dark:border-blue-700/60 bg-[#1E3A8A]/5 dark:bg-blue-500/10 px-4 py-2 text-xs font-semibold text-[#1E3A8A] dark:text-blue-300 hover:bg-[#1E3A8A]/10 dark:hover:bg-blue-500/20">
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
            className="h-16 w-16 rounded-xl border border-slate-200 dark:border-slate-800 object-cover"
          />
        )}

        {error && <p className="rounded-lg bg-red-50 dark:bg-rose-950/40 p-2.5 text-xs text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={saving || uploading}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] py-2.5 text-sm font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Save Bilingual Category
        </button>
      </form>

      {loading ? (
        <ProductListSkeleton count={4} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="max-h-[calc(100dvh-20rem)] min-h-[160px] flex-1 overflow-y-auto touch-pan-y pr-0.5">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {(() => {
                const totalPages = Math.max(1, Math.ceil(categories.length / pageSize));
                const safePage = Math.min(currentPage, totalPages);
                const start = (safePage - 1) * pageSize;
                return categories.slice(start, start + pageSize).map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {cat.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cat.imageUrl}
                          alt={cat.name?.en}
                          className="h-11 w-11 shrink-0 rounded-xl border border-slate-100 dark:border-slate-800 object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-400">
                          #{cat.sortOrder}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{cat.name?.en}</p>
                        <p className="truncate text-xs text-slate-600 dark:text-slate-300">{cat.name?.kn}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeletingTarget(cat)}
                      aria-label={`Delete category ${cat.name?.en || cat.id}`}
                      className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ));
              })()}
            </div>
          </div>

          {categories.length > 0 && (
            <AdminListPaginator
              totalFiltered={categories.length}
              pageSize={pageSize}
              onPageSizeChange={(size) => {
                setCurrentPage(1);
                setPageSize(size);
              }}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
              itemLabel="categories"
            />
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deletingTarget)}
        onClose={() => setDeletingTarget(null)}
        onConfirm={confirmRemoveCategory}
        busy={deletingBusy}
        severity="danger"
        title={`Move "${deletingTarget?.name?.en || ''}" to Trash?`}
        entityName={deletingTarget?.id}
        description="Soft-deleting hides this category and its linked items from customer views while keeping all foreign-key links intact."
        impactSummary={
          deletingTarget && (deletingTarget.linkedCount ?? 0) > 0
            ? `This category has ${deletingTarget.masterCount ?? 0} Master SKU(s) and ${deletingTarget.storeItemCount ?? 0} Store listing(s). Deleting it will hide them from shoppers until restored.`
            : 'No products currently reference this category.'
        }
        recoveryHint="You can restore this category with all products from Admin Trash within your retention window."
        showReasonInput
        reasonPlaceholder="Optional reason for audit trail..."
        confirmLabel="Move to Trash"
      />
    </div>
  );
}