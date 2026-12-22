'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Eye,
  PauseCircle,
  Pencil,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Store as StoreIcon,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { BrandedPickerTrigger, BrandedSelectionSheet } from '@/components/common/BrandedSelectionSheet';
import { broadcastPublicConfigChange } from '@/components/common/PublicConfigProvider';
import { STORE_VERTICALS } from '@/lib/store/verticals';
import {
  buildPendingDiffEntries,
  formatStoreTimestamp,
  hasActivePendingChanges,
} from '@/lib/store/pending-changes';
import type { StoreApprovalHistoryEntry, StoreApprovalStatus } from '@/types/platform';
import { GlowBadge, GlowSection } from '@/components/common/GlowSystem';
import { TableSkeleton } from '@/components/common/HyloSkeletons';
import { CodeText } from '@/components/common/CodeText';
import {
  StickyBar,
  StickyBulkActionBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';

interface StoreRow {
  id: string;
  name?: { en?: string; kn?: string };
  ownerName?: string;
  ownerEmail?: string;
  phone?: string;
  upiId?: string;
  storeCategory?: string;
  cityId?: string;
  pincodes?: string[];
  addressLine?: string;
  logoUrl?: string;
  bannerUrl?: string;
  hasOwnDelivery?: boolean;
  deliveryFee?: number;
  freeDeliveryMinCart?: number;
  minOrderValue?: number;
  pickupPrepMinutes?: number;
  selfPickupEnabled?: boolean;
  closedNote?: string;
  manualOverride?: { mode?: 'open' | 'closed' } | null;
  place?: {
    addressLine?: string;
    landmark?: string;
    openingHours?: string;
    googleMapsUrl?: string;
  } | null;
  isApproved?: boolean;
  isActive?: boolean;
  approvalStatus: StoreApprovalStatus;
  hasPendingChanges?: boolean;
  pendingChanges?: Record<string, unknown>;
  pendingChangesMeta?: {
    status?: string;
    submittedAt?: string;
    submittedBy?: string;
    submittedByEmail?: string;
    changeCount?: number;
    changedFields?: string[];
    adminNote?: string;
    reviewedAt?: string;
    reviewedByEmail?: string;
  } | null;
  updatedAt?: string;
  submissionRef?: string;
  requiredProductsSnapshot?: number;
  adminFeedback?: string;
  internalReviewNotes?: string;
  approvalHistory?: StoreApprovalHistoryEntry[];
  duesAmount?: number;
  bankDetails?: {
    accountHolderName?: string;
    accountNumberMasked?: string;
    ifsc?: string;
    ifscCode?: string;
    bankName?: string;
  };
  kycSummary?: {
    registrationType?: 'gst_registered' | 'non_gst';
    gstinMasked?: string;
    panMasked?: string;
    taxVerificationStatus?: string;
    eligibilityOutcome?: string;
    legalOrRegisteredName?: string;
  };
  productStats?: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    customSkus: number;
  };
  storeItems?: Array<{
    id: string;
    name?: { en?: string };
    sellingPrice?: number;
    mrp?: number;
    stockQty?: number;
    status?: string;
    imageUrl?: string;
    isSellerCreated?: boolean;
  }>;
}

type StatusFilter =
  | 'ALL'
  | 'NEEDS_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'SUSPENDED'
  | 'REJECTED'
  | 'ONBOARDING';

export function StoreApprovalsManager({
  onDataChanged,
  initialStatusFilter,
}: {
  onDataChanged?: () => void;
  initialStatusFilter?: StatusFilter;
} = {}) {
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [minProductsRequired, setMinProductsRequired] = useState(10);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatusFilter || 'ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [expandedStoreId, setExpandedStoreId] = useState<string | null>(null);
  const [detailStore, setDetailStore] = useState<StoreRow | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [sellerFeedbackInput, setSellerFeedbackInput] = useState('');
  const [internalNoteInput, setInternalNoteInput] = useState('');
  const [approvePendingProducts, setApprovePendingProducts] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingStoreId, setDeletingStoreId] = useState<string | null>(null);
  const [bulkConfirmAction, setBulkConfirmAction] = useState<'APPROVE' | 'SUSPEND' | null>(null);
  const [pendingActionModal, setPendingActionModal] = useState<{
    store: StoreRow;
    action: 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT' | 'SUSPEND' | 'REACTIVATE';
    isPendingChangesReview: boolean;
  } | null>(null);
  const [editingStore, setEditingStore] = useState<StoreRow | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editVerticalPickerOpen, setEditVerticalPickerOpen] = useState(false);
  const [editOverridePickerOpen, setEditOverridePickerOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    nameEn: '',
    nameKn: '',
    ownerEmail: '',
    phone: '',
    storeCategory: '',
    addressLine: '',
    pincodesRaw: '581205',
    hasOwnDelivery: false,
    deliveryFee: '0',
    freeDeliveryMinCart: '249',
    minOrderValue: '0',
    pickupPrepMinutes: '15',
    selfPickupEnabled: true,
    upiId: '',
    registrationType: 'non_gst' as 'gst_registered' | 'non_gst',
    gstinMasked: '',
    legalOrRegisteredName: '',
    manualOverrideMode: 'auto' as 'auto' | 'open' | 'closed',
    closedNote: '',
  });

  const loadStores = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/stores', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load store applications.');
      setStores(Array.isArray(data.stores) ? data.stores : []);
      if (typeof data.minProductsBeforeSubmission === 'number') {
        setMinProductsRequired(data.minProductsBeforeSubmission);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load store owners.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoading(true);
      void loadStores();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadStores]);

  const openInspector = async (store: StoreRow) => {
    if (expandedStoreId === store.id) {
      setExpandedStoreId(null);
      setDetailStore(null);
      return;
    }
    setExpandedStoreId(store.id);
    setSellerFeedbackInput(store.adminFeedback || '');
    setInternalNoteInput(store.internalReviewNotes || '');
    setLoadingDetail(true);
    try {
      const res = await apiFetch(
        `/api/v1/admin/stores?storeId=${encodeURIComponent(store.id)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.stores)) {
        const match = (data.stores as StoreRow[]).find((s) => s.id === store.id);
        setDetailStore(match || store);
      } else {
        setDetailStore(store);
      }
    } catch {
      setDetailStore(store);
    } finally {
      setLoadingDetail(false);
    }
  };

  const runStoreAction = async (
    targetIds: string[],
    action: 'UNDER_REVIEW' | 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT' | 'SUSPEND' | 'REACTIVATE',
    customFeedback?: string,
    customInternal?: string
  ) => {
    if (targetIds.length === 0) return;
    setBusyId(targetIds[0]);
    setErrorMsg(null);
    setFeedbackBanner(null);
    try {
      const singleTarget =
        targetIds.length === 1
          ? detailStore?.id === targetIds[0]
            ? detailStore
            : stores.find((s) => s.id === targetIds[0])
          : undefined;
      const res = await apiFetch('/api/v1/admin/stores', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(targetIds.length === 1 ? { storeId: targetIds[0] } : { storeIds: targetIds }),
          ...(singleTarget?.updatedAt ? { expectedUpdatedAt: singleTarget.updatedAt } : {}),
          ...(singleTarget?.approvalStatus ? { expectedStatus: singleTarget.approvalStatus } : {}),
          action,
          feedback: customFeedback !== undefined ? customFeedback : sellerFeedbackInput,
          internalNote: customInternal !== undefined ? customInternal : internalNoteInput,
          approvePendingProducts,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        await loadStores();
        onDataChanged?.();
        throw new Error(
          data.error || 'Another admin updated this store just now. The queue has been refreshed.'
        );
      }
      if (!res.ok) throw new Error(data.error || 'Could not update store status.');

      const wasPendingChanges = Boolean(singleTarget && hasActivePendingChanges(singleTarget));
      if (action === 'APPROVE') {
        broadcastPublicConfigChange(
          wasPendingChanges ? 'admin_approve_store_changes' : 'admin_approve_store'
        );
      }

      if (action === 'APPROVE' && singleTarget && wasPendingChanges) {
        setStores((prev) =>
          prev.map((row) =>
            row.id === singleTarget.id
              ? {
                  ...row,
                  approvalStatus: 'APPROVED',
                  isApproved: true,
                  hasPendingChanges: false,
                  pendingChanges: undefined,
                  pendingChangesMeta: null,
                }
              : row
          )
        );
        if (detailStore?.id === singleTarget.id) {
          setDetailStore((prev) =>
            prev
              ? {
                  ...prev,
                  approvalStatus: 'APPROVED',
                  isApproved: true,
                  hasPendingChanges: false,
                  pendingChanges: undefined,
                  pendingChangesMeta: null,
                }
              : null
          );
        }
      }

      setFeedbackBanner(
        data.idempotent
          ? `Already in ${String(data.targetStatus || action).replace(/_/g, ' ')} state (idempotent).`
          : action === 'APPROVE' && wasPendingChanges && singleTarget
            ? `Approved store changes for "${singleTarget.name?.en || singleTarget.id}" — now live across all portals.`
            : (action === 'REQUEST_CHANGES' || action === 'REJECT') &&
                wasPendingChanges &&
                singleTarget
              ? `Recorded change feedback for "${singleTarget.name?.en || singleTarget.id}". Live store remains online.`
              : `Updated ${data.updatedCount || targetIds.length} store(s) -> ${String(
                  data.targetStatus || action
                ).replace(/_/g, ' ')}`
      );
      setSelectedIds([]);
      await loadStores();
      onDataChanged?.();
      if (expandedStoreId && targetIds.includes(expandedStoreId)) {
        const refreshed = await apiFetch(
          `/api/v1/admin/stores?storeId=${encodeURIComponent(expandedStoreId)}`,
          { cache: 'no-store' }
        );
        const detailData = await refreshed.json();
        if (refreshed.ok && Array.isArray(detailData.stores)) {
          setDetailStore(
            (detailData.stores as StoreRow[]).find((s) => s.id === expandedStoreId) || null
          );
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Store action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const openEditStore = (store: StoreRow) => {
    setEditError(null);
    setEditingStore(store);
    setEditForm({
      nameEn: store.name?.en || '',
      nameKn: store.name?.kn || '',
      ownerEmail: store.ownerEmail || '',
      phone: store.phone || '',
      storeCategory: store.storeCategory || '',
      addressLine: store.addressLine || store.place?.addressLine || '',
      pincodesRaw: Array.isArray(store.pincodes) && store.pincodes.length > 0 ? store.pincodes.join(', ') : '581205',
      hasOwnDelivery: Boolean(store.hasOwnDelivery),
      deliveryFee: String(store.deliveryFee ?? 0),
      freeDeliveryMinCart: String(store.freeDeliveryMinCart ?? 249),
      minOrderValue: String(store.minOrderValue ?? 0),
      pickupPrepMinutes: String(store.pickupPrepMinutes ?? 15),
      selfPickupEnabled: store.selfPickupEnabled !== false,
      upiId: store.upiId || '',
      registrationType: store.kycSummary?.registrationType === 'gst_registered' ? 'gst_registered' : 'non_gst',
      gstinMasked: store.kycSummary?.gstinMasked || '',
      legalOrRegisteredName: store.kycSummary?.legalOrRegisteredName || store.ownerName || '',
      manualOverrideMode:
        store.manualOverride?.mode === 'open' || store.manualOverride?.mode === 'closed'
          ? store.manualOverride.mode
          : 'auto',
      closedNote: store.closedNote || '',
    });
  };

  const handleSaveEditStore = async () => {
    if (!editingStore) return;
    if (!editForm.nameEn.trim()) {
      setEditError('English store name is required.');
      return;
    }
    const pincodes = editForm.pincodesRaw
      .split(',')
      .map((p) => p.trim())
      .filter((p) => /^\d{6}$/.test(p));
    if (pincodes.length === 0) {
      setEditError('Enter at least one valid 6-digit pincode (e.g. 581205).');
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    setFeedbackBanner(null);
    try {
      const res = await apiFetch('/api/v1/admin/stores', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'EDIT_STORE',
          storeId: editingStore.id,
          editData: {
            nameEn: editForm.nameEn.trim(),
            nameKn: editForm.nameKn.trim() || editForm.nameEn.trim(),
            ownerEmail: editForm.ownerEmail.trim(),
            phone: editForm.phone.trim(),
            storeCategory: editForm.storeCategory,
            addressLine: editForm.addressLine.trim(),
            pincodes,
            hasOwnDelivery: editForm.hasOwnDelivery,
            deliveryFee: Number(editForm.deliveryFee) || 0,
            freeDeliveryMinCart: Number(editForm.freeDeliveryMinCart) || 0,
            minOrderValue: Number(editForm.minOrderValue) || 0,
            pickupPrepMinutes: Number(editForm.pickupPrepMinutes) || 15,
            selfPickupEnabled: editForm.selfPickupEnabled,
            upiId: editForm.upiId.trim(),
            registrationType: editForm.registrationType,
            gstinMasked: editForm.gstinMasked.trim(),
            legalOrRegisteredName: editForm.legalOrRegisteredName.trim(),
            manualOverrideMode: editForm.manualOverrideMode,
            closedNote: editForm.closedNote.trim(),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update store details.');

      broadcastPublicConfigChange('admin_edit_store');
      setFeedbackBanner(`Updated "${editForm.nameEn.trim()}" and invalidated storefront caches.`);
      const savedId = editingStore.id;
      setEditingStore(null);
      await loadStores();
      onDataChanged?.();
      if (expandedStoreId === savedId) {
        const refreshed = await apiFetch(`/api/v1/admin/stores?storeId=${encodeURIComponent(savedId)}`, {
          cache: 'no-store',
        });
        const detailData = await refreshed.json().catch(() => ({}));
        if (refreshed.ok && Array.isArray(detailData.stores)) {
          setDetailStore((detailData.stores as StoreRow[]).find((s) => s.id === savedId) || null);
        }
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save store.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteStore = async (store: StoreRow) => {
    setBusyId(store.id);
    setErrorMsg(null);
    try {
      const res = await apiFetch(
        `/api/v1/admin/data?resource=stores&id=${encodeURIComponent(store.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete store.');
      setDeletingStoreId(null);
      if (expandedStoreId === store.id) setExpandedStoreId(null);
      setFeedbackBanner(`Deleted store "${store.name?.en || store.id}".`);
      await loadStores();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  const matchesFilter = (s: StoreRow) => {
    const st = s.approvalStatus;
    if (statusFilter === 'NEEDS_REVIEW') return st === 'SUBMITTED' || st === 'UNDER_REVIEW';
    if (statusFilter === 'CHANGES_REQUESTED')
      return st === 'CHANGES_REQUESTED' || hasActivePendingChanges(s);
    if (statusFilter === 'APPROVED') return st === 'APPROVED';
    if (statusFilter === 'SUSPENDED') return st === 'SUSPENDED';
    if (statusFilter === 'REJECTED') return st === 'REJECTED';
    if (statusFilter === 'ONBOARDING') {
      return st === 'DRAFT' || st === 'ONBOARDING_IN_PROGRESS' || st === 'READY_FOR_SUBMISSION';
    }
    return true;
  };

  const tabCounts: Record<StatusFilter, number> = {
    ALL: stores.length,
    NEEDS_REVIEW: stores.filter(
      (s) => s.approvalStatus === 'SUBMITTED' || s.approvalStatus === 'UNDER_REVIEW'
    ).length,
    CHANGES_REQUESTED: stores.filter(
      (s) => s.approvalStatus === 'CHANGES_REQUESTED' || hasActivePendingChanges(s)
    ).length,
    APPROVED: stores.filter((s) => s.approvalStatus === 'APPROVED').length,
    SUSPENDED: stores.filter((s) => s.approvalStatus === 'SUSPENDED').length,
    REJECTED: stores.filter((s) => s.approvalStatus === 'REJECTED').length,
    ONBOARDING: stores.filter(
      (s) =>
        s.approvalStatus === 'DRAFT' ||
        s.approvalStatus === 'ONBOARDING_IN_PROGRESS' ||
        s.approvalStatus === 'READY_FOR_SUBMISSION'
    ).length,
  };
  const pendingChangeRequestsQueue = stores.filter((s) => hasActivePendingChanges(s));

  const q = searchTerm.trim().toLowerCase();
  const visibleStores = stores.filter((s) => {
    if (!matchesFilter(s)) return false;
    if (!q) return true;
    return (
      String(s.name?.en || '').toLowerCase().includes(q) ||
      String(s.name?.kn || '').toLowerCase().includes(q) ||
      String(s.ownerName || '').toLowerCase().includes(q) ||
      String(s.ownerEmail || '').toLowerCase().includes(q) ||
      String(s.phone || '').toLowerCase().includes(q) ||
      String(s.id).toLowerCase().includes(q) ||
      String(s.submissionRef || '').toLowerCase().includes(q)
    );
  });

  const badgeForStatus = (st: StoreApprovalStatus) => {
    switch (st) {
      case 'APPROVED':
        return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
      case 'SUBMITTED':
      case 'UNDER_REVIEW':
        return 'bg-amber-50 text-amber-800 ring-1 ring-amber-300';
      case 'CHANGES_REQUESTED':
        return 'bg-orange-50 text-orange-800 ring-1 ring-orange-200';
      case 'SUSPENDED':
      case 'REJECTED':
        return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  };

  const exportStoresCsv = (subset?: StoreRow[]) => {
    const src = subset && subset.length > 0 ? subset : visibleStores;
    const rows = [
      ['storeId', 'storeName', 'ownerName', 'ownerEmail', 'phone', 'cityId', 'approvalStatus', 'productsTotal'],
      ...src.map((s) => [
        s.id,
        s.name?.en || s.id,
        s.ownerName || '',
        s.ownerEmail || '',
        s.phone || '',
        s.cityId || '',
        s.approvalStatus,
        String(s.productStats?.total ?? 0),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hylodirect-stores.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingStoresQueue = stores.filter(
    (s) =>
      s.approvalStatus === 'SUBMITTED' ||
      s.approvalStatus === 'UNDER_REVIEW' ||
      hasActivePendingChanges(s)
  );

  const openNextPendingStore = (currentId: string) => {
    const remaining = pendingStoresQueue.filter((s) => s.id !== currentId);
    if (remaining.length > 0) {
      void openInspector(remaining[0]);
    }
  };

  return (
    <StickyContainer
      hasBottomBar={selectedIds.length > 0}
      className={`min-w-0 space-y-4 ${selectedIds.length > 0 ? 'pb-24 sm:pb-20' : ''}`}
    >
      <StickyBar position="inline-top" ariaLabel="Store owners search and filters" className="min-w-0 space-y-3">
        {/* Title Row + Compact Utility Toolbar */}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-[#1E3A8A] sm:text-base">
              Store Owners ({stores.length})
            </h2>
            <p className="truncate text-xs text-slate-500">
              Review KYC, UPI &amp; catalogues (min {minProductsRequired} items)
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {pendingStoresQueue.length > 0 && (
              <button
                type="button"
                onClick={() => void openInspector(pendingStoresQueue[0])}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#F59E0B] px-2.5 text-xs font-extrabold text-slate-950 shadow-2xs transition hover:bg-amber-400"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Next ({pendingStoresQueue.length})</span>
              </button>
            )}
            <button
              type="button"
              disabled={visibleStores.length === 0}
              onClick={() => exportStoresCsv()}
              aria-label="Export CSV"
              title="Export CSV"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                void loadStores();
              }}
              aria-label="Refresh stores"
              title="Refresh"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl bg-[#1E3A8A] px-2.5 text-xs font-bold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Single Horizontal Scrollable Status Chip Rail */}
        <div className="relative min-w-0">
        <div
          role="tablist"
          aria-label="Filter stores by status"
          className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto snap-x snap-mandatory pb-0.5 pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {(
            [
              ['ALL', 'All'],
              ['NEEDS_REVIEW', 'Needs Review'],
              ['CHANGES_REQUESTED', 'Changes Requested'],
              ['APPROVED', 'Approved'],
              ['SUSPENDED', 'Suspended'],
              ['REJECTED', 'Rejected'],
              ['ONBOARDING', 'Draft / Onboarding'],
            ] as const
          ).map(([key, label]) => {
            const count = tabCounts[key];
            const isSelected = statusFilter === key;
            const highlightChanges = key === 'CHANGES_REQUESTED' && count > 0;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setStatusFilter(key)}
                className={`inline-flex min-h-[40px] shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-extrabold transition ${
                  isSelected
                    ? highlightChanges
                      ? 'bg-orange-700 text-white shadow-2xs ring-2 ring-orange-300'
                      : 'bg-[#1E3A8A] text-white shadow-2xs'
                    : highlightChanges
                      ? 'border border-orange-300 bg-orange-50 text-orange-900 ring-1 ring-orange-200 hover:bg-orange-100'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{label}</span>
                {count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : highlightChanges
                          ? 'bg-orange-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 h-full w-7 bg-gradient-to-l from-white to-transparent"
        />
        </div>

        {/* Full-Width Search Bar Directly Below Chip Rail */}
        <div className="relative w-full">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search store, owner, email, phone, ID..."
            aria-label="Search stores"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-11 pl-9 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear store search"
              className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </StickyBar>

      {pendingStoresQueue.length > 0 && (
        <GlowSection
          variant="prominent"
          tone="amber"
          className="flex flex-wrap items-center justify-between gap-3 bg-amber-50/55 p-3.5 sm:p-4"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <GlowBadge tone="amber" prominent>
              <Clock className="h-3 w-3" />
              {pendingStoresQueue.length} pending review
            </GlowBadge>
            <p className="text-xs font-semibold text-slate-700">
              {pendingChangeRequestsQueue.length > 0
                ? `${pendingChangeRequestsQueue.length} store change ${
                    pendingChangeRequestsQueue.length === 1 ? 'request' : 'requests'
                  } awaiting approval${
                    tabCounts.NEEDS_REVIEW > 0
                      ? ` · ${tabCounts.NEEDS_REVIEW} new KYC application(s)`
                      : ''
                  }.`
                : 'Submitted store profiles are waiting for KYC, UPI, and catalogue approval.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pendingChangeRequestsQueue.length > 0 && statusFilter !== 'CHANGES_REQUESTED' && (
              <button
                type="button"
                onClick={() => setStatusFilter('CHANGES_REQUESTED')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3 text-xs font-extrabold text-orange-900 hover:bg-orange-100"
              >
                Changes Requested ({tabCounts.CHANGES_REQUESTED})
              </button>
            )}
            <button
              type="button"
              onClick={() => void openInspector(pendingStoresQueue[0])}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
            >
              <Eye className="h-3.5 w-3.5" />
              Inspect Next Store
            </button>
          </div>
        </GlowSection>
      )}

      {feedbackBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
          {feedbackBanner}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadStores();
            }}
            className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-700 shadow-xs"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : visibleStores.length === 0 ? (
        <div className="hd-surface p-8 text-center text-sm text-slate-500">
          No Store Owners match the current search and status filter.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleStores.map((store) => {
            const isExpanded = expandedStoreId === store.id;
            const checked = selectedIds.includes(store.id);
            const isBusy = busyId === store.id;
            const storeHasPendingEdits = hasActivePendingChanges(store);
            const storeDiffEntries = storeHasPendingEdits
              ? buildPendingDiffEntries(
                  store as unknown as Record<string, unknown>,
                  store.pendingChanges
                )
              : [];
            const stats = store.productStats || {
              total: 0,
              pending: 0,
              approved: 0,
              rejected: 0,
              customSkus: 0,
            };

            return (
              <div
                key={store.id}
                className={`hd-surface p-4 sm:p-5 ${
                  storeHasPendingEdits ? 'ring-1 ring-orange-200' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked
                            ? [...prev, store.id]
                            : prev.filter((x) => x !== store.id)
                        )
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300"
                    />
                    {store.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={store.logoUrl}
                        alt={store.name?.en || store.id}
                        className="h-11 w-11 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-[#1E3A8A]">
                        <StoreIcon className="h-5 w-5" />
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {store.name?.en || store.id}
                          {store.name?.kn ? ` (${store.name.kn})` : ''}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeForStatus(
                            store.approvalStatus
                          )}`}
                        >
                          {store.approvalStatus.replace(/_/g, ' ')}
                        </span>
                        {storeHasPendingEdits && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-extrabold text-orange-900 ring-1 ring-orange-300">
                            <Clock className="h-3 w-3 shrink-0" />
                            {store.pendingChangesMeta?.status === 'changes_requested'
                              ? 'Changes Requested'
                              : `Pending Changes (${storeDiffEntries.length || store.pendingChangesMeta?.changeCount || 1})`}
                          </span>
                        )}
                        {store.submissionRef && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
                            <CodeText>{store.submissionRef}</CodeText>
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-slate-600">
                        {[
                          store.ownerName ? `Owner: ${store.ownerName}` : null,
                          store.ownerEmail || null,
                          store.phone || null,
                          store.cityId || null,
                          store.storeCategory || null,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          Products: {stats.total} / {store.requiredProductsSnapshot || minProductsRequired} (
                          {stats.approved} live, {stats.pending} pending, {stats.customSkus} custom SKUs)
                        </span>
                        {store.kycSummary && (
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 font-bold text-[#1E3A8A]">
                            {store.kycSummary.registrationType === 'gst_registered'
                              ? `GSTIN: ${store.kycSummary.gstinMasked || 'Submitted'}`
                              : `PAN: ${store.kycSummary.panMasked || 'Submitted'}`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:flex-nowrap">
                    <button
                      type="button"
                      onClick={() => void openInspector(store)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-[#1E3A8A] bg-white px-2.5 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A]/5 sm:flex-initial sm:px-3"
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{isExpanded ? 'Hide' : 'Inspect'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditStore(store)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 sm:flex-initial sm:px-3"
                    >
                      <Pencil className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" />
                      <span className="whitespace-nowrap">Edit Store</span>
                    </button>

                    {storeHasPendingEdits ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setPendingActionModal({
                            store,
                            action: 'APPROVE',
                            isPendingChangesReview: true,
                          })
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-emerald-700 px-2.5 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 sm:flex-initial sm:px-3"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Approve Changes</span>
                      </button>
                    ) : store.approvalStatus === 'SUSPENDED' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setPendingActionModal({
                            store,
                            action: 'REACTIVATE',
                            isPendingChangesReview: false,
                          })
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-emerald-700 px-2.5 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 sm:flex-initial sm:px-3"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Resume</span>
                      </button>
                    ) : store.approvalStatus !== 'APPROVED' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setPendingActionModal({
                            store,
                            action: 'APPROVE',
                            isPendingChangesReview: false,
                          })
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-[#10B981] px-2.5 text-xs font-extrabold text-white hover:bg-emerald-600 disabled:opacity-50 sm:flex-initial sm:px-3"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Approve</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setPendingActionModal({
                            store,
                            action: 'SUSPEND',
                            isPendingChangesReview: false,
                          })
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50 sm:flex-initial sm:px-3"
                      >
                        <PauseCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>Suspend</span>
                      </button>
                    )}

                  </div>
                </div>

                {/* Full Review & Inspector Drawer */}
                {isExpanded && (
                  <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                    {loadingDetail ? (
                      <TableSkeleton rows={3} />
                    ) : (
                      (() => {
                        const det = detailStore || store;
                        const detHasPending = hasActivePendingChanges(det);
                        const diffEntries = detHasPending
                          ? buildPendingDiffEntries(
                              det as unknown as Record<string, unknown>,
                              det.pendingChanges
                            )
                          : [];
                        const textDiffs = diffEntries.filter((d) => !d.isImage);
                        const imageDiffs = diffEntries.filter((d) => d.isImage);
                        const submittedLabel = formatStoreTimestamp(
                          det.pendingChangesMeta?.submittedAt,
                          'en'
                        );
                        const submitterLabel =
                          det.pendingChangesMeta?.submittedByEmail ||
                          det.ownerEmail ||
                          det.ownerName ||
                          'Store Owner';

                        return (
                          <div className="space-y-4">
                            {detHasPending && det.pendingChanges && (
                              <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/85 p-3.5 sm:p-4">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-xs font-extrabold uppercase tracking-wide text-amber-950">
                                        Requested Store Changes ({diffEntries.length})
                                      </p>
                                      {det.pendingChangesMeta?.status === 'changes_requested' && (
                                        <span className="rounded-full bg-orange-200 px-2 py-0.5 text-[11px] font-extrabold text-orange-950">
                                          Changes Requested
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-0.5 text-xs text-amber-900">
                                      Submitted {submittedLabel || 'recently'} · By{' '}
                                      <span className="font-semibold">{submitterLabel}</span>
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        setPendingActionModal({
                                          store: det,
                                          action: 'APPROVE',
                                          isPendingChangesReview: true,
                                        })
                                      }
                                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-extrabold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                                      <span>Approve Changes</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        setPendingActionModal({
                                          store: det,
                                          action: 'REQUEST_CHANGES',
                                          isPendingChangesReview: true,
                                        })
                                      }
                                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 text-xs font-extrabold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                                    >
                                      <ShieldAlert className="h-4 w-4 shrink-0" />
                                      <span>Request Changes / Reject</span>
                                    </button>
                                  </div>
                                </div>

                                {det.pendingChangesMeta?.adminNote && (
                                  <div className="rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs text-orange-950">
                                    <span className="font-extrabold">Previous Admin Note:</span>{' '}
                                    {det.pendingChangesMeta.adminNote}
                                  </div>
                                )}

                                {imageDiffs.length > 0 && (
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    {imageDiffs.map((imgDiff) => {
                                      const isBanner = imgDiff.imageKind === 'banner';
                                      const boxClass = isBanner
                                        ? 'h-20 w-36 rounded-xl'
                                        : 'h-16 w-16 rounded-xl';
                                      return (
                                        <div
                                          key={imgDiff.key}
                                          className="rounded-xl border border-amber-200 bg-white p-3"
                                        >
                                          <p className="text-xs font-extrabold text-slate-900">
                                            {imgDiff.label}
                                          </p>
                                          <div className="mt-2 flex flex-wrap items-start gap-3">
                                            <div className="space-y-1">
                                              <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                                Current Live
                                              </span>
                                              {imgDiff.currentUrl ? (
                                                // eslint-disable-next-line @next/next/no-img-element
                                                <img
                                                  src={imgDiff.currentUrl}
                                                  alt={`Current ${imgDiff.label}`}
                                                  className={`${boxClass} border border-slate-200 object-cover`}
                                                />
                                              ) : (
                                                <div
                                                  className={`${boxClass} flex items-center justify-center border border-dashed border-slate-300 bg-slate-50 px-2 text-center text-[11px] font-semibold text-slate-500`}
                                                >
                                                  {isBanner ? 'No banner' : 'No logo'}
                                                </div>
                                              )}
                                            </div>
                                            <div className="space-y-1">
                                              <span className="block text-[11px] font-extrabold uppercase tracking-wide text-emerald-700">
                                                Requested New
                                              </span>
                                              {imgDiff.requestedUrl ? (
                                                // eslint-disable-next-line @next/next/no-img-element
                                                <img
                                                  src={imgDiff.requestedUrl}
                                                  alt={`Requested ${imgDiff.label}`}
                                                  className={`${boxClass} border-2 border-emerald-400 object-cover shadow-2xs`}
                                                />
                                              ) : (
                                                <div
                                                  className={`${boxClass} flex items-center justify-center border border-dashed border-rose-300 bg-rose-50 px-2 text-center text-[11px] font-bold text-rose-700`}
                                                >
                                                  Removed
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {textDiffs.length > 0 && (
                                  <div className="grid gap-2 text-xs sm:grid-cols-2">
                                    {textDiffs.map((entry) => (
                                      <div
                                        key={entry.key}
                                        className="min-w-0 rounded-xl border border-amber-200/80 bg-white px-3 py-2.5"
                                      >
                                        <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                                          {entry.label}
                                        </p>
                                        <div className="mt-1.5 space-y-1">
                                          <p className="break-words text-slate-500">
                                            <span className="font-bold text-slate-600">Current:</span>{' '}
                                            <span className="line-through">{entry.currentValue}</span>
                                          </p>
                                          <p className="break-words font-bold text-emerald-800">
                                            <span className="text-amber-800">Requested:</span>{' '}
                                            {entry.requestedValue}
                                          </p>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {diffEntries.length === 0 && (
                                  <p className="rounded-xl bg-white px-3 py-2 text-xs font-medium text-slate-600">
                                    Pending payload matches live store values. Approving will clear the
                                    pending flag cleanly.
                                  </p>
                                )}
                              </div>
                            )}
                            <div className="grid gap-4 sm:grid-cols-2">
                              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                                <p className="font-bold text-[#1E3A8A]">Store & Settlement Info</p>
                                <p>ID: <CodeText>{det.id}</CodeText></p>
                                <p>
                                  Address: {det.place?.addressLine || det.addressLine || '—'} (
                                  {(det.pincodes || []).join(', ')})
                                </p>
                                <p>UPI: <strong className="font-code-id">{det.upiId || '—'}</strong></p>
                                {det.bankDetails?.accountNumberMasked && (
                                  <p>
                                    Bank: {det.bankDetails.bankName || '—'} • {det.bankDetails.accountNumberMasked}{' '}
                                    ({det.bankDetails.ifsc || det.bankDetails.ifscCode || '—'})
                                  </p>
                                )}
                                <p>
                                  Delivery:{' '}
                                  {det.hasOwnDelivery
                                    ? `Own Delivery (₹${det.deliveryFee ?? 0}, Free > ₹${det.freeDeliveryMinCart ?? 0})`
                                    : 'Pickup / System Runner'}
                                </p>
                              </div>

                              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                                <p className="font-bold text-[#1E3A8A]">KYC & Verification Status</p>
                                <p>
                                  Pathway:{' '}
                                  {det.kycSummary?.registrationType === 'gst_registered'
                                    ? 'GST Registered Business'
                                    : det.kycSummary?.registrationType === 'non_gst'
                                      ? 'PAN-Based Non-GST'
                                      : 'Legacy / Not specified'}
                                </p>
                                <p>
                                  Legal / Registered Name: {det.kycSummary?.legalOrRegisteredName || det.ownerName || '—'}
                                </p>
                                <p>Tax Status: {det.kycSummary?.taxVerificationStatus || '—'}</p>
                                <p>Eligibility Outcome: {det.kycSummary?.eligibilityOutcome || '—'}</p>
                              </div>
                            </div>

                            {/* Store Product Preview */}
                            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                              <p className="mb-2 text-xs font-bold text-[#1E3A8A]">
                                Store Product Catalogue ({det.storeItems?.length ?? stats.total} items)
                              </p>
                              {det.storeItems && det.storeItems.length > 0 ? (
                                <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
                                  {det.storeItems.map((it) => (
                                    <div
                                      key={it.id}
                                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs"
                                    >
                                      <div className="flex min-w-0 items-center gap-2">
                                        {it.imageUrl ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            src={it.imageUrl}
                                            alt={it.name?.en || it.id}
                                            className="h-9 w-9 shrink-0 rounded-lg object-cover"
                                          />
                                        ) : (
                                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-xs text-slate-500">
                                            No img
                                          </div>
                                        )}
                                        <div className="min-w-0">
                                          <p className="truncate font-bold text-slate-900">
                                            {it.name?.en || it.id}
                                          </p>
                                          <p className="text-xs text-slate-500">
                                            ₹{it.sellingPrice ?? 0} • Stock: {it.stockQty ?? 0}
                                          </p>
                                        </div>
                                      </div>
                                      <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-xs font-bold text-slate-600">
                                        {it.status || 'APPROVED'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs text-slate-500">
                                  No products added to this store yet.
                                </p>
                              )}
                            </div>

                            {/* Review Controls */}
                            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600">
                                    Feedback Shown to Seller (required for Request Changes / Reject)
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={sellerFeedbackInput}
                                    onChange={(e) => setSellerFeedbackInput(e.target.value)}
                                    placeholder="Explain what needs correction..."
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600">
                                    Internal Admin Note (Hidden from Seller)
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={internalNoteInput}
                                    onChange={(e) => setInternalNoteInput(e.target.value)}
                                    placeholder="KYC / ops audit note..."
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                  />
                                </div>
                              </div>

                              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={approvePendingProducts}
                                  onChange={(e) => setApprovePendingProducts(e.target.checked)}
                                />
                                Automatically approve pending/draft store products when approving this store
                              </label>

                              <StickyBar position="inline-top" ariaLabel="Store approval workflow actions" className="border-[#1E3A8A]/20 bg-white">
                                <div className="space-y-2">
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <StickyButton
                                      variant="success"
                                      loading={isBusy}
                                      onClick={() =>
                                        setPendingActionModal({
                                          store: det,
                                          action: 'APPROVE',
                                          isPendingChangesReview: detHasPending,
                                        })
                                      }
                                      className="min-h-[44px] w-full px-3.5 text-xs"
                                    >
                                      <CheckCircle2 className="h-4 w-4" />{' '}
                                      {detHasPending ? 'Approve Changes' : 'Approve Store'}
                                    </StickyButton>
                                    <StickyButton
                                      variant="accent"
                                      loading={isBusy}
                                      onClick={() =>
                                        setPendingActionModal({
                                          store: det,
                                          action: 'REQUEST_CHANGES',
                                          isPendingChangesReview: detHasPending,
                                        })
                                      }
                                      className="min-h-[44px] w-full px-3 text-xs"
                                    >
                                      <ShieldAlert className="h-4 w-4" /> Request Changes
                                    </StickyButton>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <StickyButton
                                      variant="secondary"
                                      loading={isBusy}
                                      onClick={() => void runStoreAction([store.id], 'UNDER_REVIEW')}
                                      className="min-h-[44px] w-full px-3 text-xs"
                                    >
                                      <Clock className="h-4 w-4" /> Under Review
                                    </StickyButton>
                                    <StickyButton
                                      variant="danger"
                                      loading={isBusy}
                                      onClick={() =>
                                        setPendingActionModal({
                                          store: det,
                                          action: 'REJECT',
                                          isPendingChangesReview: detHasPending,
                                        })
                                      }
                                      className="min-h-[44px] w-full px-3 text-xs"
                                    >
                                      <XCircle className="h-4 w-4" /> Reject
                                    </StickyButton>
                                  </div>
                                  {pendingStoresQueue.some((p) => p.id !== store.id) && (
                                    <StickyButton
                                      variant="ghost"
                                      onClick={() => openNextPendingStore(store.id)}
                                      className="min-h-[40px] w-full px-3 text-xs"
                                    >
                                      Inspect Next Pending Store →
                                    </StickyButton>
                                  )}
                                </div>
                              </StickyBar>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(store.id);
                                    setFeedbackBanner(`Copied Store ID "${store.id}" to clipboard.`);
                                  } catch (error) {
                                    setErrorMsg(
                                      error instanceof Error
                                        ? error.message
                                        : 'Could not copy the Store ID.'
                                    );
                                  }
                                }}
                                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                              >
                                <Copy className="h-4 w-4" />
                                Copy Store ID
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setDeletingStoreId(store.id)}
                                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 text-xs font-extrabold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                              >
                                <Trash2 className="h-4 w-4" />
                                Move to Trash
                              </button>
                            </div>

                            {/* Approval History */}
                            {det.approvalHistory && det.approvalHistory.length > 0 && (
                              <div className="space-y-1.5 text-xs">
                                <p className="font-bold text-slate-600">Approval History</p>
                                {det.approvalHistory.map((h, i) => (
                                  <div
                                    key={`${h.at}_${i}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs"
                                  >
                                    <span>
                                      <strong>{h.status}</strong> by {h.actorEmail || 'Admin'}
                                      {h.note ? ` — "${h.note}"` : ''}
                                      {h.internalNote ? ` (Internal: ${h.internalNote})` : ''}
                                    </span>
                                    <span className="text-slate-400">
                                      {new Date(h.at).toLocaleString()}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <StickyBulkActionBar
        selectedCount={selectedIds.length}
        itemLabel="selected"
        aboveDock
        onClear={() => setSelectedIds([])}
      >
        <StickyButton
          variant="success"
          loading={Boolean(busyId)}
          onClick={() => setBulkConfirmAction('APPROVE')}
          className="min-h-9 shrink-0 px-2.5 py-1 text-xs"
        >
          Approve
        </StickyButton>
        <StickyButton
          variant="danger"
          loading={Boolean(busyId)}
          onClick={() => setBulkConfirmAction('SUSPEND')}
          className="min-h-9 shrink-0 px-2.5 py-1 text-xs"
        >
          Suspend
        </StickyButton>
        <StickyButton
          variant="secondary"
          onClick={() => exportStoresCsv(stores.filter((s) => selectedIds.includes(s.id)))}
          className="min-h-9 shrink-0 px-2.5 py-1 text-xs"
        >
          Export
        </StickyButton>
      </StickyBulkActionBar>

      {/* Edit Store Modal / Bottom Sheet */}
      {editingStore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-store-title"
          className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
        >
          <div className="flex max-h-[90svh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-[#F8FAFC] shadow-2xl sm:max-w-xl sm:rounded-3xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
              <div className="min-w-0">
                <h3 id="edit-store-title" className="truncate text-sm font-extrabold text-slate-950">
                  Edit Store: {editingStore.name?.en || editingStore.id}
                </h3>
                <p className="truncate text-xs font-medium text-slate-500">
                  Updates PublicStoreSummary, audits change &amp; invalidates storefront caches
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStore(null)}
                aria-label="Close edit store dialog"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {editError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {editError}
                </div>
              )}

              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Store Name (English) *
                  </label>
                  <input
                    value={editForm.nameEn}
                    onChange={(e) => setEditForm({ ...editForm, nameEn: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Store Name (ಕನ್ನಡ)
                  </label>
                  <input
                    value={editForm.nameKn}
                    onChange={(e) => setEditForm({ ...editForm, nameKn: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Owner Phone
                  </label>
                  <input
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Owner Contact Email
                  </label>
                  <input
                    type="email"
                    value={editForm.ownerEmail}
                    onChange={(e) => setEditForm({ ...editForm, ownerEmail: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Category / Store Vertical
                  </label>
                  <BrandedPickerTrigger
                    label={
                      STORE_VERTICALS.find((v) => v.id === editForm.storeCategory)?.labelEn ||
                      'Auto-detect from store name/items'
                    }
                    onClick={() => setEditVerticalPickerOpen(true)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Address Line
                  </label>
                  <input
                    value={editForm.addressLine}
                    onChange={(e) => setEditForm({ ...editForm, addressLine: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Service Pincodes (comma-separated)
                  </label>
                  <input
                    value={editForm.pincodesRaw}
                    onChange={(e) => setEditForm({ ...editForm, pincodesRaw: e.target.value })}
                    placeholder="581205"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Pickup ETA (min)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={editForm.pickupPrepMinutes}
                    onChange={(e) => setEditForm({ ...editForm, pickupPrepMinutes: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Shop UPI ID
                  </label>
                  <input
                    value={editForm.upiId}
                    onChange={(e) => setEditForm({ ...editForm, upiId: e.target.value })}
                    placeholder="store@okaxis"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    GSTIN / Tax Ref (Masked or Verified)
                  </label>
                  <input
                    value={editForm.gstinMasked}
                    onChange={(e) => setEditForm({ ...editForm, gstinMasked: e.target.value })}
                    placeholder="29ABCDE1234F1Z5 or Exempt"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Delivery Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.deliveryFee}
                    onChange={(e) => setEditForm({ ...editForm, deliveryFee: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Free Delivery Above (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.freeDeliveryMinCart}
                    onChange={(e) =>
                      setEditForm({ ...editForm, freeDeliveryMinCart: e.target.value })
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Min Order Value (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.minOrderValue}
                    onChange={(e) => setEditForm({ ...editForm, minOrderValue: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                  />
                </div>
                <div className="flex flex-col justify-end gap-2">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={editForm.hasOwnDelivery}
                      onChange={(e) => setEditForm({ ...editForm, hasOwnDelivery: e.target.checked })}
                      className="h-4 w-4 accent-[#1E3A8A]"
                    />
                    Own Store Delivery Enabled
                  </label>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Open / Closed Override
                  </label>
                  <BrandedPickerTrigger
                    label={
                      editForm.manualOverrideMode === 'open'
                        ? 'Force Open (Override)'
                        : editForm.manualOverrideMode === 'closed'
                          ? 'Force Closed (Paused)'
                          : 'Follow Store Schedule'
                    }
                    onClick={() => setEditOverridePickerOpen(true)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Closed / Status Note
                  </label>
                  <input
                    value={editForm.closedNote}
                    onChange={(e) => setEditForm({ ...editForm, closedNote: e.target.value })}
                    placeholder="Optional notice for customers"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingStore(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveEditStore()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <BrandedSelectionSheet
        open={editVerticalPickerOpen}
        onClose={() => setEditVerticalPickerOpen(false)}
        title="Select Store Vertical"
        searchable
        searchPlaceholder="Search category or vertical..."
        value={editForm.storeCategory}
        onChange={(val) => setEditForm({ ...editForm, storeCategory: val })}
        options={[
          { value: '', label: 'Auto-detect', metadata: 'Infer from store name and items' },
          ...STORE_VERTICALS.filter((v) => v.id !== 'all').map((v) => ({
            value: v.id,
            label: v.labelEn,
            secondaryLabel: v.labelKn,
            metadata: v.subtitleEn,
          })),
        ]}
      />

      <BrandedSelectionSheet
        open={editOverridePickerOpen}
        onClose={() => setEditOverridePickerOpen(false)}
        title="Open / Closed Override"
        value={editForm.manualOverrideMode}
        onChange={(val) =>
          setEditForm({
            ...editForm,
            manualOverrideMode: val as 'auto' | 'open' | 'closed',
          })
        }
        options={[
          {
            value: 'auto',
            label: 'Follow Store Schedule',
            metadata: 'Use configured weekly opening hours',
          },
          {
            value: 'open',
            label: 'Force Open (Override)',
            metadata: 'Mark store open immediately for customers',
            badge: 'Open',
            badgeTone: 'emerald',
          },
          {
            value: 'closed',
            label: 'Force Closed (Paused)',
            metadata: 'Pause incoming orders immediately',
            badge: 'Closed',
            badgeTone: 'rose',
          },
        ]}
      />

      <ConfirmModal
        open={Boolean(deletingStoreId)}
        onClose={() => setDeletingStoreId(null)}
        onConfirm={() => {
          const target = stores.find((s) => s.id === deletingStoreId);
          if (target) return handleConfirmDeleteStore(target);
        }}
        busy={Boolean(deletingStoreId && busyId === deletingStoreId)}
        severity="danger"
        title={`Move store "${stores.find((s) => s.id === deletingStoreId)?.name?.en || deletingStoreId || ''}" to Trash?`}
        entityName={deletingStoreId || undefined}
        description="Soft-deleting pauses and hides this store and its products from customers."
        impactSummary={`Store currently has ${
          stores.find((s) => s.id === deletingStoreId)?.productStats?.total ?? 0
        } product listing(s). Prefer Suspend for overdue dues.`}
        recoveryHint="Recoverable from Admin Trash within your retention window."
        confirmLabel="Move Store to Trash"
      />

      <ConfirmModal
        open={Boolean(bulkConfirmAction)}
        onClose={() => setBulkConfirmAction(null)}
        onConfirm={async (extra) => {
          if (!bulkConfirmAction) return;
          await runStoreAction(
            selectedIds,
            bulkConfirmAction,
            bulkConfirmAction === 'SUSPEND' ? extra?.reason || 'Suspended by Admin bulk review' : '',
            ''
          );
          setBulkConfirmAction(null);
        }}
        busy={Boolean(busyId)}
        severity={bulkConfirmAction === 'SUSPEND' ? 'danger' : 'info'}
        title={
          bulkConfirmAction === 'SUSPEND'
            ? `Suspend ${selectedIds.length} selected store(s)?`
            : `Approve ${selectedIds.length} selected store(s)?`
        }
        description={
          bulkConfirmAction === 'SUSPEND'
            ? 'Suspended stores will be immediately paused on Customer storefronts.'
            : 'All selected stores will go live for customers immediately.'
        }
        affectedItems={stores
          .filter((s) => selectedIds.includes(s.id))
          .map((s) => `${s.name?.en || s.id} (${s.approvalStatus})`)}
        showReasonInput={bulkConfirmAction === 'SUSPEND'}
        reasonPlaceholder="Suspension feedback shown to sellers..."
        confirmLabel={bulkConfirmAction === 'SUSPEND' ? 'Suspend Stores' : 'Approve Stores'}
      />

      <ConfirmModal
        open={Boolean(pendingActionModal)}
        onClose={() => setPendingActionModal(null)}
        busy={Boolean(pendingActionModal && busyId === pendingActionModal.store.id)}
        severity={
          pendingActionModal?.action === 'REJECT' || pendingActionModal?.action === 'SUSPEND'
            ? 'danger'
            : pendingActionModal?.action === 'REQUEST_CHANGES'
              ? 'warning'
              : 'info'
        }
        title={
          !pendingActionModal
            ? ''
            : pendingActionModal.action === 'APPROVE'
              ? pendingActionModal.isPendingChangesReview
                ? `Approve pending changes for "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
                : `Approve store "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
              : pendingActionModal.action === 'REQUEST_CHANGES'
                ? pendingActionModal.isPendingChangesReview
                  ? `Request changes on pending edits for "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
                  : `Request changes from "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
                : pendingActionModal.action === 'REJECT'
                  ? pendingActionModal.isPendingChangesReview
                    ? `Reject pending edits for "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
                    : `Reject store "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
                  : pendingActionModal.action === 'SUSPEND'
                    ? `Suspend store "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
                    : `Resume store "${pendingActionModal.store.name?.en || pendingActionModal.store.id}"?`
        }
        entityName={pendingActionModal?.store.name?.en || pendingActionModal?.store.id}
        description={
          !pendingActionModal
            ? undefined
            : pendingActionModal.action === 'APPROVE' && pendingActionModal.isPendingChangesReview
              ? 'All requested profile changes will be merged into the live storefront immediately, portal caches will be invalidated, and the seller will be notified.'
              : pendingActionModal.action === 'APPROVE'
                ? 'This store will be published live on customer storefronts and directory listings.'
                : (pendingActionModal.action === 'REQUEST_CHANGES' ||
                      pendingActionModal.action === 'REJECT') &&
                    pendingActionModal.isPendingChangesReview
                  ? 'The live storefront will remain online unchanged. Your note (optional) will be shared with the seller so they can revise and resubmit.'
                  : pendingActionModal.action === 'SUSPEND'
                    ? 'Suspending pauses this store and hides it from customer storefronts.'
                    : pendingActionModal.action === 'REACTIVATE'
                      ? 'Resuming restores this store as live for customers.'
                      : 'The seller will receive your feedback and must update their store before approval.'
        }
        affectedItems={
          pendingActionModal?.isPendingChangesReview
            ? buildPendingDiffEntries(
                pendingActionModal.store as unknown as Record<string, unknown>,
                pendingActionModal.store.pendingChanges
              ).map((entry) => `${entry.label}: ${entry.currentValue} → ${entry.requestedValue}`)
            : undefined
        }
        showReasonInput={
          pendingActionModal?.action === 'REQUEST_CHANGES' ||
          pendingActionModal?.action === 'REJECT' ||
          pendingActionModal?.action === 'SUSPEND'
        }
        reasonRequired={
          (pendingActionModal?.action === 'REQUEST_CHANGES' ||
            pendingActionModal?.action === 'REJECT') &&
          !pendingActionModal.isPendingChangesReview &&
          !sellerFeedbackInput.trim()
        }
        reasonPlaceholder={
          pendingActionModal?.isPendingChangesReview
            ? 'Optional note for the seller (e.g. Upload a clearer shop banner)...'
            : pendingActionModal?.action === 'SUSPEND'
              ? 'Reason for suspending this store...'
              : 'Explain what needs correction for the seller...'
        }
        confirmLabel={
          !pendingActionModal
            ? 'Confirm'
            : pendingActionModal.action === 'APPROVE'
              ? pendingActionModal.isPendingChangesReview
                ? 'Approve & Publish Live'
                : 'Approve Store'
              : pendingActionModal.action === 'REQUEST_CHANGES'
                ? 'Send Feedback'
                : pendingActionModal.action === 'REJECT'
                  ? pendingActionModal.isPendingChangesReview
                    ? 'Reject Changes'
                    : 'Reject Store'
                  : pendingActionModal.action === 'SUSPEND'
                    ? 'Suspend Store'
                    : 'Resume Store'
        }
        onConfirm={async (extra) => {
          if (!pendingActionModal) return;
          const modal = pendingActionModal;
          const reasonText = (extra?.reason || '').trim() || sellerFeedbackInput.trim();
          const finalFeedback =
            modal.action === 'SUSPEND'
              ? reasonText || 'Temporarily suspended by Admin review'
              : reasonText;
          await runStoreAction([modal.store.id], modal.action, finalFeedback, internalNoteInput);
          setPendingActionModal(null);
        }}
      />
    </StickyContainer>
  );
}
