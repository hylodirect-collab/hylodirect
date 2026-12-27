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
  MoreVertical,
  Package,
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
import { HyloActionLoader } from '@/components/common/HyloLoaders';
import { BrandedPickerTrigger, BrandedSelectionSheet } from '@/components/common/BrandedSelectionSheet';
import { AdminListPaginator, type AdminPageSize } from '@/components/admin/AdminListPaginator';
import { broadcastPublicConfigChange } from '@/components/common/PublicConfigProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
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
  const [pageSize, setPageSize] = useState<AdminPageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [expandedStoreId, setExpandedStoreId] = useState<string | null>(null);
  const [detailStore, setDetailStore] = useState<StoreRow | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'overview' | 'kyc' | 'catalogue'>('overview');
  const [showHistory, setShowHistory] = useState(false);
  const [reviewFooterExpanded, setReviewFooterExpanded] = useState(false);
  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [cardOverflowStore, setCardOverflowStore] = useState<StoreRow | null>(null);
  const [inspectorOverflowOpen, setInspectorOverflowOpen] = useState(false);
  const [catalogueModalStore, setCatalogueModalStore] = useState<StoreRow | null>(null);
  const [catalogueItems, setCatalogueItems] = useState<NonNullable<StoreRow['storeItems']>>([]);
  const [catalogueNextCursor, setCatalogueNextCursor] = useState<string | null>(null);
  const [catalogueHasMore, setCatalogueHasMore] = useState(false);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [catalogueLoadingMore, setCatalogueLoadingMore] = useState(false);
  const [catalogueSearch, setCatalogueSearch] = useState('');
  const { maxHeightPx: catalogueSheetMaxHeight } = useVisualViewportHeight(Boolean(catalogueModalStore), 16);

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
  const { maxHeightPx: editSheetMaxHeight } = useVisualViewportHeight(Boolean(editingStore), 16);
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
    queueMicrotask(() => {
      setCurrentPage(1);
    });
  }, [statusFilter, searchTerm]);

  useEffect(() => {
    if (initialStatusFilter) {
      queueMicrotask(() => {
        setStatusFilter(initialStatusFilter);
      });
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
    setInspectorTab('overview');
    setShowHistory(false);
    setReviewFooterExpanded(
      store.approvalStatus !== 'APPROVED' || hasActivePendingChanges(store)
    );
    setSellerFeedbackInput(store.adminFeedback || '');
    setInternalNoteInput(store.internalReviewNotes || '');
    setLoadingDetail(true);
    try {
      const res = await apiFetch(
        `/api/v1/admin/stores?storeId=${encodeURIComponent(store.id)}&limit=20`,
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

  const loadCataloguePage = useCallback(
    async (storeId: string, cursor: string | null = null, append = false) => {
      if (append) setCatalogueLoadingMore(true);
      else setCatalogueLoading(true);
      try {
        const sp = new URLSearchParams({ storeId, limit: '20' });
        if (cursor) sp.set('itemCursor', cursor);
        const res = await apiFetch(`/api/v1/admin/stores?${sp.toString()}`, { cache: 'no-store' });
        const data = (await res.json()) as {
          stores?: Array<
            StoreRow & {
              nextItemCursor?: string | null;
              hasMoreItems?: boolean;
            }
          >;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not load store catalogue.');
        const match = Array.isArray(data.stores)
          ? data.stores.find((s) => s.id === storeId)
          : undefined;
        const pageItems = Array.isArray(match?.storeItems) ? match.storeItems : [];
        setCatalogueItems((prev) => {
          if (!append) return pageItems;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...pageItems.filter((x) => !seen.has(x.id))];
        });
        setCatalogueNextCursor(match?.nextItemCursor || null);
        setCatalogueHasMore(Boolean(match?.hasMoreItems));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load store catalogue.');
      } finally {
        setCatalogueLoading(false);
        setCatalogueLoadingMore(false);
      }
    },
    []
  );

  const openCatalogueModal = (store: StoreRow) => {
    setCatalogueModalStore(store);
    setCatalogueSearch('');
    setCatalogueItems([]);
    setCatalogueNextCursor(null);
    setCatalogueHasMore(false);
    void loadCataloguePage(store.id, null, false);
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
        return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200';
      case 'SUBMITTED':
      case 'UNDER_REVIEW':
        return 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 ring-1 ring-amber-300';
      case 'CHANGES_REQUESTED':
        return 'bg-orange-50 dark:bg-orange-950/40 text-orange-800 ring-1 ring-orange-200';
      case 'SUSPENDED':
      case 'REJECTED':
        return 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 ring-1 ring-rose-200';
      default:
        return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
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

  const STATUS_FILTER_OPTIONS: Array<{
    key: StatusFilter;
    label: string;
    shortLabel: string;
  }> = [
    { key: 'ALL', label: 'All Stores', shortLabel: 'All' },
    { key: 'NEEDS_REVIEW', label: 'Needs Review', shortLabel: 'Review' },
    { key: 'CHANGES_REQUESTED', label: 'Changes Requested', shortLabel: 'Changes' },
    { key: 'APPROVED', label: 'Approved', shortLabel: 'Approved' },
    { key: 'SUSPENDED', label: 'Suspended', shortLabel: 'Suspended' },
    { key: 'REJECTED', label: 'Rejected', shortLabel: 'Rejected' },
    { key: 'ONBOARDING', label: 'Draft / Onboarding', shortLabel: 'Drafts' },
  ];
  const currentStatusMeta =
    STATUS_FILTER_OPTIONS.find((opt) => opt.key === statusFilter) || STATUS_FILTER_OPTIONS[0];
  const copyStoreId = async (storeId: string) => {
    try {
      await navigator.clipboard.writeText(storeId);
      setFeedbackBanner(`Copied Store ID "${storeId}" to clipboard.`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not copy the Store ID.');
    }
  };

  return (
    <StickyContainer
      hasBottomBar={selectedIds.length > 0}
      className={`min-w-0 space-y-3 ${selectedIds.length > 0 ? 'pb-24 sm:pb-20' : ''}`}
    >
      <StickyBar position="inline-top" ariaLabel="Store owners search and filters" className="min-w-0 space-y-2.5">
        {/* Title Row + Compact Utility Toolbar */}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 sm:text-base">
              Store Owners ({stores.length})
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              KYC, UPI &amp; catalogues · min {minProductsRequired} items
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {pendingStoresQueue.length > 0 && (
              <button
                type="button"
                onClick={() => void openInspector(pendingStoresQueue[0])}
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-xl bg-[#F59E0B] px-2.5 text-xs font-extrabold text-slate-950 shadow-2xs transition hover:bg-amber-400"
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                <span>Next ({pendingStoresQueue.length})</span>
              </button>
            )}
            <button
              type="button"
              disabled={visibleStores.length === 0}
              onClick={() => exportStoresCsv()}
              aria-label="Export CSV"
              title="Export CSV"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 sm:w-auto sm:gap-1.5 sm:px-3"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs font-bold sm:inline">CSV</span>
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
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A] text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Search + Status Sheet Trigger (zero horizontal clipping at 320px) */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search shop..."
              aria-label="Search stores"
              className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 pr-10 pl-9 text-base font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] sm:text-xs"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear store search"
                className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setStatusSheetOpen(true)}
            aria-label="Filter stores by status"
            className={`inline-flex min-h-[44px] max-w-[46%] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-extrabold transition ${
              statusFilter === 'CHANGES_REQUESTED' && tabCounts.CHANGES_REQUESTED > 0
                ? 'border-orange-400 bg-orange-50 dark:bg-orange-950/40 text-orange-950'
                : statusFilter !== 'ALL'
                  ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span className="truncate">
              {currentStatusMeta.shortLabel}
              {tabCounts[statusFilter] > 0 ? ` (${tabCounts[statusFilter]})` : ''}
            </span>
            {tabCounts.CHANGES_REQUESTED > 0 && statusFilter === 'ALL' && (
              <span className="h-2 w-2 shrink-0 rounded-full bg-orange-500" aria-hidden="true" />
            )}
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          </button>
        </div>
      </StickyBar>

      {pendingStoresQueue.length > 0 && (
        <GlowSection
          variant="prominent"
          tone="amber"
          className="flex flex-wrap items-center justify-between gap-3 bg-amber-50/55 dark:bg-amber-950/45 p-3.5 sm:p-4"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <GlowBadge tone="amber" prominent>
              <Clock className="h-3 w-3" />
              {pendingStoresQueue.length} pending review
            </GlowBadge>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 dark:bg-orange-950/40 px-3 text-xs font-extrabold text-orange-900 hover:bg-orange-100"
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
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {feedbackBanner}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-red-700 dark:text-rose-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadStores();
            }}
            className="rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-red-700 dark:text-rose-300 shadow-xs"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : visibleStores.length === 0 ? (
        <div className="hd-surface p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No Store Owners match the current search and status filter.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="min-h-[220px] max-h-[calc(100dvh-20rem)] flex-1 space-y-2.5 overflow-y-auto touch-pan-y pr-0.5">
            {(() => {
              const totalPages = Math.max(1, Math.ceil(visibleStores.length / pageSize));
              const safePage = Math.min(currentPage, totalPages);
              const startIdx = (safePage - 1) * pageSize;
              return visibleStores.slice(startIdx, startIdx + pageSize);
            })().map((store) => {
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

            const verticalLabel =
              STORE_VERTICALS.find((v) => v.id === store.storeCategory)?.labelEn ||
              store.storeCategory ||
              '';
            const localityLabel = store.cityId || store.place?.addressLine || '';

            return (
              <div
                key={store.id}
                className={`hd-surface p-3 ${
                  storeHasPendingEdits ? 'ring-1 ring-orange-200' : ''
                }`}
              >
                <div className="space-y-1.5">
                  {/* Compact Row 1: Checkbox, Logo, English Name, Single Status Pill, Actions */}
                  <div className="flex min-w-0 items-center gap-2">
                    <label className="flex h-8 w-5 shrink-0 cursor-pointer items-center justify-center">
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
                        aria-label={`Select ${store.name?.en || store.id}`}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-[#1E3A8A]"
                      />
                    </label>
                    {store.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={store.logoUrl}
                        alt={store.name?.en || store.id}
                        className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-[#1E3A8A] dark:text-blue-300">
                        <StoreIcon className="h-4 w-4" />
                      </div>
                    )}
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <h3 className="min-w-0 max-w-full truncate text-sm font-extrabold leading-tight text-slate-950 dark:text-slate-50">
                        {store.name?.en || store.id}
                      </h3>
                      {storeHasPendingEdits ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-orange-100 dark:bg-orange-950/65 px-1.5 py-0.5 text-[10px] font-extrabold text-orange-900 dark:text-orange-200 ring-1 ring-orange-300 dark:ring-orange-700/60">
                          <Clock className="h-2.5 w-2.5 shrink-0" />
                          {store.pendingChangesMeta?.status === 'changes_requested'
                            ? 'Changes Req.'
                            : `Pending (${storeDiffEntries.length || store.pendingChangesMeta?.changeCount || 1})`}
                        </span>
                      ) : (
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${badgeForStatus(
                            store.approvalStatus
                          )}`}
                        >
                          {store.approvalStatus.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void openInspector(store)}
                        aria-label={isExpanded ? `Hide ${store.name?.en || store.id}` : `Inspect ${store.name?.en || store.id}`}
                        className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-extrabold transition ${
                          isExpanded
                            ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                            : 'border-[#1E3A8A]/40 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 hover:bg-[#1E3A8A]/5'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden sm:inline">{isExpanded ? 'Hide' : 'Inspect'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditStore(store)}
                        aria-label={`Edit ${store.name?.en || store.id}`}
                        title="Edit Store"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`More actions for ${store.name?.en || store.id}`}
                        title="More actions"
                        onClick={() => setCardOverflowStore(store)}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Compact Row 2: Full-width metadata row */}
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-7 text-[11px] text-slate-600 dark:text-slate-300">
                    {store.phone && (
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{store.phone}</span>
                    )}
                    {localityLabel && (
                      <span className="truncate capitalize">
                        {store.phone ? '· ' : ''}
                        {localityLabel}
                      </span>
                    )}
                    {verticalLabel && (
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-300">
                        {verticalLabel}
                      </span>
                    )}
                    <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {stats.total}/{store.requiredProductsSnapshot || minProductsRequired} items
                    </span>
                    {store.submissionRef && (
                      <span className="font-mono text-[10px] text-slate-400">
                        {store.submissionRef}
                      </span>
                    )}
                  </div>
                </div>

                {/* Full Review & Inspector Drawer */}
                {isExpanded && (
                  <div className="mt-4 space-y-4 border-t border-slate-100 dark:border-slate-800 pt-4">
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
                              <div className="space-y-3 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/85 dark:bg-amber-950/50 p-3.5 sm:p-4">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-xs font-extrabold uppercase tracking-wide text-amber-950 dark:text-amber-200">
                                      Requested Store Changes ({diffEntries.length})
                                    </p>
                                    {det.pendingChangesMeta?.status === 'changes_requested' && (
                                      <span className="rounded-full bg-orange-200 px-2 py-0.5 text-[11px] font-extrabold text-orange-950">
                                        Changes Requested
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-xs text-amber-900 dark:text-amber-200">
                                    Submitted {submittedLabel || 'recently'} · By{' '}
                                    <span className="font-semibold">{submitterLabel}</span>
                                    <span className="ml-1.5 font-semibold text-amber-800 dark:text-amber-300">
                                      · Review &amp; approve below ↓
                                    </span>
                                  </p>
                                </div>

                                {det.pendingChangesMeta?.adminNote && (
                                  <div className="rounded-xl border border-orange-200 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-orange-950">
                                    <span className="font-extrabold">Previous Admin Note:</span>{' '}
                                    {det.pendingChangesMeta.adminNote}
                                  </div>
                                )}

                                {imageDiffs.length > 0 && (
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {imageDiffs.map((imgDiff) => {
                                      const isBanner = imgDiff.imageKind === 'banner';
                                      const boxClass = isBanner
                                        ? 'aspect-[16/7] w-full rounded-lg'
                                        : 'h-14 w-14 rounded-lg';
                                      return (
                                        <div
                                          key={imgDiff.key}
                                          className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-2.5"
                                        >
                                          <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                                            {imgDiff.label}
                                          </p>
                                          <div className="mt-1.5 grid grid-cols-2 gap-2">
                                            <div className="min-w-0 space-y-1">
                                              <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                                Current
                                              </span>
                                              {imgDiff.currentUrl ? (
                                                // eslint-disable-next-line @next/next/no-img-element
                                                <img
                                                  src={imgDiff.currentUrl}
                                                  alt={`Current ${imgDiff.label}`}
                                                  className={`${boxClass} border border-slate-200 dark:border-slate-800 object-cover`}
                                                />
                                              ) : (
                                                <div
                                                  className={`${boxClass} flex items-center justify-center border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2 text-center text-[10px] font-semibold text-slate-500 dark:text-slate-400`}
                                                >
                                                  {isBanner ? 'None' : 'None'}
                                                </div>
                                              )}
                                            </div>
                                            <div className="min-w-0 space-y-1">
                                              <span className="block text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                                                Requested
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
                                                  className={`${boxClass} flex items-center justify-center border border-dashed border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-2 text-center text-[10px] font-bold text-rose-700 dark:text-rose-300`}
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
                                  <div className="grid gap-1.5 text-xs sm:grid-cols-2">
                                    {textDiffs.map((entry) => (
                                      <div
                                        key={entry.key}
                                        className="min-w-0 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-white dark:bg-slate-900 px-2.5 py-2"
                                      >
                                        <p className="text-[10px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                          {entry.label}
                                        </p>
                                        <div className="mt-1 space-y-0.5">
                                          <p className="break-words text-slate-500 dark:text-slate-400">
                                            <span className="font-bold text-slate-600 dark:text-slate-300">Current:</span>{' '}
                                            <span className="line-through">{entry.currentValue}</span>
                                          </p>
                                          <p className="break-words font-bold text-emerald-800 dark:text-emerald-300">
                                            <span className="text-amber-800 dark:text-amber-300">Requested:</span>{' '}
                                            {entry.requestedValue}
                                          </p>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {diffEntries.length === 0 && (
                                  <p className="rounded-xl bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                                    Pending payload matches live store values. Approving will clear the
                                    pending flag cleanly.
                                  </p>
                                )}
                              </div>
                            )}
                            {/* Compact Grouped Inspection Tabs */}
                            <div className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
                              <div
                                role="tablist"
                                aria-label="Store inspection details"
                                className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-1"
                              >
                                {(
                                  [
                                    ['overview', 'Overview'],
                                    ['kyc', 'KYC & Tax'],
                                    [
                                      'catalogue',
                                      `Catalogue (${det.productStats?.total ?? det.storeItems?.length ?? stats.total})`,
                                    ],
                                  ] as const
                                ).map(([tabKey, tabLabel]) => (
                                  <button
                                    key={tabKey}
                                    type="button"
                                    role="tab"
                                    aria-selected={inspectorTab === tabKey}
                                    onClick={() => setInspectorTab(tabKey)}
                                    className={`min-h-[40px] truncate rounded-lg px-2 text-[11px] font-extrabold transition ${
                                      inspectorTab === tabKey
                                        ? 'bg-[#1E3A8A] text-white shadow-2xs'
                                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/60'
                                    }`}
                                  >
                                    {tabLabel}
                                  </button>
                                ))}
                              </div>

                              {inspectorTab === 'overview' && (
                                <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs">
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                      Store UID
                                    </span>
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <CodeText className="truncate">{det.id}</CodeText>
                                      <button
                                        type="button"
                                        onClick={() => void copyStoreId(det.id)}
                                        aria-label="Copy Store ID"
                                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">UPI ID</p>
                                      <p className="truncate font-mono font-bold text-slate-900 dark:text-slate-100">
                                        {det.upiId || '—'}
                                      </p>
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                        Delivery Rule
                                      </p>
                                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                                        {det.hasOwnDelivery
                                          ? `Own Delivery (₹${det.deliveryFee ?? 0}, Free > ₹${det.freeDeliveryMinCart ?? 0})`
                                          : 'Pickup / System Runner'}
                                      </p>
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Bank</p>
                                      <p className="truncate text-slate-800 dark:text-slate-200">
                                        {det.bankDetails?.accountNumberMasked
                                          ? `${det.bankDetails.bankName || '—'} • ${det.bankDetails.accountNumberMasked} (${det.bankDetails.ifsc || det.bankDetails.ifscCode || '—'})`
                                          : 'Not added'}
                                      </p>
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                        Address
                                      </p>
                                      <p className="line-clamp-2 text-slate-800 dark:text-slate-200">
                                        {det.place?.addressLine || det.addressLine || '—'} (
                                        {(det.pincodes || []).join(', ') || '—'})
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {inspectorTab === 'kyc' && (
                                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs">
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Pathway</p>
                                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                                      {det.kycSummary?.registrationType === 'gst_registered'
                                        ? 'GST Registered'
                                        : det.kycSummary?.registrationType === 'non_gst'
                                          ? 'PAN Non-GST'
                                          : 'Legacy / Unspecified'}
                                    </p>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                      Legal Name
                                    </p>
                                    <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                      {det.kycSummary?.legalOrRegisteredName ||
                                        det.ownerName ||
                                        '—'}
                                    </p>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                      {det.kycSummary?.registrationType === 'gst_registered'
                                        ? 'GSTIN'
                                        : 'PAN'}
                                    </p>
                                    <p className="truncate font-mono font-semibold text-slate-900 dark:text-slate-100">
                                      {det.kycSummary?.gstinMasked ||
                                        det.kycSummary?.panMasked ||
                                        '—'}
                                    </p>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                      Tax Status
                                    </p>
                                    <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                      {det.kycSummary?.taxVerificationStatus || '—'}
                                    </p>
                                  </div>
                                  {Boolean(det.kycSummary?.eligibilityOutcome?.trim()) && (
                                    <div className="col-span-2 min-w-0">
                                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                        Eligibility Outcome
                                      </p>
                                      <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                        {det.kycSummary?.eligibilityOutcome}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              )}

                              {inspectorTab === 'catalogue' && (
                                <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                                  {det.storeItems && det.storeItems.length > 0 ? (
                                    <>
                                      <div className="space-y-1.5">
                                        {det.storeItems.slice(0, 3).map((it) => (
                                          <div
                                            key={it.id}
                                            className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-2 text-xs"
                                          >
                                            <div className="flex min-w-0 flex-1 items-center gap-2">
                                              {it.imageUrl ? (
                                                // eslint-disable-next-line @next/next/no-img-element
                                                <img
                                                  src={it.imageUrl}
                                                  alt={it.name?.en || it.id}
                                                  className="h-9 w-9 shrink-0 rounded-lg object-cover"
                                                />
                                              ) : (
                                                <div
                                                  aria-label="No product image"
                                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-[#1E3A8A]/65 dark:text-blue-300"
                                                >
                                                  <Package className="h-4 w-4" aria-hidden="true" />
                                                </div>
                                              )}
                                              <div className="min-w-0 flex-1">
                                                <p className="line-clamp-1 font-bold text-slate-900 dark:text-slate-100">
                                                  {it.name?.en || it.id}
                                                </p>
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                  ₹{it.sellingPrice ?? 0} · Stock:{' '}
                                                  {it.stockQty ?? 0}
                                                </p>
                                              </div>
                                            </div>
                                            <span className="shrink-0 rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                              {it.status || 'APPROVED'}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => openCatalogueModal(det)}
                                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-blue-50/70 dark:bg-blue-950/40 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-100"
                                      >
                                        <Package className="h-3.5 w-3.5 shrink-0" />
                                        <span>
                                          View all{' '}
                                          {det.productStats?.total ?? det.storeItems.length}{' '}
                                          products →
                                        </span>
                                      </button>
                                    </>
                                  ) : (
                                    <p className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
                                      No products added to this store yet.
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Review Controls — hidden on Catalogue tab; collapsible when already approved with no pending edits */}
                            {inspectorTab !== 'catalogue' && (
                              det.approvalStatus === 'APPROVED' && !detHasPending && !reviewFooterExpanded ? (
                                <button
                                  type="button"
                                  onClick={() => setReviewFooterExpanded(true)}
                                  className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                                >
                                  <span>Review notes &amp; status actions</span>
                                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                                </button>
                              ) : (
                            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3">
                              {det.approvalStatus === 'APPROVED' && !detHasPending && (
                                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Review &amp; Status Actions
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setReviewFooterExpanded(false)}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                                  >
                                    <span>Collapse</span>
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                              <div className="grid gap-2.5 sm:grid-cols-2">
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                                    Feedback Shown to Seller
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={sellerFeedbackInput}
                                    onChange={(e) => setSellerFeedbackInput(e.target.value)}
                                    placeholder="Explain what needs correction..."
                                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base sm:text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                                    Internal Admin Note
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={internalNoteInput}
                                    onChange={(e) => setInternalNoteInput(e.target.value)}
                                    placeholder="KYC / ops audit note..."
                                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base sm:text-xs"
                                  />
                                </div>
                              </div>

                              <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                                <input
                                  type="checkbox"
                                  checked={approvePendingProducts}
                                  onChange={(e) => setApprovePendingProducts(e.target.checked)}
                                  className="h-4 w-4 accent-[#1E3A8A]"
                                />
                                Automatically approve pending/draft store products
                              </label>

                              {/* Row 1: Primary Approve + Secondary Request Changes */}
                              <div className="space-y-2 pt-1">
                                <div className="flex min-w-0 gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setPendingActionModal({
                                        store: det,
                                        action: 'APPROVE',
                                        isPendingChangesReview: detHasPending,
                                      })
                                    }
                                    className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#10B981] px-3 text-xs font-extrabold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                                    <span className="truncate">
                                      {detHasPending ? 'Approve Changes' : 'Approve Store'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setPendingActionModal({
                                        store: det,
                                        action: 'REQUEST_CHANGES',
                                        isPendingChangesReview: detHasPending,
                                      })
                                    }
                                    className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 text-xs font-extrabold text-amber-950 dark:text-amber-200 hover:bg-amber-100 disabled:opacity-50"
                                  >
                                    <ShieldAlert className="h-4 w-4 shrink-0" />
                                    <span className="truncate">Request Changes</span>
                                  </button>
                                </div>

                                {/* Row 2: Reject + Overflow Sheet */}
                                <div className="flex min-w-0 gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setPendingActionModal({
                                        store: det,
                                        action: 'REJECT',
                                        isPendingChangesReview: detHasPending,
                                      })
                                    }
                                    className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/35 disabled:opacity-50"
                                  >
                                    <XCircle className="h-4 w-4 shrink-0" />
                                    <span>Reject</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setInspectorOverflowOpen(true)}
                                    aria-label="More review actions"
                                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                                  >
                                    <MoreVertical className="h-4 w-4 shrink-0" />
                                    <span>More</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                              )
                            )}

                            {/* Collapsible Approval History */}
                            {det.approvalHistory && det.approvalHistory.length > 0 && (
                              <div className="space-y-1.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => setShowHistory((v) => !v)}
                                  className="inline-flex min-h-[36px] items-center gap-1 font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                                >
                                  <span>Approval History ({det.approvalHistory.length})</span>
                                  {showHistory ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                {showHistory &&
                                  det.approvalHistory.map((h, i) => (
                                    <div
                                      key={`${h.at}_${i}`}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 text-xs"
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

          <AdminListPaginator
            totalFiltered={visibleStores.length}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setCurrentPage(1);
              setPageSize(size);
            }}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            itemLabel="stores"
          />
        </div>
      )}
      <BrandedSelectionSheet
        open={statusSheetOpen}
        onClose={() => setStatusSheetOpen(false)}
        title="Filter Stores by Status"
        value={statusFilter}
        onChange={(val) => setStatusFilter(val as StatusFilter)}
        options={STATUS_FILTER_OPTIONS.map((opt) => ({
          value: opt.key,
          label: opt.label,
          badge: tabCounts[opt.key] > 0 ? String(tabCounts[opt.key]) : undefined,
          badgeTone:
            opt.key === 'CHANGES_REQUESTED' && tabCounts.CHANGES_REQUESTED > 0
              ? 'amber'
              : opt.key === 'NEEDS_REVIEW' && tabCounts.NEEDS_REVIEW > 0
                ? 'amber'
                : opt.key === 'APPROVED'
                  ? 'emerald'
                  : opt.key === 'SUSPENDED' || opt.key === 'REJECTED'
                    ? 'rose'
                    : 'slate',
        }))}
      />

      <BrandedSelectionSheet
        open={Boolean(cardOverflowStore)}
        onClose={() => setCardOverflowStore(null)}
        mode="actions"
        title={cardOverflowStore?.name?.en || 'Store Actions'}
        subtitle="Store lifecycle & utilities"
        options={
          cardOverflowStore
            ? [
                ...(hasActivePendingChanges(cardOverflowStore)
                  ? [
                      {
                        value: 'APPROVE_CHANGES',
                        label: 'Approve Changes',
                        metadata: 'Merge requested updates live immediately',
                        icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />,
                        badge: 'Pending',
                        badgeTone: 'amber' as const,
                      },
                    ]
                  : cardOverflowStore.approvalStatus === 'SUSPENDED'
                    ? [
                        {
                          value: 'REACTIVATE',
                          label: 'Resume Store',
                          metadata: 'Restore live customer visibility',
                          icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />,
                          badgeTone: 'emerald' as const,
                        },
                      ]
                    : cardOverflowStore.approvalStatus === 'APPROVED'
                      ? [
                          {
                            value: 'SUSPEND',
                            label: 'Suspend Store',
                            metadata: 'Pause incoming orders temporarily',
                            icon: <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />,
                            badgeTone: 'amber' as const,
                          },
                        ]
                      : [
                          {
                            value: 'APPROVE',
                            label: 'Approve Store',
                            metadata: 'Publish live to customers',
                            icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />,
                            badgeTone: 'emerald' as const,
                          },
                        ]),
                {
                  value: 'COPY_ID',
                  label: 'Copy Store ID',
                  metadata: cardOverflowStore.id,
                  icon: <Copy className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />,
                },
                {
                  value: 'TRASH',
                  label: 'Move to Trash',
                  metadata: 'Soft-delete store & listings',
                  icon: <Trash2 className="h-4 w-4 shrink-0 text-rose-600" />,
                  badgeTone: 'rose' as const,
                },
              ]
            : []
        }
        onChange={(actionKey) => {
          const target = cardOverflowStore;
          setCardOverflowStore(null);
          if (!target) return;
          if (actionKey === 'APPROVE_CHANGES') {
            setPendingActionModal({ store: target, action: 'APPROVE', isPendingChangesReview: true });
          } else if (actionKey === 'APPROVE') {
            setPendingActionModal({ store: target, action: 'APPROVE', isPendingChangesReview: false });
          } else if (actionKey === 'REACTIVATE') {
            setPendingActionModal({ store: target, action: 'REACTIVATE', isPendingChangesReview: false });
          } else if (actionKey === 'SUSPEND') {
            setPendingActionModal({ store: target, action: 'SUSPEND', isPendingChangesReview: false });
          } else if (actionKey === 'COPY_ID') {
            void copyStoreId(target.id);
          } else if (actionKey === 'TRASH') {
            setDeletingStoreId(target.id);
          }
        }}
      />

      <BrandedSelectionSheet
        open={inspectorOverflowOpen && Boolean(expandedStoreId)}
        onClose={() => setInspectorOverflowOpen(false)}
        mode="actions"
        title="More Review Actions"
        options={(() => {
          const target = detailStore || stores.find((s) => s.id === expandedStoreId);
          if (!target) return [];
          const hasNext = pendingStoresQueue.some((p) => p.id !== target.id);
          return [
            {
              value: 'UNDER_REVIEW',
              label: 'Mark Under Review',
              metadata: 'Signal KYC review in progress',
              icon: <Clock className="h-4 w-4 shrink-0 text-amber-600" />,
            },
            ...(hasNext
              ? [
                  {
                    value: 'NEXT_PENDING',
                    label: 'Inspect Next Pending Store',
                    icon: <Eye className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />,
                  },
                ]
              : []),
            {
              value: 'COPY_ID',
              label: 'Copy Store ID',
              metadata: target.id,
              icon: <Copy className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />,
            },
            {
              value: 'TRASH',
              label: 'Move to Trash',
              metadata: 'Soft-delete store & listings',
              icon: <Trash2 className="h-4 w-4 shrink-0 text-rose-600" />,
              badgeTone: 'rose' as const,
            },
          ];
        })()}
        onChange={(actionKey) => {
          const target = detailStore || stores.find((s) => s.id === expandedStoreId);
          setInspectorOverflowOpen(false);
          if (!target) return;
          if (actionKey === 'UNDER_REVIEW') {
            void runStoreAction([target.id], 'UNDER_REVIEW');
          } else if (actionKey === 'NEXT_PENDING') {
            openNextPendingStore(target.id);
          } else if (actionKey === 'COPY_ID') {
            void copyStoreId(target.id);
          } else if (actionKey === 'TRASH') {
            setDeletingStoreId(target.id);
          }
        }}
      />

      {/* Dedicated Paginated Store Catalogue Modal (limit 20 + startAfter cursor) */}
      {catalogueModalStore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="store-catalogue-modal-title"
          className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
        >
          <div
            style={catalogueSheetMaxHeight ? { maxHeight: `${catalogueSheetMaxHeight}px` } : undefined}
            className="flex max-h-[88svh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl sm:max-w-xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="min-w-0">
                <h3 id="store-catalogue-modal-title" className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  {catalogueModalStore.name?.en || catalogueModalStore.id} · Catalogue
                </h3>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  Showing {catalogueItems.length} loaded item(s) (20 per page)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogueModalStore(null)}
                aria-label="Close catalogue viewer"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={catalogueSearch}
                  onChange={(e) => setCatalogueSearch(e.target.value)}
                  placeholder="Search loaded items..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 pr-3 pl-9 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-[#1E3A8A]/60 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/10 sm:text-xs"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {catalogueLoading ? (
                <TableSkeleton rows={4} />
              ) : (() => {
                const cq = catalogueSearch.trim().toLowerCase();
                const filtered = cq
                  ? catalogueItems.filter(
                      (it) =>
                        String(it.name?.en || '').toLowerCase().includes(cq) ||
                        String(it.id).toLowerCase().includes(cq)
                    )
                  : catalogueItems;
                if (filtered.length === 0) {
                  return (
                    <p className="py-8 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                      {cq && catalogueHasMore
                        ? 'No match in loaded page — load more items below to search further.'
                        : 'No matching items found.'}
                    </p>
                  );
                }
                return filtered.map((it) => (
                  <div
                    key={it.id}
                    className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {it.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={it.imageUrl}
                          alt={it.name?.en || it.id}
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <div
                          aria-label="No product image"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-[#1E3A8A]/65 dark:text-blue-300"
                        >
                          <Package className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 font-bold text-slate-900 dark:text-slate-100">
                          {it.name?.en || it.id}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          ₹{it.sellingPrice ?? 0}
                          {it.mrp ? ` (MRP ₹${it.mrp})` : ''} · Stock: {it.stockQty ?? 0}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      {it.status || 'APPROVED'}
                    </span>
                  </div>
                ));
              })()}

              {!catalogueLoading && catalogueHasMore && catalogueNextCursor && (
                <button
                  type="button"
                  disabled={catalogueLoadingMore}
                  onClick={() =>
                    void loadCataloguePage(catalogueModalStore.id, catalogueNextCursor, true)
                  }
                  className="min-h-[44px] w-full rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-white dark:bg-slate-900 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45 disabled:opacity-50"
                >
                  {catalogueLoadingMore ? 'Loading more items...' : 'Load More Products (20)'}
                </button>
              )}
            </div>
          </div>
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
          <div
            style={editSheetMaxHeight ? { maxHeight: `${editSheetMaxHeight}px` } : undefined}
            className="flex max-h-[90svh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl sm:max-w-xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="min-w-0">
                <h3 id="edit-store-title" className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  Edit Store: {editingStore.name?.en || editingStore.id}
                </h3>
                <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                  Updates PublicStoreSummary, audits change &amp; invalidates storefront caches
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStore(null)}
                aria-label="Close edit store dialog"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {editError && (
                <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {editError}
                </div>
              )}

              <div className="grid gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Store Name (English) *
                  </label>
                  <input
                    value={editForm.nameEn}
                    onChange={(e) => setEditForm({ ...editForm, nameEn: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Store Name (ಕನ್ನಡ)
                  </label>
                  <input
                    value={editForm.nameKn}
                    onChange={(e) => setEditForm({ ...editForm, nameKn: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Owner Phone
                  </label>
                  <input
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Owner Contact Email
                  </label>
                  <input
                    type="email"
                    value={editForm.ownerEmail}
                    onChange={(e) => setEditForm({ ...editForm, ownerEmail: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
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
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Address Line
                  </label>
                  <input
                    value={editForm.addressLine}
                    onChange={(e) => setEditForm({ ...editForm, addressLine: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Service Pincodes (comma-separated)
                  </label>
                  <input
                    value={editForm.pincodesRaw}
                    onChange={(e) => setEditForm({ ...editForm, pincodesRaw: e.target.value })}
                    placeholder="581205"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Pickup ETA (min)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={editForm.pickupPrepMinutes}
                    onChange={(e) => setEditForm({ ...editForm, pickupPrepMinutes: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Shop UPI ID
                  </label>
                  <input
                    value={editForm.upiId}
                    onChange={(e) => setEditForm({ ...editForm, upiId: e.target.value })}
                    placeholder="store@okaxis"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    GSTIN / Tax Ref (Masked or Verified)
                  </label>
                  <input
                    value={editForm.gstinMasked}
                    onChange={(e) => setEditForm({ ...editForm, gstinMasked: e.target.value })}
                    placeholder="29ABCDE1234F1Z5 or Exempt"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Delivery Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.deliveryFee}
                    onChange={(e) => setEditForm({ ...editForm, deliveryFee: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Free Delivery Above (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.freeDeliveryMinCart}
                    onChange={(e) =>
                      setEditForm({ ...editForm, freeDeliveryMinCart: e.target.value })
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Min Order Value (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.minOrderValue}
                    onChange={(e) => setEditForm({ ...editForm, minOrderValue: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-bold"
                  />
                </div>
                <div className="flex flex-col justify-end gap-2">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 text-xs font-bold text-slate-800 dark:text-slate-200">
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
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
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
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Closed / Status Note
                  </label>
                  <input
                    value={editForm.closedNote}
                    onChange={(e) => setEditForm({ ...editForm, closedNote: e.target.value })}
                    placeholder="Optional notice for customers"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingStore(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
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
      <HyloActionLoader
        open={Boolean(busyId)}
        message={
          pendingActionModal?.action === 'REJECT'
            ? 'Rejecting request...'
            : pendingActionModal?.action === 'REQUEST_CHANGES'
              ? 'Sending feedback to store owner...'
              : pendingActionModal?.action === 'SUSPEND'
                ? 'Updating store status...'
                : pendingActionModal?.action === 'APPROVE'
                  ? 'Approving store changes...'
                  : 'Saving store review...'
        }
        submessage="Updating store status and notifying the owner."
      />
    </StickyContainer>
  );
}
