'use client';

import { TableSkeleton } from '@/components/common/HyloSkeletons';
import {
  StickyBar,
  StickyBulkActionBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUp,
  BarChart3,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  History,
  MoreVertical,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Tablet,
  Monitor,
  Eye,
  X,
  Tag,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { apiFetch } from '@/lib/api/client';
import type {
  AdminSubRole,
  OfferAuditLog,
  OfferAudience,
  OfferDailyStats,
  OfferPlacement,
  OfferStatus,
  OfferType,
  PromotionalOffer,
} from '@/types/promotional-offers';
import {
  ADMIN_ROLE_LABELS,
  canEditAudience,
  getPromoPermissions,
} from '@/lib/auth/promo-rbac';
import { detectCampaignGuardrailWarnings } from '@/lib/offers/campaign-presets';
import { OfferWizardModal } from './OfferWizardModal';

type CampaignViewTab = 'campaigns' | 'calendar' | 'analytics' | 'audit';

interface Props {
  onDataChanged?: () => void;
  onWizardOpenChange?: (open: boolean) => void;
  initialSubTab?: CampaignViewTab;
  initialStatusFilter?: OfferStatus | 'all';
  initialOpenWizard?: boolean;
}

const STATUS_BADGES: Record<OfferStatus, string> = {
  draft: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  pending_approval: 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200',
  scheduled: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200',
  live: 'bg-[#10B981] text-white',
  paused: 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300',
  expired: 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300',
  archived: 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400',
};

export function PromotionalOffersManager({
  onDataChanged,
  onWizardOpenChange,
  initialSubTab = 'campaigns',
  initialStatusFilter = 'all',
  initialOpenWizard = false,
}: Props) {
  const [subTab, setSubTab] = useState<CampaignViewTab>(initialSubTab);
  const [subRole, setSubRole] = useState<AdminSubRole>('super_admin');
  const [offers, setOffers] = useState<PromotionalOffer[]>([]);
  const [stats, setStats] = useState<OfferDailyStats[]>([]);
  const [auditLogs, setAuditLogs] = useState<OfferAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [audienceFilter, setAudienceFilter] = useState<OfferAudience | 'all'>('all');
  const [placementFilter, setPlacementFilter] = useState<OfferPlacement | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<OfferStatus | 'all'>(initialStatusFilter);
  const [offerTypeFilter, setOfferTypeFilter] = useState<OfferType | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMenuOfferId, setOpenMenuOfferId] = useState<string | null>(null);

  const [wizardOpen, setWizardOpen] = useState(initialOpenWizard);

  useEffect(() => {
    onWizardOpenChange?.(wizardOpen);
    return () => {
      onWizardOpenChange?.(false);
    };
  }, [wizardOpen, onWizardOpenChange]);
  const [editingOffer, setEditingOffer] = useState<PromotionalOffer | null>(null);
  const [previewOffer, setPreviewOffer] = useState<PromotionalOffer | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'mobile' | 'tablet' | 'desktop'>('mobile');
  const [previewLinkCopied, setPreviewLinkCopied] = useState(false);
  const [deleteOfferTarget, setDeleteOfferTarget] = useState<PromotionalOffer | null>(null);
  const [deletingOffer, setDeletingOffer] = useState(false);

  const confirmDeleteOffer = async (extra?: { reason?: string }) => {
    if (!deleteOfferTarget) return;
    setDeletingOffer(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({ id: deleteOfferTarget.id });
      if (extra?.reason) qs.set('reason', extra.reason);
      const res = await apiFetch(`/api/v1/admin/offers?${qs.toString()}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not move offer to Trash.');
      setToast(`Moved "${deleteOfferTarget.campaignName}" to Admin Trash.`);
      setDeleteOfferTarget(null);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeletingOffer(false);
    }
  };

  const perms = useMemo(() => getPromoPermissions(subRole), [subRole]);

  const loadAll = useCallback(async () => {
    try {
      const response = await apiFetch('/api/v1/admin/offers');
      const result = (await response.json()) as {
        error?: string;
        subRole?: AdminSubRole;
        offers?: PromotionalOffer[];
        stats?: OfferDailyStats[];
        auditLogs?: OfferAuditLog[];
      };
      if (!response.ok) throw new Error(result.error || 'Could not load promotional offers.');
      setSubRole(result.subRole || 'super_admin');
      const nowMs = Date.now();
      const list = (result.offers || []).map((offer) => {
        const computedStatus =
          (offer.status === 'live' || offer.status === 'scheduled') &&
          offer.schedule?.endAt &&
          Date.parse(offer.schedule.endAt) < nowMs
            ? 'expired'
            : offer.status;
        return { ...offer, status: computedStatus };
      });
      setOffers(list.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)));
      setStats(result.stats || []);
      setAuditLogs(result.auditLogs || []);
      setErrorMsg(null);
    } catch (loadError) {
      setErrorMsg(loadError instanceof Error ? loadError.message : 'Could not load promotional offers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadAll);
  }, [loadAll]);

  const statsByOffer = useMemo(() => {
    const map: Record<string, { impressions: number; clicks: number; redemptions: number }> = {};
    for (const s of stats) {
      if (!map[s.offerId]) map[s.offerId] = { impressions: 0, clicks: 0, redemptions: 0 };
      map[s.offerId].impressions += Number(s.impressions || 0);
      map[s.offerId].clicks += Number(s.clicks || 0);
      map[s.offerId].redemptions += Number(s.redemptions || 0);
    }
    return map;
  }, [stats]);

  const totalAnalytics = useMemo(() => {
    let impressions = 0;
    let clicks = 0;
    let redemptions = 0;
    for (const s of stats) {
      impressions += Number(s.impressions || 0);
      clicks += Number(s.clicks || 0);
      redemptions += Number(s.redemptions || 0);
    }
    const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(1) : '0.0';
    return { impressions, clicks, redemptions, ctr };
  }, [stats]);

  const guardrailsByOffer = useMemo(() => detectCampaignGuardrailWarnings(offers), [offers]);
  const totalGuardrailWarnings = useMemo(
    () => Object.values(guardrailsByOffer).reduce((sum, list) => sum + list.length, 0),
    [guardrailsByOffer]
  );

  const filteredOffers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return offers.filter((o) => {
      if (audienceFilter !== 'all' && o.audience !== audienceFilter) return false;
      if (placementFilter !== 'all' && !(o.placements || []).includes(placementFilter)) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (offerTypeFilter !== 'all' && o.offerType !== offerTypeFilter) return false;
      if (!q) return true;
      return (
        o.campaignName.toLowerCase().includes(q) ||
        (o.copy?.title?.en || '').toLowerCase().includes(q) ||
        (o.coupon?.code || '').toLowerCase().includes(q)
      );
    });
  }, [offers, audienceFilter, placementFilter, statusFilter, offerTypeFilter, searchQuery]);

  const handlePrioritize = async (offer: PromotionalOffer, nextPriority: number) => {
    setErrorMsg(null);
    setOpenMenuOfferId(null);
    try {
      const response = await apiFetch('/api/v1/admin/offers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId: offer.id,
          action: 'prioritize',
          offer: { priority: nextPriority },
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not update priority.');
      setToast(`Updated "${offer.campaignName}" priority to ${nextPriority}.`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Priority update failed.');
    }
  };

  const handleSaveWizard = async (
    payload: Omit<PromotionalOffer, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
    targetStatus: OfferStatus,
    options?: { closeAfter?: boolean }
  ): Promise<PromotionalOffer> => {
    setErrorMsg(null);
    let savedOffer: PromotionalOffer;
    try {
      const isPublished = targetStatus === 'live' || targetStatus === 'scheduled';
      const action = isPublished
        ? 'approve_and_publish'
        : targetStatus === 'pending_approval'
        ? 'submit_for_approval'
        : editingOffer
        ? 'update'
        : 'create';
      const response = await apiFetch('/api/v1/admin/offers', {
        method: editingOffer ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingOffer
            ? { offerId: editingOffer.id, offer: payload, targetStatus, action }
            : { action: 'create', offer: payload, targetStatus }
        ),
      });
      const result = (await response.json()) as { error?: string; offer?: PromotionalOffer };
      if (!response.ok || !result.offer) {
        throw new Error(result.error || 'Could not save this offer.');
      }
      savedOffer = result.offer;
      setToast(
        `${editingOffer ? 'Updated' : 'Created'} "${result.offer.campaignName}" (${result.offer.status}).`
      );
    } catch (saveError) {
      setErrorMsg(saveError instanceof Error ? saveError.message : 'Could not save this offer.');
      throw saveError;
    }

    const shouldClose = options?.closeAfter ?? targetStatus !== 'draft';
    if (shouldClose) {
      setWizardOpen(false);
      setEditingOffer(null);
    } else {
      setEditingOffer(savedOffer);
    }
    await loadAll();
    onDataChanged?.();
    return savedOffer;
  };

  const handleStatusChange = async (
    offer: PromotionalOffer,
    nextStatus: OfferStatus,
    auditAction: 'submit_for_approval' | 'approve_and_publish' | 'pause' | 'resume' | 'archive'
  ) => {
    setErrorMsg(null);
    try {
      const response = await apiFetch('/api/v1/admin/offers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId: offer.id,
          targetStatus: nextStatus,
          action: auditAction,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Action failed.');
      setToast(`"${offer.campaignName}" is now ${nextStatus.replace('_', ' ')}.`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed. Check Firestore rules.';
      setErrorMsg(msg);
    }
  };

  const handleDuplicate = async (offer: PromotionalOffer) => {
    setErrorMsg(null);
    try {
      const response = await apiFetch('/api/v1/admin/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'duplicate', sourceOfferId: offer.id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Duplicate failed.');
      setToast(`Duplicated "${offer.campaignName}" as Draft.`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Duplicate failed.');
    }
  };

  const handleBulkAction = async (action: 'pause' | 'resume' | 'archive') => {
    if (selectedIds.length === 0) return;
    const targets = offers.filter((o) => selectedIds.includes(o.id));
    for (const o of targets) {
      const nextStatus: OfferStatus =
        action === 'pause' ? 'paused' : action === 'resume' ? 'live' : 'archived';
      await handleStatusChange(o, nextStatus, action);
    }
    setSelectedIds([]);
  };

  const handleExportCsv = () => {
    const headers = [
      'Offer ID',
      'Campaign Name',
      'Audience',
      'Status',
      'Coupon',
      'Priority',
      'Impressions',
      'Clicks',
      'Redemptions',
      'Start At',
      'End At',
    ];
    const rows = offers.map((o) => {
      const st = statsByOffer[o.id] || { impressions: 0, clicks: 0, redemptions: 0 };
      return [
        o.id,
        `"${(o.campaignName || '').replace(/"/g, '""')}"`,
        o.audience,
        o.status,
        o.coupon?.code || '',
        o.priority,
        st.impressions,
        st.clicks,
        o.coupon?.redemptionCount ?? st.redemptions,
        o.schedule?.startAt || '',
        o.schedule?.endAt || '',
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hylodirect-offers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const counts = useMemo(() => {
    const active = offers.filter((o) => o.status === 'live').length;
    const scheduled = offers.filter((o) => o.status === 'scheduled').length;
    const pausedOrDraft = offers.filter(
      (o) => o.status === 'paused' || o.status === 'draft' || o.status === 'pending_approval'
    ).length;
    const topOffer =
      offers.find((o) => o.status === 'live') ||
      offers.find((o) => o.status === 'scheduled') ||
      offers[0] ||
      null;
    return { active, scheduled, pausedOrDraft, topOffer };
  }, [offers]);

  const availableOfferTypes = useMemo(() => {
    const set = new Set<OfferType>();
    for (const o of offers) set.add(o.offerType);
    return Array.from(set);
  }, [offers]);

  return (
    <div className="space-y-3.5" onClick={() => openMenuOfferId && setOpenMenuOfferId(null)}>
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Unified Smart & Intelligent Campaigns Hub Summary */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/40 text-[#F59E0B]">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50 sm:text-base">
                  Smart &amp; Intelligent Campaigns
                </h2>
                <span className="rounded-full bg-blue-50 dark:bg-blue-950/45 px-2 py-0.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
                  {ADMIN_ROLE_LABELS[subRole]}
                </span>
              </div>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {counts.topOffer
                  ? `Top: ${counts.topOffer.campaignName} (${counts.topOffer.status})`
                  : 'Create goal-based Customer & Store Owner campaigns'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {perms.canExportCsv && (
              <button
                type="button"
                onClick={handleExportCsv}
                aria-label="Export Campaigns CSV"
                title="Export CSV"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            )}
            {(perms.canCreateCustomerOffer || perms.canCreateStoreOwnerOffer) && (
              <button
                type="button"
                onClick={() => {
                  setEditingOffer(null);
                  setWizardOpen(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-[#F59E0B] shadow-2xs hover:bg-[#14295F]"
              >
                <Plus className="h-4 w-4" />
                <span>Create Campaign</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              setSubTab('campaigns');
              setStatusFilter('live');
            }}
            className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/35 px-3 py-2 text-left transition hover:bg-emerald-50 dark:hover:bg-emerald-900/35"
          >
            <span className="block text-xs font-extrabold uppercase text-emerald-800 dark:text-emerald-300">Active</span>
            <span className="text-lg font-extrabold text-emerald-950 dark:text-emerald-200 tabular-nums">{counts.active}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('campaigns');
              setStatusFilter('scheduled');
            }}
            className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/60 dark:bg-indigo-950/50 px-3 py-2 text-left transition hover:bg-indigo-50 dark:hover:bg-indigo-900/50"
          >
            <span className="block text-xs font-extrabold uppercase text-indigo-800 dark:text-indigo-300">Scheduled</span>
            <span className="text-lg font-extrabold text-indigo-950 tabular-nums">{counts.scheduled}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('campaigns');
              setStatusFilter('paused');
            }}
            className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/35 px-3 py-2 text-left transition hover:bg-amber-50 dark:hover:bg-amber-900/35"
          >
            <span className="block text-xs font-extrabold uppercase text-amber-900 dark:text-amber-200">Paused / Draft</span>
            <span className="text-lg font-extrabold text-amber-950 dark:text-amber-200 tabular-nums">{counts.pausedOrDraft}</span>
          </button>
        </div>

        {totalGuardrailWarnings > 0 && (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-bold text-amber-950 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
            <span>
              {totalGuardrailWarnings} guardrail alert(s) detected across campaigns (schedule overlap, duplicates, or caps).
            </span>
          </div>
        )}
      </div>

      {/* Compact Segmented View Control */}
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-1">
        {(
          [
            { id: 'campaigns', label: `Campaigns (${offers.length})` },
            { id: 'calendar', label: 'Timeline' },
            { id: 'analytics', label: 'Analytics' },
            { id: 'audit', label: 'Audit' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`min-h-[38px] rounded-lg px-2 text-xs font-extrabold transition ${
              subTab === t.id
                ? 'bg-[#1E3A8A] text-[#F59E0B] shadow-2xs'
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/70'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* CAMPAIGNS LIST VIEW */}
      {subTab === 'campaigns' && (
        <StickyContainer hasBottomBar={selectedIds.length > 0}>
          <StickyBar position="inline-top" ariaLabel="Campaign search and filters" className="mb-3 space-y-2">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search campaign, title, or coupon..."
                className="min-h-[40px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pr-9 pl-9 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 right-1 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <BrandedSelectField
                value={audienceFilter}
                aria-label="Filter by audience"
                title="Filter by audience"
                onChange={(val) => setAudienceFilter(val as OfferAudience | 'all')}
                options={[
                  { value: 'all', label: 'All Audiences' },
                  { value: 'customer', label: 'Customer' },
                  { value: 'store_owner', label: 'Store Owner' },
                  { value: 'both', label: 'Shared (Both)' },
                ]}
                className="h-9 min-h-[36px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300"
              />

              <BrandedSelectField
                value={placementFilter}
                aria-label="Filter by placement"
                title="Filter by placement"
                onChange={(val) => setPlacementFilter(val as OfferPlacement | 'all')}
                options={[
                  { value: 'all', label: 'All Placements' },
                  { value: 'customer_landing_carousel', label: 'Customer Carousel' },
                  { value: 'customer_search_banner', label: 'Customer Search' },
                  { value: 'store_owner_landing_carousel', label: 'SO Carousel' },
                  { value: 'store_owner_dashboard_banner', label: 'SO Dashboard' },
                ]}
                className="h-9 min-h-[36px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300"
              />

              <BrandedSelectField
                value={statusFilter}
                aria-label="Filter by status"
                title="Filter by status"
                onChange={(val) => setStatusFilter(val as OfferStatus | 'all')}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'live', label: 'Live' },
                  { value: 'pending_approval', label: 'Pending Approval' },
                  { value: 'scheduled', label: 'Scheduled' },
                  { value: 'draft', label: 'Draft' },
                  { value: 'paused', label: 'Paused' },
                  { value: 'expired', label: 'Expired' },
                  { value: 'archived', label: 'Archived' },
                ]}
                className="h-9 min-h-[36px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300"
              />

              <BrandedSelectField
                value={offerTypeFilter}
                aria-label="Filter by offer type"
                title="Filter by offer type"
                onChange={(val) => setOfferTypeFilter(val as OfferType | 'all')}
                options={[
                  { value: 'all', label: 'All Offer Types' },
                  ...availableOfferTypes.map((ot) => ({
                    value: ot,
                    label: ot.replace(/_/g, ' '),
                  })),
                ]}
                className="h-9 min-h-[36px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300"
              />
            </div>
          </StickyBar>

          {loading ? (
            <TableSkeleton rows={4} />
          ) : filteredOffers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No campaigns match the active filters.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOffers.map((offer) => {
                const st = statsByOffer[offer.id] || { impressions: 0, clicks: 0, redemptions: 0 };
                const ctr =
                  st.impressions > 0 ? ((st.clicks / st.impressions) * 100).toFixed(1) : '0.0';
                const maxRed = offer.coupon?.maxRedemptions || 0;
                const usedRed = offer.coupon?.redemptionCount ?? st.redemptions;
                const redPct = maxRed > 0 ? Math.min(100, Math.round((usedRed / maxRed) * 100)) : 0;
                const canEditThis =
                  offer.status !== 'archived' && canEditAudience(subRole, offer.audience);
                const cardGuardrails = guardrailsByOffer[offer.id] || [];
                const menuOpen = openMenuOfferId === offer.id;

                return (
                  <div
                    key={offer.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(offer.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, offer.id]
                                : prev.filter((x) => x !== offer.id)
                            )
                          }
                          className="mt-1 h-4 w-4 accent-[#1E3A8A]"
                        />
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                            {offer.copy?.title?.en || offer.campaignName}
                          </h3>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {offer.audience.replace('_', ' ')} · {offer.offerType.replace(/_/g, ' ')} ·{' '}
                            {offer.copy?.subtitle?.en || offer.campaignName}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                          STATUS_BADGES[offer.status]
                        }`}
                      >
                        {offer.status.replace('_', ' ')}
                      </span>
                    </div>

                    {cardGuardrails.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {cardGuardrails.map((gw) => (
                          <p
                            key={gw.code}
                            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold ${
                              gw.severity === 'error'
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{gw.message}</span>
                          </p>
                        ))}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      {offer.coupon?.code && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2 py-0.5 font-extrabold text-[#1E3A8A] dark:text-blue-300">
                          <Tag className="h-3 w-3" />
                          <span className="font-code-id">{offer.coupon.code}</span>
                        </span>
                      )}
                      <span>Priority: {offer.priority}</span>
                      <span>•</span>
                      <span>
                        {st.impressions} Views • {st.clicks} Clicks • {ctr}% CTR
                      </span>
                    </div>

                    {maxRed > 0 && (
                      <div className="mt-2.5">
                        <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <span>
                            {usedRed}/{maxRed} Redemptions
                          </span>
                          <span>{redPct}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full origin-left rounded-full bg-[#1E3A8A] transition-transform duration-300"
                            style={{ transform: `scaleX(${redPct / 100})` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Compact Action Row: Primary Status Action + Overflow Menu */}
                    <div className="relative mt-3 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {offer.status === 'pending_approval' && perms.canApproveAndPublish ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(offer, 'live', 'approve_and_publish')}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 text-xs font-extrabold text-white hover:bg-emerald-600"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve &amp; Publish
                          </button>
                        ) : offer.status === 'draft' && perms.canSubmitForApproval ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleStatusChange(offer, 'pending_approval', 'submit_for_approval')
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 text-xs font-bold text-amber-900 dark:text-amber-200"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Submit for Approval
                          </button>
                        ) : perms.canPauseOrResume && offer.status === 'live' ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(offer, 'paused', 'pause')}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            Pause
                          </button>
                        ) : perms.canPauseOrResume && offer.status === 'paused' ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(offer, 'live', 'resume')}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 text-xs font-extrabold text-white hover:bg-emerald-600"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                            Resume
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => {
                            setPreviewOffer(offer);
                            setPreviewDevice('mobile');
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </button>
                      </div>

                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          aria-label={`More actions for ${offer.campaignName}`}
                          aria-expanded={menuOpen}
                          onClick={() => setOpenMenuOfferId(menuOpen ? null : offer.id)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {menuOpen && (
                          <div className="absolute right-0 bottom-11 z-30 w-48 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-1 shadow-xl">
                            {canEditThis && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuOfferId(null);
                                  setEditingOffer(offer);
                                  setWizardOpen(true);
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Pencil className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                                Edit Campaign
                              </button>
                            )}
                            {perms.canEditScheduleAndTargeting && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePrioritize(offer, Number(offer.priority || 100) + 10)
                                }
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                                Prioritize (+10)
                              </button>
                            )}
                            {canEditThis && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuOfferId(null);
                                  void handleDuplicate(offer);
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                                Duplicate Draft
                              </button>
                            )}
                            {perms.canArchive && offer.status !== 'archived' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuOfferId(null);
                                  void handleStatusChange(offer, 'archived', 'archive');
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Archive className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                                Archive
                              </button>
                            )}
                            {perms.canArchive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuOfferId(null);
                                  setDeleteOfferTarget(offer);
                                }}
                                className="flex w-full items-center gap-2 border-t border-slate-100 dark:border-slate-800 px-3 py-2 text-left text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/35"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Move to Trash
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </StickyContainer>
      )}

      {/* CALENDAR VIEW */}
      {subTab === 'calendar' && (
        <div className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Campaign Schedule Timeline (IST)</h3>
          </div>
          {offers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No scheduled campaigns yet.</p>
          ) : (
            <div className="space-y-2">
              {offers.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-slate-100">{o.campaignName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {o.schedule?.startAt?.slice(0, 10)} → {o.schedule?.endAt?.slice(0, 10)} •{' '}
                      <span className="capitalize">{o.audience.replace('_', ' ')}</span>
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                      STATUS_BADGES[o.status]
                    }`}
                  >
                    {o.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ANALYTICS VIEW */}
      {subTab === 'analytics' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Impressions</span>
              <p className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {totalAnalytics.impressions.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Clicks</span>
              <p className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {totalAnalytics.clicks.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">CTR</span>
              <p className="mt-1 text-xl font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                {totalAnalytics.ctr}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Redemptions</span>
              <p className="mt-1 text-xl font-extrabold text-[#10B981] tabular-nums">
                {totalAnalytics.redemptions.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Campaign Performance</h3>
            </div>
            <div className="space-y-2">
              {offers.map((o) => {
                const st = statsByOffer[o.id] || { impressions: 0, clicks: 0, redemptions: 0 };
                const ctr =
                  st.impressions > 0 ? ((st.clicks / st.impressions) * 100).toFixed(1) : '0.0';
                return (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-bold text-slate-800 dark:text-slate-200">{o.campaignName}</span>
                    <span className="shrink-0 font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                      {st.impressions} imp • {st.clicks} clk • {ctr}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* AUDIT LOG VIEW */}
      {subTab === 'audit' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Immutable Audit Log</h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No audit events recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {auditLogs.slice(0, 50).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="rounded-full bg-blue-50 dark:bg-blue-950/45 px-2 py-0.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
                      {ADMIN_ROLE_LABELS[log.actorRole] || log.actorRole}
                    </span>
                    <span className="text-xs text-slate-400">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-slate-800 dark:text-slate-200">
                    {log.actorEmail} —{' '}
                    <span className="capitalize text-[#1E3A8A] dark:text-blue-300">
                      {log.action.replace(/_/g, ' ')}
                    </span>{' '}
                    &ldquo;{log.campaignName}&rdquo;
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sticky Bulk Action Bar for Selected Offers */}
      {perms.canPauseOrResume && (
        <StickyBulkActionBar
          selectedCount={selectedIds.length}
          itemLabel="offers selected"
          aboveDock
          onClear={() => setSelectedIds([])}
        >
          <StickyButton
            variant="accent"
            onClick={() => void handleBulkAction('pause')}
            className="min-h-9 px-3 py-1.5 text-xs"
          >
            Pause Selected
          </StickyButton>
          <StickyButton
            variant="success"
            onClick={() => void handleBulkAction('resume')}
            className="min-h-9 px-3 py-1.5 text-xs"
          >
            Resume Selected
          </StickyButton>
          {perms.canArchive && (
            <StickyButton
              variant="danger"
              onClick={() => void handleBulkAction('archive')}
              className="min-h-9 px-3 py-1.5 text-xs"
            >
              Archive Selected
            </StickyButton>
          )}
        </StickyBulkActionBar>
      )}

      {/* Live Offer Card Preview Modal with Sticky Device Switcher & Actions */}
      {previewOffer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Live Offer Card Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-5"
          onClick={() => setPreviewOffer(null)}
        >
          <div
            className="flex max-h-[90svh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Modal Top Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  Offer Card Live Preview · {previewOffer.campaignName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Status: <strong className="capitalize">{previewOffer.status.replace('_', ' ')}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    aria-label="Mobile view"
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      previewDevice === 'mobile' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-2xs' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Smartphone className="inline h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('tablet')}
                    aria-label="Tablet view"
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      previewDevice === 'tablet' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-2xs' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Tablet className="inline h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    aria-label="Desktop view"
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      previewDevice === 'desktop' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-2xs' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Monitor className="inline h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOffer(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Preview Viewport */}
            <div className="flex-1 overflow-y-auto p-6">
              <div
                className={`mx-auto rounded-2xl p-6 text-white shadow-lg transition-transform ${
                  previewDevice === 'mobile'
                    ? 'max-w-sm'
                    : previewDevice === 'tablet'
                      ? 'max-w-lg'
                      : 'max-w-2xl'
                }`}
                style={{
                  background: `linear-gradient(135deg, ${previewOffer.themeColor || '#1E3A8A'} 0%, #0F172A 100%)`,
                }}
              >
                {previewOffer.copy?.badge?.en && (
                  <span className="inline-block rounded-full bg-[#F59E0B] px-3 py-0.5 text-xs font-extrabold text-[#172033]">
                    {previewOffer.copy.badge.en}
                  </span>
                )}
                <h4 className="mt-3 text-xl font-extrabold">
                  {previewOffer.copy?.title?.en || previewOffer.campaignName}
                </h4>
                <p className="mt-1 text-xs text-white/85">
                  {previewOffer.copy?.subtitle?.en || ''}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <span className="inline-flex rounded-xl bg-white dark:bg-slate-900 px-4 py-2 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                    {previewOffer.copy?.ctaLabel?.en || 'Explore Offer'}
                  </span>
                  {previewOffer.coupon?.code && (
                    <span className="rounded-xl border border-dashed border-white/50 px-3 py-1.5 font-mono text-xs font-bold">
                      Code: <span className="font-code-id">{previewOffer.coupon.code}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Modal Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <StickyButton
                variant="secondary"
                success={previewLinkCopied}
                successLabel="Link Copied"
                onClick={() => {
                  const link = `${window.location.origin}/en?offer=${encodeURIComponent(previewOffer.id)}`;
                  void navigator.clipboard?.writeText(link).catch(() => {});
                  setPreviewLinkCopied(true);
                  window.setTimeout(() => setPreviewLinkCopied(false), 1800);
                }}
                className="min-h-10 px-3 py-1.5 text-xs"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share Preview Link</span>
              </StickyButton>

              <div className="flex flex-wrap items-center gap-2">
                {previewOffer.status !== 'archived' && canEditAudience(subRole, previewOffer.audience) && (
                  <StickyButton
                    variant="secondary"
                    onClick={() => {
                      setEditingOffer(previewOffer);
                      setPreviewOffer(null);
                      setWizardOpen(true);
                    }}
                    className="min-h-10 px-3 py-1.5 text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Offer</span>
                  </StickyButton>
                )}
                {perms.canPauseOrResume && previewOffer.status === 'live' && (
                  <StickyButton
                    variant="accent"
                    onClick={() => {
                      void handleStatusChange(previewOffer, 'paused', 'pause');
                      setPreviewOffer(null);
                    }}
                    className="min-h-10 px-3.5 py-1.5 text-xs"
                  >
                    Pause Offer
                  </StickyButton>
                )}
                {perms.canApproveAndPublish && previewOffer.status !== 'live' && previewOffer.status !== 'archived' && (
                  <StickyButton
                    variant="success"
                    onClick={() => {
                      void handleStatusChange(previewOffer, 'live', 'approve_and_publish');
                      setPreviewOffer(null);
                    }}
                    className="min-h-10 px-3.5 py-1.5 text-xs"
                  >
                    Publish Live
                  </StickyButton>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Wizard Modal */}
      {wizardOpen && (
        <OfferWizardModal
          subRole={subRole}
          existingOffer={editingOffer}
          allOffers={offers}
          onClose={() => {
            setWizardOpen(false);
            setEditingOffer(null);
          }}
          onSave={handleSaveWizard}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteOfferTarget)}
        onClose={() => setDeleteOfferTarget(null)}
        onConfirm={confirmDeleteOffer}
        busy={deletingOffer}
        severity="danger"
        title={`Move offer "${deleteOfferTarget?.campaignName || ''}" to Trash?`}
        entityName={
          deleteOfferTarget?.coupon?.code
            ? `Coupon: ${deleteOfferTarget.coupon.code}`
            : deleteOfferTarget?.audience
        }
        description="Soft-deleting removes this promotional campaign and any linked coupon from live customer & seller surfaces."
        recoveryHint="Recoverable from Admin Trash within your retention window."
        showReasonInput
        confirmLabel="Move to Trash"
      />
    </div>
  );
}
