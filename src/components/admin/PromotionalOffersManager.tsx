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
  BarChart3,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  History,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Send,
  Share2,
  Smartphone,
  Tablet,
  Monitor,
  Eye,
  X,
  Tag,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { apiFetch } from '@/lib/api/client';
import type {
  AdminSubRole,
  OfferAuditLog,
  OfferDailyStats,
  OfferStatus,
  PromotionalOffer,
} from '@/types/promotional-offers';
import {
  ADMIN_ROLE_LABELS,
  canEditAudience,
  getPromoPermissions,
} from '@/lib/auth/promo-rbac';
import { OfferWizardModal } from './OfferWizardModal';

type PromoSubTab = 'customer' | 'store_owner' | 'shared' | 'calendar' | 'analytics' | 'audit';

interface Props {
  onDataChanged?: () => void;
}

const STATUS_BADGES: Record<OfferStatus, string> = {
  draft: 'bg-slate-100 text-slate-700',
  pending_approval: 'bg-amber-100 text-amber-900',
  scheduled: 'bg-indigo-100 text-indigo-800',
  live: 'bg-[#10B981] text-white',
  paused: 'bg-rose-100 text-rose-800',
  expired: 'bg-slate-200 text-slate-600',
  archived: 'bg-slate-200 text-slate-500',
};

export function PromotionalOffersManager({ onDataChanged }: Props) {
  const [subTab, setSubTab] = useState<PromoSubTab>('customer');
  const [subRole, setSubRole] = useState<AdminSubRole>('super_admin');
  const [offers, setOffers] = useState<PromotionalOffer[]>([]);
  const [stats, setStats] = useState<OfferDailyStats[]>([]);
  const [auditLogs, setAuditLogs] = useState<OfferAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<OfferStatus | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [wizardOpen, setWizardOpen] = useState(false);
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

  const filteredOffers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return offers.filter((o) => {
      if (subTab === 'customer' && o.audience !== 'customer') return false;
      if (subTab === 'store_owner' && o.audience !== 'store_owner') return false;
      if (subTab === 'shared' && o.audience !== 'both') return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.campaignName.toLowerCase().includes(q) ||
        (o.copy?.title?.en || '').toLowerCase().includes(q) ||
        (o.coupon?.code || '').toLowerCase().includes(q)
      );
    });
  }, [offers, subTab, statusFilter, searchQuery]);

  const handleSaveWizard = async (
    payload: Omit<PromotionalOffer, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
    targetStatus: OfferStatus
  ) => {
    setErrorMsg(null);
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
      setToast(
        `${editingOffer ? 'Updated' : 'Created'} "${result.offer.campaignName}" (${result.offer.status}).`
      );
    } catch (saveError) {
      setErrorMsg(saveError instanceof Error ? saveError.message : 'Could not save this offer.');
      throw saveError;
    }

    setWizardOpen(false);
    setEditingOffer(null);
    await loadAll();
    onDataChanged?.();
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

  const counts = {
    customer: offers.filter((o) => o.audience === 'customer').length,
    store_owner: offers.filter((o) => o.audience === 'store_owner').length,
    shared: offers.filter((o) => o.audience === 'both').length,
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Top Role Badge + Create Offer CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#1E3A8A]">
          Role: {ADMIN_ROLE_LABELS[subRole]}
        </span>

        <div className="flex items-center gap-2">
          {perms.canExportCsv && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          )}
          {(perms.canCreateCustomerOffer || perms.canCreateStoreOwnerOffer) && (
            <button
              type="button"
              onClick={() => {
                setEditingOffer(null);
                setWizardOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#1E3A8A]/95"
            >
              <Plus className="h-3.5 w-3.5 text-[#F59E0B]" />
              Create Offer
            </button>
          )}
        </div>
      </div>

      {/* Horizontally Scrollable Sub-Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {[
          { id: 'customer' as PromoSubTab, label: `Customer Offers (${counts.customer})` },
          { id: 'store_owner' as PromoSubTab, label: `Store Owner (${counts.store_owner})` },
          { id: 'shared' as PromoSubTab, label: `Shared (${counts.shared})` },
          { id: 'calendar' as PromoSubTab, label: 'Calendar' },
          { id: 'analytics' as PromoSubTab, label: 'Analytics' },
          { id: 'audit' as PromoSubTab, label: 'Audit Log' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              subTab === t.id
                ? 'bg-[#1E3A8A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OFFER LIST VIEWS */}
      {(subTab === 'customer' || subTab === 'store_owner' || subTab === 'shared') && (
        <StickyContainer hasBottomBar={selectedIds.length > 0}>
          <StickyBar position="inline-top" ariaLabel="Offer search and filters" className="mb-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search campaign, title, or coupon..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as OfferStatus | 'all')}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Statuses</option>
                <option value="live">Live</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft</option>
                <option value="paused">Paused</option>
                <option value="expired">Expired</option>
                <option value="archived">Archived</option>
              </select>

              {(perms.canCreateCustomerOffer || perms.canCreateStoreOwnerOffer) && (
                <StickyButton
                  variant="primary"
                  onClick={() => {
                    setEditingOffer(null);
                    setWizardOpen(true);
                  }}
                  className="min-h-9 px-3 py-1.5 text-[11px]"
                >
                  <Plus className="h-3.5 w-3.5 text-[#F59E0B]" />
                  <span>Create Offer</span>
                </StickyButton>
              )}
            </div>
          </StickyBar>

          {loading ? (
            <TableSkeleton rows={4} />
          ) : filteredOffers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              No offers found. Tap &ldquo;Create Offer&rdquo; to launch your first campaign.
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

                return (
                  <div
                    key={offer.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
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
                          <h3 className="text-sm font-bold text-slate-900">
                            {offer.copy?.title?.en || offer.campaignName}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {offer.copy?.subtitle?.en || offer.campaignName}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${
                          STATUS_BADGES[offer.status]
                        }`}
                      >
                        {offer.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      {offer.coupon?.code && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 font-extrabold text-[#1E3A8A]">
                          <Tag className="h-3 w-3" />
                          {offer.coupon.code}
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
                        <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                          <span>
                            {usedRed}/{maxRed} Redemptions
                          </span>
                          <span>{redPct}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-[#1E3A8A]"
                            style={{ width: `${redPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewOffer(offer);
                          setPreviewDevice('mobile');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#1E3A8A]/25 bg-[#1E3A8A]/5 px-2.5 py-1.5 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A]/10"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </button>
                      {offer.status === 'pending_approval' && perms.canApproveAndPublish && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusChange(offer, 'live', 'approve_and_publish')
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve &amp; Publish
                        </button>
                      )}

                      {offer.status === 'draft' && perms.canSubmitForApproval && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusChange(offer, 'pending_approval', 'submit_for_approval')
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900"
                        >
                          <Send className="h-3 w-3" />
                          Submit
                        </button>
                      )}

                      {canEditThis && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOffer(offer);
                            setWizardOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      )}

                      {perms.canPauseOrResume && offer.status === 'live' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(offer, 'paused', 'pause')}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          Pause
                        </button>
                      )}

                      {perms.canPauseOrResume && offer.status === 'paused' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(offer, 'live', 'resume')}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#10B981] px-2.5 py-1.5 text-xs font-bold text-white"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}

                      {canEditThis && (
                        <button
                          type="button"
                          onClick={() => handleDuplicate(offer)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <Copy className="h-3 w-3" />
                          Duplicate
                        </button>
                      )}

                      {perms.canArchive && offer.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(offer, 'archived', 'archive')}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Archive className="h-3 w-3" />
                          Archive
                        </button>
                      )}
                      {perms.canArchive && (
                        <button
                          type="button"
                          onClick={() => setDeleteOfferTarget(offer)}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Trash
                        </button>
                      )}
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
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#1E3A8A]" />
            <h3 className="text-sm font-bold text-slate-900">Campaign Schedule Timeline (IST)</h3>
          </div>
          {offers.length === 0 ? (
            <p className="text-xs text-slate-500">No scheduled campaigns yet.</p>
          ) : (
            <div className="space-y-2">
              {offers.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">{o.campaignName}</p>
                    <p className="text-[11px] text-slate-500">
                      {o.schedule?.startAt?.slice(0, 10)} → {o.schedule?.endAt?.slice(0, 10)} •{' '}
                      <span className="capitalize">{o.audience.replace('_', ' ')}</span>
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${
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
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <span className="text-[11px] font-medium text-slate-500">Impressions</span>
              <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {totalAnalytics.impressions.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <span className="text-[11px] font-medium text-slate-500">Clicks</span>
              <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {totalAnalytics.clicks.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <span className="text-[11px] font-medium text-slate-500">CTR</span>
              <p className="mt-1 text-xl font-extrabold text-[#1E3A8A] tabular-nums">
                {totalAnalytics.ctr}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <span className="text-[11px] font-medium text-slate-500">Redemptions</span>
              <p className="mt-1 text-xl font-extrabold text-[#10B981] tabular-nums">
                {totalAnalytics.redemptions.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#1E3A8A]" />
              <h3 className="text-sm font-bold text-slate-900">Campaign Performance</h3>
            </div>
            <div className="space-y-2">
              {offers.map((o) => {
                const st = statsByOffer[o.id] || { impressions: 0, clicks: 0, redemptions: 0 };
                const ctr =
                  st.impressions > 0 ? ((st.clicks / st.impressions) * 100).toFixed(1) : '0.0';
                return (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-bold text-slate-800">{o.campaignName}</span>
                    <span className="shrink-0 font-semibold text-slate-600 tabular-nums">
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
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-[#1E3A8A]" />
            <h3 className="text-sm font-bold text-slate-900">Immutable Audit Log</h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No audit events recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {auditLogs.slice(0, 50).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1E3A8A]">
                      {ADMIN_ROLE_LABELS[log.actorRole] || log.actorRole}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-slate-800">
                    {log.actorEmail} —{' '}
                    <span className="capitalize text-[#1E3A8A]">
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
            className="min-h-9 px-3 py-1.5 text-[11px]"
          >
            Pause Selected
          </StickyButton>
          <StickyButton
            variant="success"
            onClick={() => void handleBulkAction('resume')}
            className="min-h-9 px-3 py-1.5 text-[11px]"
          >
            Resume Selected
          </StickyButton>
          {perms.canArchive && (
            <StickyButton
              variant="danger"
              onClick={() => void handleBulkAction('archive')}
              className="min-h-9 px-3 py-1.5 text-[11px]"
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
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Modal Top Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#1E3A8A]">
                  Offer Card Live Preview · {previewOffer.campaignName}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Status: <strong className="capitalize">{previewOffer.status.replace('_', ' ')}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    aria-label="Mobile view"
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      previewDevice === 'mobile' ? 'bg-white text-[#1E3A8A] shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    <Smartphone className="inline h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('tablet')}
                    aria-label="Tablet view"
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      previewDevice === 'tablet' ? 'bg-white text-[#1E3A8A] shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    <Tablet className="inline h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    aria-label="Desktop view"
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      previewDevice === 'desktop' ? 'bg-white text-[#1E3A8A] shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    <Monitor className="inline h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOffer(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Preview Viewport */}
            <div className="flex-1 overflow-y-auto p-6">
              <div
                className={`mx-auto rounded-2xl p-6 text-white shadow-lg transition-all ${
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
                  <span className="inline-block rounded-full bg-[#F59E0B] px-3 py-0.5 text-[10px] font-extrabold text-[#172033]">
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
                  <span className="inline-flex rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#1E3A8A]">
                    {previewOffer.copy?.ctaLabel?.en || 'Explore Offer'}
                  </span>
                  {previewOffer.coupon?.code && (
                    <span className="rounded-xl border border-dashed border-white/50 px-3 py-1.5 font-mono text-xs font-bold">
                      Code: {previewOffer.coupon.code}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Modal Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3">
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

      {/* 6-Step Wizard Modal */}
      {wizardOpen && (
        <OfferWizardModal
          subRole={subRole}
          existingOffer={editingOffer}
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
