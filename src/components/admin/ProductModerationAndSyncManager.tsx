'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  GitMerge,
  History,
  Package,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { GlowBadge, GlowCard } from '@/components/common/GlowSystem';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { TableSkeleton } from '@/components/common/HyloSkeletons';
import {
  StickyBulkActionBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';

interface MasterCandidate {
  id: string;
  nameEn: string;
  unit: string;
  brand: string;
  categoryId: string;
  imageUrl?: string;
  score: number;
}

interface SkuSubmissionRow {
  id: string;
  storeId: string;
  storeName: string;
  storeItemId: string;
  sellerSku?: string;
  name: { en: string; kn?: string };
  brand?: string;
  categoryId?: string;
  unit?: string;
  barcode?: string;
  description?: string;
  imageUrl?: string;
  images?: string[];
  status: string;
  matchedMasterItemId?: string;
  canonicalSystemSku?: string;
  systemSku?: string;
  canonicalSku?: string;
  moderationNote?: string;
  createdAt?: string;
  possibleMasterMatches?: MasterCandidate[];
}

interface SellerProductRow {
  id: string;
  storeId: string;
  storeName: string;
  masterItemId?: string;
  name?: { en: string; kn?: string };
  brand?: string;
  sellingPrice?: number;
  mrp?: number;
  stockQty?: number;
  unit?: string;
  imageUrl?: string;
  isSellerCreated?: boolean;
  status: string;
  adminFeedback?: string;
}

interface SkuAuditRow {
  id: string;
  action: string;
  masterItemId?: string;
  canonicalSystemSku?: string;
  systemSku?: string;
  canonicalSku?: string;
  submissionId?: string;
  note?: string;
  actorEmail?: string;
  createdAt?: string;
}

export function ProductModerationAndSyncManager({
  onDataChanged,
}: {
  onDataChanged?: () => void;
} = {}) {
  const [subTab, setSubTab] = useState<'sku_sync' | 'products' | 'audit'>('sku_sync');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [skuSubmissions, setSkuSubmissions] = useState<SkuSubmissionRow[]>([]);
  const [sellerProducts, setSellerProducts] = useState<SellerProductRow[]>([]);
  const [masterSummary, setMasterSummary] = useState<
    Array<{ id: string; nameEn: string; unit: string; brand: string; categoryId: string }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<SkuAuditRow[]>([]);

  const [skuFilter, setSkuFilter] = useState<'PENDING' | 'PROCESSED'>('PENDING');
  const [productFilter, setProductFilter] = useState<'PENDING' | 'PROCESSED'>('PENDING');
  const [nextSkuCursor, setNextSkuCursor] = useState<string | null>(null);
  const [nextProductCursor, setNextProductCursor] = useState<string | null>(null);
  const [hasMoreSkus, setHasMoreSkus] = useState(false);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [pendingSkuCount, setPendingSkuCount] = useState(0);
  const [pendingProdCount, setPendingProdCount] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const queueCacheRef = useRef<
    Partial<
      Record<
        string,
        {
          skuSubmissions: SkuSubmissionRow[];
          sellerProducts: SellerProductRow[];
          nextSkuCursor: string | null;
          nextProductCursor: string | null;
          hasMoreSkus: boolean;
          hasMoreProducts: boolean;
          auditLogs: SkuAuditRow[];
        }
      >
    >
  >({});

  // Selected master target per submission when manually picking from full master catalog
  const [manualMatchTarget, setManualMatchTarget] = useState<Record<string, string>>({});
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  const loadQueue = useCallback(async (
    skuStatus: 'PENDING' | 'PROCESSED',
    productStatus: 'PENDING' | 'PROCESSED',
    cursors: { sku?: string | null; product?: string | null } = {},
    append = false,
    silent = false
  ) => {
    setErrorMsg(null);
    if (append) setLoadingMore(true);
    else if (silent) setRefreshing(true);
    try {
      const params = new URLSearchParams({ skuStatus, productStatus, limit: '40' });
      if (cursors.sku) params.set('skuCursor', cursors.sku);
      if (cursors.product) params.set('productCursor', cursors.product);
      const res = await apiFetch(`/api/v1/admin/moderation?${params.toString()}`, { cache: 'no-store' });
      const data = (await res.json()) as {
        skuSubmissions?: SkuSubmissionRow[];
        sellerProducts?: SellerProductRow[];
        nextSkuCursor?: string | null;
        nextProductCursor?: string | null;
        hasMoreSkus?: boolean;
        hasMoreProducts?: boolean;
        masterCatalogSummary?: Array<{ id: string; nameEn: string; unit: string; brand: string; categoryId: string }>;
        skuAuditLogs?: SkuAuditRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load moderation queue.');
      const newSkus = Array.isArray(data.skuSubmissions) ? data.skuSubmissions : [];
      const newProducts = Array.isArray(data.sellerProducts) ? data.sellerProducts : [];
      const nextAuditLogs = Array.isArray(data.skuAuditLogs) ? data.skuAuditLogs : [];
      const cacheKey = `${skuStatus}:${productStatus}`;
      const prevCache = queueCacheRef.current[cacheKey];
      const mergedSkus = append
        ? Array.from(new Map([...(prevCache?.skuSubmissions || []), ...newSkus].map((item) => [item.id, item])).values())
        : newSkus;
      const mergedProducts = append
        ? Array.from(new Map([...(prevCache?.sellerProducts || []), ...newProducts].map((item) => [item.id, item])).values())
        : newProducts;
      queueCacheRef.current[cacheKey] = {
        skuSubmissions: mergedSkus,
        sellerProducts: mergedProducts,
        nextSkuCursor: data.nextSkuCursor || null,
        nextProductCursor: data.nextProductCursor || null,
        hasMoreSkus: Boolean(data.hasMoreSkus),
        hasMoreProducts: Boolean(data.hasMoreProducts),
        auditLogs: nextAuditLogs,
      };
      setSkuSubmissions((previous) => append
        ? Array.from(new Map([...previous, ...newSkus].map((item) => [item.id, item])).values())
        : newSkus);
      setSellerProducts((previous) => append
        ? Array.from(new Map([...previous, ...newProducts].map((item) => [item.id, item])).values())
        : newProducts);
      if (skuStatus === 'PENDING' && (!append || cursors.sku)) {
        setPendingSkuCount((previous) => append
          ? previous + newSkus.filter((item) => item.status === 'PENDING_REVIEW').length
          : newSkus.filter((item) => item.status === 'PENDING_REVIEW').length);
      }
      if (productStatus === 'PENDING' && (!append || cursors.product)) {
        setPendingProdCount((previous) => append
          ? previous + newProducts.filter((item) => item.status === 'PENDING_APPROVAL').length
          : newProducts.filter((item) => item.status === 'PENDING_APPROVAL').length);
      }
      setNextSkuCursor(data.nextSkuCursor || null);
      setNextProductCursor(data.nextProductCursor || null);
      setHasMoreSkus(Boolean(data.hasMoreSkus));
      setHasMoreProducts(Boolean(data.hasMoreProducts));
      setMasterSummary(Array.isArray(data.masterCatalogSummary) ? data.masterCatalogSummary : []);
      setAuditLogs(nextAuditLogs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load queue.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoading(true);
      void loadQueue('PENDING', 'PENDING');
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadQueue]);

  const handleSkuAction = async (
    submission: SkuSubmissionRow,
    action: 'MATCH_EXISTING' | 'APPROVE_NEW_MASTER' | 'REQUEST_CHANGES' | 'REJECT',
    explicitMasterId?: string
  ) => {
    const masterItemId = explicitMasterId || manualMatchTarget[submission.id];
    const moderationNote = (notesById[submission.id] || '').trim();
    if (action === 'MATCH_EXISTING' && !masterItemId) {
      setErrorMsg('Select an existing Master Catalogue product to match.');
      return;
    }
    if ((action === 'REQUEST_CHANGES' || action === 'REJECT') && !moderationNote) {
      setErrorMsg('Please enter a moderation note explaining why changes/rejection are required.');
      return;
    }

    setBusyId(submission.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/moderation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId: submission.id,
          action,
          masterItemId,
          moderationNote,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        await loadQueue(skuFilter, productFilter);
        onDataChanged?.();
        throw new Error(data.error || 'This SKU was already reviewed by another admin. Queue refreshed.');
      }
      if (!res.ok) throw new Error(data.error || 'SKU synchronization action failed.');
      setFeedback(
        data.idempotent
          ? `SKU already synchronized (${data.status}).`
          : action === 'MATCH_EXISTING'
            ? `Matched seller SKU to Master product (${masterItemId}). Seller price & stock were preserved.`
            : action === 'APPROVE_NEW_MASTER'
              ? `Approved as new Master Catalogue SKU (${data.systemSku || data.masterItemId}).`
              : `Updated SKU submission (${action}).`
      );
      if (skuFilter === 'PENDING') {
        setSkuSubmissions((previous) => previous.filter((item) => item.id !== submission.id));
        setPendingSkuCount((previous) => Math.max(0, previous - 1));
        queueCacheRef.current = {};
      }
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleModerateProducts = async (
    ids: string[],
    action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES',
    note?: string
  ) => {
    if (ids.length === 0) return;
    if ((action === 'REJECT' || action === 'REQUEST_CHANGES') && !(note || '').trim()) {
      setErrorMsg('Please provide a reason note before requesting changes or rejecting.');
      return;
    }
    setBusyId(ids[0]);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/moderation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeItemIds: ids,
          action,
          moderationNote: note || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Moderation failed.');
      setFeedback(`Updated ${data.updatedCount || ids.length} seller product(s) -> ${action}`);
      if (productFilter === 'PENDING') {
        const removedCount = sellerProducts.filter(
          (item) => ids.includes(item.id) && item.status === 'PENDING_APPROVAL'
        ).length;
        setSellerProducts((previous) => previous.filter((item) => !ids.includes(item.id)));
        setPendingProdCount((previous) => Math.max(0, previous - removedCount));
        queueCacheRef.current = {};
      }
      setSelectedProductIds([]);
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not moderate products.');
    } finally {
      setBusyId(null);
    }
  };

  const q = searchTerm.trim().toLowerCase();
  const visibleSkus = skuSubmissions.filter((s) => {
    if (skuFilter === 'PENDING' && s.status !== 'PENDING_REVIEW') return false;
    if (skuFilter === 'PROCESSED' && s.status === 'PENDING_REVIEW') return false;
    if (!q) return true;
    return (
      String(s.name?.en || '').toLowerCase().includes(q) ||
      String(s.storeName || '').toLowerCase().includes(q) ||
      String(s.brand || '').toLowerCase().includes(q) ||
      String(s.barcode || '').toLowerCase().includes(q)
    );
  });

  const visibleProducts = sellerProducts.filter((p) => {
    if (productFilter === 'PENDING' && p.status !== 'PENDING_APPROVAL') return false;
    if (productFilter === 'PROCESSED' && p.status === 'PENDING_APPROVAL') return false;
    if (!q) return true;
    return (
      String(p.name?.en || '').toLowerCase().includes(q) ||
      String(p.storeName || '').toLowerCase().includes(q) ||
      String(p.brand || '').toLowerCase().includes(q)
    );
  });

  const activeFilterState = subTab === 'sku_sync' ? skuFilter : productFilter;

  const handleToggleQueueFilter = (nextFilter: 'PENDING' | 'PROCESSED') => {
    const nextSkuStatus = subTab === 'sku_sync' ? nextFilter : skuFilter;
    const nextProdStatus = subTab === 'products' ? nextFilter : productFilter;
    if (subTab === 'sku_sync') {
      if (skuFilter === nextFilter) return;
      setSkuFilter(nextFilter);
    } else if (subTab === 'products') {
      if (productFilter === nextFilter) return;
      setProductFilter(nextFilter);
      setSelectedProductIds([]);
    } else {
      return;
    }
    const cacheKey = `${nextSkuStatus}:${nextProdStatus}`;
    const cached = queueCacheRef.current[cacheKey];
    if (cached) {
      setSkuSubmissions(cached.skuSubmissions);
      setSellerProducts(cached.sellerProducts);
      setNextSkuCursor(cached.nextSkuCursor);
      setNextProductCursor(cached.nextProductCursor);
      setHasMoreSkus(cached.hasMoreSkus);
      setHasMoreProducts(cached.hasMoreProducts);
      setAuditLogs(cached.auditLogs);
      setLoading(false);
      void loadQueue(nextSkuStatus, nextProdStatus, {}, false, true);
      return;
    }
    setLoading(true);
    void loadQueue(nextSkuStatus, nextProdStatus, {}, false, false);
  };

  return (
    <StickyContainer hasBottomBar={selectedProductIds.length > 0} className="space-y-3">
      {/* Clean 2-Row Moderation Header (Row 1: primary tabs; Row 2: Pending|Approved + Search + Refresh) */}
      <div
        role="region"
        aria-label="Product moderation and SKU sync controls"
        className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs sm:p-3.5"
      >
        {/* Row 1: Primary tabs (full-width scroll, zero collision) */}
        <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto touch-pan-x border-b border-slate-100 dark:border-slate-800 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setSubTab('sku_sync')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition ${
              subTab === 'sku_sync'
                ? 'bg-[#1E3A8A] text-white shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>SKU Sync ({pendingSkuCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('products')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition ${
              subTab === 'products'
                ? 'bg-[#1E3A8A] text-white shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
            }`}
          >
            <PackageCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Listings ({pendingProdCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition ${
              subTab === 'audit'
                ? 'bg-[#1E3A8A] text-white shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
            }`}
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>Audit ({auditLogs.length})</span>
          </button>
        </div>

        {/* Row 2: Pending | Approved + Search + Refresh */}
        <div className="flex min-w-0 items-center gap-1.5">
          {subTab !== 'audit' && (
            <div
              role="tablist"
              aria-label="Queue status"
              className="inline-flex shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-0.5"
            >
              {(['PENDING', 'PROCESSED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  role="tab"
                  aria-selected={activeFilterState === st}
                  onClick={() => handleToggleQueueFilter(st)}
                  className={`min-h-[34px] whitespace-nowrap rounded-lg px-2 text-[11px] font-extrabold transition sm:px-2.5 sm:text-xs ${
                    activeFilterState === st
                      ? 'bg-[#1E3A8A] text-white shadow-2xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
                  }`}
                >
                  {st === 'PENDING' ? 'Pending' : 'Approved'}
                </button>
              ))}
            </div>
          )}

          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search SKU..."
              aria-label="Search product, store, or SKU"
              className="h-[38px] w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 pr-2.5 pl-8 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] sm:text-xs"
            />
          </div>

          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void loadQueue(skuFilter, productFilter, {}, false, true)}
            aria-label="Refresh moderation queue"
            title="Refresh"
            className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-red-700 dark:text-rose-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadQueue(skuFilter, productFilter);
            }}
            className="rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-red-700 dark:text-rose-300 shadow-xs"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : subTab === 'sku_sync' ? (
        <div className="space-y-3">
          {visibleSkus.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-8 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                {skuFilter === 'PENDING'
                  ? 'No pending SKU submissions to review'
                  : 'No processed SKU submissions'}
              </p>
              <button
                type="button"
                onClick={() =>
                  handleToggleQueueFilter(skuFilter === 'PENDING' ? 'PROCESSED' : 'PENDING')
                }
                className="mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {skuFilter === 'PENDING' ? 'View Approved / Processed' : 'Back to Pending Queue'}
              </button>
            </div>
          ) : (
            visibleSkus.map((sub) => {
              const busy = busyId === sub.id;
              const isPending = sub.status === 'PENDING_REVIEW';
              return (
                <GlowCard
                  key={sub.id}
                  id={`sku-${sub.id}`}
                  variant={isPending ? 'prominent' : 'subtle'}
                  tone={isPending ? 'amber' : sub.status.includes('APPROVED') || sub.status.includes('MATCHED') ? 'emerald' : 'brand'}
                  className="scroll-mt-24 space-y-3 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {sub.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={sub.imageUrl}
                          alt={sub.name?.en}
                          className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 object-cover"
                        />
                      ) : (
                        <div
                          aria-label="No product image"
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-[#1E3A8A]/65 dark:text-blue-300"
                        >
                          <Package className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{sub.name?.en}</h3>
                          <GlowBadge
                            tone={
                              sub.status === 'PENDING_REVIEW'
                                ? 'amber'
                                : sub.status.includes('APPROVED') || sub.status.includes('MATCHED')
                                  ? 'emerald'
                                  : 'brand'
                            }
                            prominent={isPending}
                          >
                            {sub.status.replace(/_/g, ' ')}
                          </GlowBadge>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{sub.storeName}</span>
                          {sub.brand ? ` · ${sub.brand}` : ''}
                          {sub.unit ? ` · ${sub.unit}` : ''}
                          {sub.categoryId ? ` · ${sub.categoryId}` : ''}
                        </p>
                        {(sub.sellerSku || sub.barcode || sub.canonicalSystemSku || sub.canonicalSku) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            {sub.sellerSku && (
                              <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                {sub.sellerSku}
                              </span>
                            )}
                            {sub.barcode && (
                              <span className="font-mono text-[10px] text-slate-400">
                                EAN {sub.barcode}
                              </span>
                            )}
                            {(sub.canonicalSystemSku || sub.canonicalSku) && (
                              <span className="font-mono text-[10px] text-slate-400">
                                {sub.canonicalSystemSku || sub.canonicalSku}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Candidate Master Catalogue Matches */}
                  {isPending && (
                    <div className="space-y-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3">
                      {sub.possibleMasterMatches && sub.possibleMasterMatches.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs font-bold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
                            Suggested Master Matches
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {sub.possibleMasterMatches.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSkuAction(sub, 'MATCH_EXISTING', cand.id)}
                                className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-left transition hover:border-[#1E3A8A] dark:hover:border-blue-400 disabled:opacity-50"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                                    {cand.nameEn}
                                  </p>
                                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                    {cand.brand ? `${cand.brand} • ` : ''}
                                    {cand.unit} • Score {cand.score}
                                  </p>
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1E3A8A] px-2.5 py-1.5 text-xs font-bold text-white">
                                  <GitMerge className="h-3 w-3" /> Match
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No automatic Master match found. Match manually below or approve as a new Master SKU.
                        </p>
                      )}

                      <div className="space-y-2">
                        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                          <BrandedSelectField
                            value={manualMatchTarget[sub.id] || ''}
                            onChange={(value) =>
                              setManualMatchTarget((prev) => ({ ...prev, [sub.id]: value }))
                            }
                            title="Pick Master SKU manually"
                            placeholder="Pick Master SKU manually..."
                            searchable
                            options={masterSummary.map((master) => ({
                              value: master.id,
                              label: `${master.nameEn} (${master.unit || master.categoryId})`,
                              searchText: master.id,
                            }))}
                            className="box-border min-h-[40px] w-full min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy || !manualMatchTarget[sub.id]}
                            onClick={() => void handleSkuAction(sub, 'MATCH_EXISTING')}
                            className="min-h-[40px] shrink-0 rounded-xl border border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 px-3.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45 disabled:opacity-40"
                          >
                            Link Master
                          </button>
                        </div>

                        <input
                          value={notesById[sub.id] || ''}
                          onChange={(e) =>
                            setNotesById((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Review note / feedback to seller (required for reject)"
                          className="box-border min-h-[40px] w-full min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                        />
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSkuAction(sub, 'APPROVE_NEW_MASTER')}
                            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-3 text-xs font-extrabold text-white hover:bg-emerald-600 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Approve SKU</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSkuAction(sub, 'REQUEST_CHANGES')}
                            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 text-xs font-extrabold text-amber-800 dark:text-amber-300 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            <span>Request Changes</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSkuAction(sub, 'REJECT')}
                          className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/35 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5 shrink-0" /> Reject SKU
                        </button>
                      </div>
                    </div>
                  )}
                </GlowCard>
              );
            })
          )}
        </div>
      ) : subTab === 'products' ? (
        <div className="space-y-3">
          {productFilter === 'PENDING' && selectedProductIds.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/45 px-3 py-2">
              <span className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                {selectedProductIds.length} selected
              </span>
              <button
                type="button"
                onClick={() => void handleModerateProducts(selectedProductIds, 'APPROVE')}
                className="min-h-[36px] rounded-xl bg-[#10B981] px-3 text-xs font-extrabold text-white"
              >
                Approve Selected
              </button>
            </div>
          )}

          {visibleProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-8 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                <PackageCheck className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                {productFilter === 'PENDING'
                  ? 'No pending seller listings to review'
                  : 'No processed seller listings'}
              </p>
              <button
                type="button"
                onClick={() =>
                  handleToggleQueueFilter(productFilter === 'PENDING' ? 'PROCESSED' : 'PENDING')
                }
                className="mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {productFilter === 'PENDING'
                  ? 'View Approved / Processed'
                  : 'Back to Pending Queue'}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleProducts.map((item) => {
                const checked = selectedProductIds.includes(item.id);
                const busy = busyId === item.id;
                return (
                  <div key={item.id} className="hd-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      {productFilter === 'PENDING' && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedProductIds((prev) =>
                              e.target.checked
                                ? [...prev, item.id]
                                : prev.filter((x) => x !== item.id)
                            )
                          }
                          className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                        />
                      )}
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageUrl}
                          alt={item.name?.en || item.id}
                          className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 object-cover"
                        />
                      ) : (
                        <div
                          aria-label="No product image"
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-[#1E3A8A]/65 dark:text-blue-300"
                        >
                          <Package className="h-5 w-5" aria-hidden="true" />
                        </div>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {item.name?.en || item.id}
                          </h3>
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                            {item.status}
                          </span>
                          {item.isSellerCreated && (
                            <span className="rounded-full bg-blue-50 dark:bg-blue-950/45 px-2 py-0.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
                              Seller SKU
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Store: <strong>{item.storeName}</strong> • ₹{item.sellingPrice ?? 0}
                          {item.mrp ? ` (MRP ₹${item.mrp})` : ''} • Stock: {item.stockQty ?? 0}
                        </p>
                      </div>
                    </div>

                    {productFilter === 'PENDING' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={notesById[item.id] || ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Note (optional / reject reason)"
                        className="rounded-xl border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs"
                      />
                      {item.status !== 'APPROVED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleModerateProducts([item.id], 'APPROVE', notesById[item.id])
                          }
                          className="rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          Approve
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleModerateProducts(
                            [item.id],
                            'REQUEST_CHANGES',
                            notesById[item.id]
                          )
                        }
                        className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-300 disabled:opacity-50"
                      >
                        Request Changes
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleModerateProducts([item.id], 'REJECT', notesById[item.id])
                        }
                        className="rounded-xl border border-rose-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="hd-surface space-y-2 p-4">
          <h3 className="text-sm font-bold text-[#1E3A8A] dark:text-blue-300">SKU Synchronization Audit Trail</h3>
          {auditLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No SKU synchronization actions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-slate-800 dark:text-slate-200">
                      {log.action} • Master {log.masterItemId || '—'}{' '}
                      {log.systemSku || log.canonicalSku ? `(${log.systemSku || log.canonicalSku})` : ''}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Actor: {log.actorEmail || 'Admin'} {log.note ? `• Note: ${log.note}` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-slate-400">
                    {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {!loading && subTab === 'sku_sync' && hasMoreSkus && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => void loadQueue(skuFilter, productFilter, { sku: nextSkuCursor }, true)}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 disabled:opacity-50"
        >
          {loadingMore ? 'Loading…' : 'Load More Submissions'}
        </button>
      )}
      {!loading && subTab === 'products' && hasMoreProducts && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => void loadQueue(skuFilter, productFilter, { product: nextProductCursor }, true)}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 disabled:opacity-50"
        >
          {loadingMore ? 'Loading…' : 'Load More Products'}
        </button>
      )}
      <StickyBulkActionBar
        selectedCount={selectedProductIds.length}
        itemLabel="listings selected"
        aboveDock
        onClear={() => setSelectedProductIds([])}
      >
        <StickyButton
          variant="success"
          loading={Boolean(busyId)}
          onClick={() => void handleModerateProducts(selectedProductIds, 'APPROVE')}
          className="min-h-9 px-3 py-1.5 text-xs"
        >
          Approve Selected
        </StickyButton>
      </StickyBulkActionBar>
    </StickyContainer>
  );
}
