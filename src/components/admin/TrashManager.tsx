'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { TableSkeleton } from '@/components/common/HyloSkeletons';
import {
  StickyBar,
  StickyBulkActionBar,
  StickyContainer,
} from '@/components/common/StickyActionSystem';
import type { TrashEntityType, TrashRecord } from '@/lib/trash/soft-delete.server';

interface TrashManagerProps {
  onDataChanged?: () => void;
}

const TYPE_LABELS: Record<TrashEntityType, string> = {
  category: 'Category',
  subcategory: 'Subcategory',
  brand: 'Brand',
  attribute: 'Attribute',
  master_item: 'Master SKU',
  store: 'Store',
  promotional_offer: 'Offer / Coupon',
};

export function TrashManager({ onDataChanged }: TrashManagerProps) {
  const [items, setItems] = useState<TrashRecord[]>([]);
  const [activeCategories, setActiveCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [canPermanentDelete, setCanPermanentDelete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<'all' | '7d' | '30d'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState<number>(0);

  const [previewItem, setPreviewItem] = useState<{
    item: TrashRecord;
    linked?: { linkedCount: number; linkedMasterCount: number; linkedStoreItemCount: number; sampleNames: string[] };
  } | null>(null);

  const [restoreTarget, setRestoreTarget] = useState<TrashRecord | null>(null);
  const [collisionPrompt, setCollisionPrompt] = useState<{
    item: TrashRecord;
    conflictId: string;
    conflictName: string;
    resolution: 'rename' | 'merge' | 'overwrite';
    newNameEn: string;
  } | null>(null);

  const [permDeleteTarget, setPermDeleteTarget] = useState<TrashRecord | null>(null);
  const [reassignCategoryId, setReassignCategoryId] = useState<string>('');
  const [bulkActionModal, setBulkActionModal] = useState<'restore' | 'permanent_delete' | null>(null);

  const loadTrash = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/trash?status=IN_TRASH', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load Trash.');
      setItems(Array.isArray(data.items) ? data.items : []);
      setActiveCategories(Array.isArray(data.activeCategories) ? data.activeCategories : []);
      setCanPermanentDelete(Boolean(data.permissions?.canPermanentDeleteTrash));
      setNowMs(Date.now());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Trash.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadTrash();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadTrash]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const cutoff =
      nowMs > 0 && dateRange === '7d'
        ? nowMs - 7 * 86400000
        : nowMs > 0 && dateRange === '30d'
          ? nowMs - 30 * 86400000
          : 0;
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.entityType !== typeFilter) return false;
      if (cutoff > 0 && Date.parse(item.deletedAt || '') < cutoff) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.entityId.toLowerCase().includes(q) ||
        item.deletedByEmail.toLowerCase().includes(q) ||
        item.deleteReason.toLowerCase().includes(q)
      );
    });
  }, [items, typeFilter, dateRange, searchTerm, nowMs]);

  const groupedCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const i of items) {
      counts[i.entityType] = (counts[i.entityType] || 0) + 1;
    }
    return counts;
  }, [items]);

  const handleOpenPreview = async (item: TrashRecord) => {
    setPreviewItem({ item });
    try {
      const res = await apiFetch('/api/v1/admin/trash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', trashId: item.id }),
      });
      const data = await res.json();
      if (res.ok && data.linked) {
        setPreviewItem({ item, linked: data.linked });
      }
    } catch {
      // keep basic item preview
    }
  };

  const executeRestore = async (
    item: TrashRecord,
    opts?: { collisionResolution?: 'rename' | 'merge' | 'overwrite'; newNameEn?: string }
  ) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/trash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'restore',
          trashId: item.id,
          ...(opts?.collisionResolution ? { collisionResolution: opts.collisionResolution } : {}),
          ...(opts?.newNameEn ? { newNameEn: opts.newNameEn } : {}),
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.code === 'RESTORE_COLLISION') {
        setRestoreTarget(null);
        setCollisionPrompt({
          item,
          conflictId: data.conflictId,
          conflictName: data.conflictName,
          resolution: 'rename',
          newNameEn: `${item.name} (Restored)`,
        });
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Restore failed.');

      const first = data.restored?.[0];
      setRestoreTarget(null);
      setCollisionPrompt(null);
      setFeedback(
        `Restored "${first?.name || item.name}" (${first?.linkedCount ?? item.linkedCount} linked record(s) intact).`
      );
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      await loadTrash();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  const executePermanentDelete = async (item: TrashRecord, typedText?: string) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/trash', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trashId: item.id,
          confirmationText: typedText || item.name,
          ...(reassignCategoryId ? { reassignCategoryId } : {}),
          forceDeleteWithLinks: !reassignCategoryId && item.linkedCount > 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Permanent delete failed.');

      setPermDeleteTarget(null);
      setReassignCategoryId('');
      setFeedback(
        `Permanently deleted "${item.name}".${
          data.totalReassigned > 0 ? ` Reassigned ${data.totalReassigned} linked items.` : ''
        }`
      );
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      await loadTrash();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Permanent delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const executeBulkAction = async (typedText?: string) => {
    if (selectedIds.length === 0 || !bulkActionModal) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      if (bulkActionModal === 'restore') {
        const res = await apiFetch('/api/v1/admin/trash', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'bulk_restore', trashIds: selectedIds }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Bulk restore failed.');
        setFeedback(
          `Restored ${data.restored?.length || 0} item(s).${
            data.collisions?.length ? ` ${data.collisions.length} skipped due to name/slug collisions.` : ''
          }`
        );
      } else {
        const res = await apiFetch('/api/v1/admin/trash', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trashIds: selectedIds,
            confirmationText: typedText || 'DELETE',
            forceDeleteWithLinks: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Bulk permanent delete failed.');
        setFeedback(`Permanently deleted ${data.deletedCount || 0} item(s).`);
      }
      setBulkActionModal(null);
      setSelectedIds([]);
      await loadTrash();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeExpired = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/trash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'purge_expired' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Purge expired failed.');
      setFeedback(`Purged ${data.purgedCount || 0} expired Trash item(s).`);
      await loadTrash();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Purge failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  if (loading) return <TableSkeleton rows={5} />;

  return (
    <StickyContainer hasBottomBar className="space-y-4">
      <StickyBar position="inline-top" ariaLabel="Trash filter controls">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search deleted items, actor, ID..."
                className="w-56 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 py-1.5 pr-3 pl-8 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-[#1E3A8A]/60 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/10"
              />
            </div>

            <BrandedSelectField
              aria-label="Filter by entity type"
              value={typeFilter}
              onChange={setTypeFilter}
              title="Filter by entity type"
              options={[
                { value: 'all', label: `All Types (${items.length})` },
                ...Object.entries(TYPE_LABELS)
                  .filter(([key]) => groupedCounts[key as TrashEntityType])
                  .map(([key, label]) => ({
                    value: key,
                    label: `${label} (${groupedCounts[key as TrashEntityType]})`,
                  })),
              ]}
              searchable
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
            />

            <BrandedSelectField
              aria-label="Filter by deletion date"
              value={dateRange}
              onChange={(range) => setDateRange(range as 'all' | '7d' | '30d')}
              title="Filter by deletion date"
              options={[
                { value: 'all', label: 'All Dates' },
                { value: '7d', label: 'Last 7 days' },
                { value: '30d', label: 'Last 30 days' },
              ]}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="flex items-center gap-2">
            {canPermanentDelete && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePurgeExpired()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Purge Expired
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadTrash()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>
      </StickyBar>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <Trash2 className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">Recycle Bin is empty</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Soft-deleted categories, Master SKUs, stores, and offers appear here cleanly for recovery before retention expiry.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const daysLeft = nowMs > 0
              ? Math.max(0, Math.ceil((Date.parse(item.purgeAt || '') - nowMs) / 86400000))
              : 0;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(item.id)}
                    onChange={() => toggleSelect(item.id)}
                    aria-label={`Select ${item.name}`}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-700"
                  />
                  <div className="min-w-0 flex-1 break-words">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="shrink-0 rounded-full bg-blue-50 dark:bg-blue-950/45 px-2 py-0.5 text-xs font-semibold text-[#1E3A8A] dark:text-blue-300">
                        {TYPE_LABELS[item.entityType] || item.entityType}
                      </span>
                      <p className="min-w-0 break-words text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </p>
                      {item.linkedCount > 0 && (
                        <span className="shrink-0 rounded-full bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                          {item.linkedCount} linked record(s)
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 break-words text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      Deleted by <strong className="break-all">{item.deletedByEmail}</strong> on{' '}
                      {new Date(item.deletedAt).toLocaleString()} • Expires in{' '}
                      <strong className={daysLeft <= 3 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-800 dark:text-slate-200'}>
                        {daysLeft} day(s)
                      </strong>
                    </p>
                    {item.deleteReason && (
                      <p className="mt-1 break-words text-xs text-slate-500 dark:text-slate-400">
                        Reason: {item.deleteReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void handleOpenPreview(item)}
                    className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreTarget(item)}
                    className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    Restore
                  </button>
                  {canPermanentDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        setReassignCategoryId('');
                        setPermDeleteTarget(item);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      Delete Forever
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <ConfirmModal
          open={Boolean(previewItem)}
          onClose={() => setPreviewItem(null)}
          onConfirm={() => {
            const target = previewItem.item;
            setPreviewItem(null);
            setRestoreTarget(target);
          }}
          severity="info"
          title={`Trash Preview: ${previewItem.item.name}`}
          entityName={`${TYPE_LABELS[previewItem.item.entityType]} • ID: ${previewItem.item.entityId}`}
          description="Inspect preserved attributes, foreign-key references, and linked products before restoring."
          impactSummary={`Linked records preserved: ${
            previewItem.linked?.linkedCount ?? previewItem.item.linkedCount
          } (${previewItem.linked?.linkedMasterCount ?? previewItem.item.linkedMasterCount ?? 0} Master SKUs, ${
            previewItem.linked?.linkedStoreItemCount ?? previewItem.item.linkedStoreItemCount ?? 0
          } Store listings).`}
          affectedItems={previewItem.linked?.sampleNames}
          confirmLabel="Restore Item"
          cancelLabel="Close"
        />
      )}

      {/* Restore Confirmation Modal */}
      <ConfirmModal
        open={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        onConfirm={() => {
          if (restoreTarget) return executeRestore(restoreTarget);
        }}
        busy={busy}
        severity="info"
        title={`Restore "${restoreTarget?.name || ''}"?`}
        entityName={restoreTarget?.entityId}
        description="Restoring returns this record with its original ID, hierarchy, attributes, and re-links all associated products cleanly."
        impactSummary={
          restoreTarget && restoreTarget.linkedCount > 0
            ? `${restoreTarget.linkedCount} linked product(s) will immediately become visible again to shoppers and sellers.`
            : undefined
        }
        confirmLabel="Restore Now"
      />

      {/* Collision Resolution Modal */}
      {collisionPrompt && (
        <ConfirmModal
          open={Boolean(collisionPrompt)}
          onClose={() => setCollisionPrompt(null)}
          onConfirm={() =>
            executeRestore(collisionPrompt.item, {
              collisionResolution: collisionPrompt.resolution,
              newNameEn: collisionPrompt.newNameEn,
            })
          }
          busy={busy}
          severity="warning"
          title={`Collision Detected Restoring "${collisionPrompt.item.name}"`}
          entityName={`Conflicts with: ${collisionPrompt.conflictName} (${collisionPrompt.conflictId})`}
          description="Another active item with this name or slug already exists. Choose how to resolve safely:"
          confirmLabel="Apply Resolution & Restore"
        >
          <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3 text-xs">
            <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <input
                type="radio"
                checked={collisionPrompt.resolution === 'rename'}
                onChange={() => setCollisionPrompt({ ...collisionPrompt, resolution: 'rename' })}
              />
              Restore with a new name & slug
            </label>
            {collisionPrompt.resolution === 'rename' && (
              <input
                type="text"
                value={collisionPrompt.newNameEn}
                onChange={(e) => setCollisionPrompt({ ...collisionPrompt, newNameEn: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
            )}
            {collisionPrompt.item.entityType === 'category' && (
              <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                <input
                  type="radio"
                  checked={collisionPrompt.resolution === 'merge'}
                  onChange={() => setCollisionPrompt({ ...collisionPrompt, resolution: 'merge' })}
                />
                Merge linked products into existing &ldquo;{collisionPrompt.conflictName}&rdquo;
              </label>
            )}
            <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <input
                type="radio"
                checked={collisionPrompt.resolution === 'overwrite'}
                onChange={() => setCollisionPrompt({ ...collisionPrompt, resolution: 'overwrite' })}
              />
              Restore & overwrite existing metadata (keep original ID)
            </label>
          </div>
        </ConfirmModal>
      )}

      {/* Permanent Delete Safeguard Modal (Two-Step + Typed Confirmation + Reassign Option) */}
      <ConfirmModal
        open={Boolean(permDeleteTarget)}
        onClose={() => setPermDeleteTarget(null)}
        onConfirm={(extra) => {
          if (permDeleteTarget) return executePermanentDelete(permDeleteTarget, extra?.typedText);
        }}
        busy={busy}
        severity="irreversible"
        requireTwoStep
        stepTwoLabel="Review Impact & Continue"
        requiredTypedText={permDeleteTarget?.name}
        typedInputLabel={`Type "${permDeleteTarget?.name || ''}" to permanently destroy this record:`}
        title={`Permanently delete "${permDeleteTarget?.name || ''}"?`}
        entityName={permDeleteTarget?.entityId}
        description="Permanent deletion removes the record forever and logs an immutable audit event."
        impactSummary={
          permDeleteTarget && permDeleteTarget.linkedCount > 0
            ? `WARNING: ${permDeleteTarget.linkedCount} linked Master/Seller records exist! Choose a reassignment category below or force deletion.`
            : 'No linked product records reference this item.'
        }
        confirmLabel="Permanently Delete"
      >
        {permDeleteTarget?.entityType === 'category' && permDeleteTarget.linkedCount > 0 && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs">
            <label className="mb-1 flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5" />
              Reassign {permDeleteTarget.linkedCount} linked product(s) to:
            </label>
            <BrandedSelectField
              value={reassignCategoryId}
              onChange={setReassignCategoryId}
              title="Reassign linked products to a category"
              placeholder="-- Force delete without reassignment --"
              searchable
              options={[
                { value: '', label: '-- Force delete without reassignment --' },
                ...activeCategories
                  .filter((category) => category.id !== permDeleteTarget.entityId)
                  .map((category) => ({
                    value: category.id,
                    label: `${category.name} (${category.id})`,
                  })),
              ]}
              className="w-full rounded-lg border border-amber-300 dark:border-amber-700/60 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
            />
          </div>
        )}
      </ConfirmModal>

      {/* Bulk Restore / Permanent Delete Modal */}
      <ConfirmModal
        open={Boolean(bulkActionModal)}
        onClose={() => setBulkActionModal(null)}
        onConfirm={(extra) => executeBulkAction(extra?.typedText)}
        busy={busy}
        severity={bulkActionModal === 'permanent_delete' ? 'irreversible' : 'info'}
        requireTwoStep={bulkActionModal === 'permanent_delete'}
        requiredTypedText={bulkActionModal === 'permanent_delete' ? 'DELETE' : undefined}
        title={
          bulkActionModal === 'permanent_delete'
            ? `Permanently delete ${selectedIds.length} Trash items?`
            : `Restore ${selectedIds.length} Trash items?`
        }
        description={
          bulkActionModal === 'permanent_delete'
            ? 'All selected items will be removed forever. Type DELETE to confirm.'
            : 'Selected items and their linked relationships will be restored immediately.'
        }
        affectedItems={items
          .filter((i) => selectedIds.includes(i.id))
          .map((i) => `${TYPE_LABELS[i.entityType]}: ${i.name} (${i.linkedCount} linked)`)}
        confirmLabel={bulkActionModal === 'permanent_delete' ? 'Delete All Permanently' : 'Restore Selected'}
      />

      <StickyBulkActionBar
        selectedCount={selectedIds.length}
        itemLabel="trash items selected"
        aboveDock
        onClear={() => setSelectedIds([])}
      >
        <button
          type="button"
          onClick={() => setBulkActionModal('restore')}
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Bulk Restore
        </button>
        {canPermanentDelete && (
          <button
            type="button"
            onClick={() => setBulkActionModal('permanent_delete')}
            className="inline-flex items-center gap-1 rounded-xl bg-red-700 px-3 py-1.5 text-xs font-bold text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Bulk Permanent Delete
          </button>
        )}
      </StickyBulkActionBar>
    </StickyContainer>
  );
}
