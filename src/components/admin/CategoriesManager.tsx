'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { ProductListSkeleton } from '@/components/common/HyloSkeletons';
import { AdminListPaginator, type AdminPageSize } from '@/components/admin/AdminListPaginator';
import { deleteAdminData, listAdminData, upsertAdminData } from '@/lib/api/admin-client';
import { uploadImageToCloudinary } from '@/lib/cloudinary/uploadWebP';
import {
  EXPANDED_DEFAULT_CATEGORIES,
  findMatchingCategoryId,
} from '@/lib/catalog/default-categories';
import { CategoryConfig } from '@/types/admin';

type CategoryRow = CategoryConfig & { linkedCount?: number; masterCount?: number; storeItemCount?: number };

export function CategoriesManager() {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seedingDefaults, setSeedingDefaults] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<CategoryRow | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [nameEn, setNameEn] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [showOnHome, setShowOnHome] = useState(false);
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

  const resetForm = () => {
    setNameEn('');
    setSortOrder(String(categories.length + 1));
    setShowOnHome(false);
    setImageUrl('');
    setUploadStats(null);
    setError(null);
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
        name: { en: nameEn.trim(), kn: '' },
        imageUrl: imageUrl.trim(),
        sortOrder: Number(sortOrder) || 1,
        isActive: true,
        showOnHome,
        updatedAt: new Date().toISOString(),
      });
      setToast(`Saved "${nameEn.trim()}" (Kannada auto-translated on server).`);
      resetForm();
      setSheetOpen(false);
      await loadCategories();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMissingDefaults = async () => {
    const existingIds = new Set(categories.map((c) => c.id.toLowerCase()));
    const missing = EXPANDED_DEFAULT_CATEGORIES.filter(
      (c) => findMatchingCategoryId(c, existingIds) === null
    );
    if (missing.length === 0) {
      setToast('All expanded default categories are already synced.');
      return;
    }
    setSeedingDefaults(true);
    setError(null);
    try {
      const nowIso = new Date().toISOString();
      await Promise.all(
        missing.map((cat) =>
          upsertAdminData('categories', cat.id, {
            name: { en: cat.en, kn: cat.kn },
            imageUrl: '',
            iconKey: cat.iconKey,
            sortOrder: cat.sortOrder,
            isActive: cat.isActive,
            showOnHome: cat.showOnHome,
            updatedAt: nowIso,
          })
        )
      );
      setToast(`Synced ${missing.length} missing default categories.`);
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sync default categories.');
    } finally {
      setSeedingDefaults(false);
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

  const existingIds = new Set(categories.map((c) => c.id.toLowerCase()));
  const missingDefaultsCount = EXPANDED_DEFAULT_CATEGORIES.filter(
    (c) => findMatchingCategoryId(c, existingIds) === null
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-line bg-surface p-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-[1.5] text-ink">
            Categories
          </h2>
          <p className="text-xs leading-[1.5] text-muted tabular-nums">
            {categories.length} active · Kannada labels auto-translate on save
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {missingDefaultsCount > 0 && (
            <button
              type="button"
              disabled={seedingDefaults}
              onClick={() => void handleAddMissingDefaults()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line-strong bg-surface-subtle px-3 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4 text-accent-ink" strokeWidth={1.75} aria-hidden="true" />
              <span>{seedingDefaults ? 'Syncing...' : `Sync Default Categories (${missingDefaultsCount})`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              resetForm();
              setSheetOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-hover"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Add Category</span>
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-surface px-4 py-2.5 text-xs font-semibold text-success">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      {error && !sheetOpen && (
        <p role="alert" className="rounded-xl bg-danger-surface p-3 text-xs font-semibold text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <ProductListSkeleton count={4} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(() => {
              const totalPages = Math.max(1, Math.ceil(categories.length / pageSize));
              const safePage = Math.min(currentPage, totalPages);
              const start = (safePage - 1) * pageSize;
              return categories.slice(start, start + pageSize).map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {cat.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={cat.imageUrl}
                        alt={cat.name?.en}
                        className="h-11 w-11 shrink-0 rounded-xl border border-line object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-xs font-bold text-muted tabular-nums">
                        #{cat.sortOrder}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold leading-[1.5] text-ink">
                        {cat.name?.en}
                      </p>
                      <p className="truncate text-xs leading-[1.5] text-muted">
                        {cat.name?.kn}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeletingTarget(cat)}
                    aria-label={`Delete category ${cat.name?.en || cat.id}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-danger-surface hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              ));
            })()}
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

      <ActionBottomSheet
        open={sheetOpen}
        onClose={() => {
          if (!saving && !uploading) setSheetOpen(false);
        }}
        busy={saving || uploading}
        title="Add Category"
        subtitle="Enter the English name once — Kannada is auto-translated on save."
        footer={
          <button
            type="submit"
            form="add-category-form"
            disabled={saving || uploading}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save Category'}</span>
          </button>
        }
      >
        <form id="add-category-form" onSubmit={handleSaveCategory} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
              Category Name (English) *
            </span>
            <input
              id="category-name-en"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g. Fruits, Gifts, Stationery"
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
              Sort Order *
            </span>
            <input
              id="category-sort-order"
              type="number"
              min={1}
              required
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
            />
          </label>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl bg-surface-subtle px-3 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              checked={showOnHome}
              onChange={(e) => setShowOnHome(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-brand dark:accent-accent"
            />
            <span>Feature in Home 2×4 quick grid</span>
          </label>

          <div className="space-y-2">
            <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-subtle px-4 text-xs font-semibold text-ink hover:bg-canvas">
              <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{uploading ? 'Compressing & Uploading...' : 'Upload Image (Auto WebP < 80KB)'}</span>
              <input
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {uploadStats && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {uploadStats}
              </span>
            )}

            {imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt="Category preview"
                className="h-16 w-16 rounded-xl border border-line object-cover"
              />
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-danger-surface p-2.5 text-xs font-semibold text-danger">
              {error}
            </p>
          )}
        </form>
      </ActionBottomSheet>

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
