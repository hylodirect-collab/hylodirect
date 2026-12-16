'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
} from 'firebase/firestore';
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
  Tag,
} from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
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
  resolveAdminSubRole,
} from '@/lib/auth/promo-rbac';
import { recordOfferAudit } from '@/lib/offers/audit';
import { syncPublicOfferProjection } from '@/lib/offers/public-sync';
import { stripUndefined } from '@/lib/offers/clean-firestore';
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

  const perms = useMemo(() => getPromoPermissions(subRole), [subRole]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const uid = clientAuth.currentUser?.uid;
      if (uid) {
        const userSnap = await getDoc(doc(clientDb, 'users', uid)).catch(() => null);
        if (userSnap?.exists()) {
          const data = userSnap.data();
          setSubRole(resolveAdminSubRole(data.role || 'admin', data.adminRole));
        }
      }

      const [offersRes, statsRes, logsRes] = await Promise.allSettled([
        getDocs(collection(clientDb, 'promotional_offers')),
        getDocs(collection(clientDb, 'promotional_offer_stats')),
        getDocs(collection(clientDb, 'promotional_offer_audit_logs')),
      ]);

      if (offersRes.status === 'fulfilled') {
        const nowMs = Date.now();
        const list = offersRes.value.docs
          .map((d) => {
            const raw = d.data() as Omit<PromotionalOffer, 'id'>;
            let computedStatus = raw.status;
            if (
              (computedStatus === 'live' || computedStatus === 'scheduled') &&
              raw.schedule?.endAt &&
              Date.parse(raw.schedule.endAt) < nowMs
            ) {
              computedStatus = 'expired';
            }
            return { ...raw, id: d.id, status: computedStatus };
          })
          .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
        setOffers(list);
      }

      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value.docs.map((d) => d.data() as OfferDailyStats));
      }

      if (logsRes.status === 'fulfilled') {
        const logs = logsRes.value.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OfferAuditLog, 'id'>) }))
          .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
        setAuditLogs(logs);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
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

  const actorInfo = () => ({
    actorUid: clientAuth.currentUser?.uid || 'admin',
    actorEmail: clientAuth.currentUser?.email || 'admin@hylodirect.in',
    actorRole: subRole,
  });

  const handleSaveWizard = async (
    payload: Omit<PromotionalOffer, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
    targetStatus: OfferStatus
  ) => {
    setErrorMsg(null);
    const now = new Date().toISOString();
    const actor = actorInfo();

    if (editingOffer) {
      const updated: PromotionalOffer = stripUndefined({
        ...payload,
        id: editingOffer.id,
        status: targetStatus,
        createdBy: editingOffer.createdBy,
        createdAt: editingOffer.createdAt,
        updatedBy: actor.actorEmail,
        updatedAt: now,
        ...(targetStatus === 'live' || targetStatus === 'scheduled'
          ? { approvedBy: actor.actorEmail }
          : editingOffer.approvedBy
          ? { approvedBy: editingOffer.approvedBy }
          : {}),
      });
      const { id: _omit, ...docBody } = updated;
      await updateDoc(doc(clientDb, 'promotional_offers', editingOffer.id), stripUndefined(docBody));
      await syncPublicOfferProjection(updated).catch((e) =>
        console.warn('[public-sync] warning:', e)
      );
      await recordOfferAudit({
        offerId: editingOffer.id,
        campaignName: updated.campaignName,
        action:
          targetStatus === 'live' || targetStatus === 'scheduled'
            ? 'approve_and_publish'
            : targetStatus === 'pending_approval'
            ? 'submit_for_approval'
            : 'update',
        ...actor,
        before: { status: editingOffer.status, title: editingOffer.copy?.title?.en },
        after: { status: updated.status, title: updated.copy?.title?.en },
      }).catch((e) => console.warn('[audit] warning:', e));
      setToast(`Updated "${updated.campaignName}" (${updated.status}).`);
    } else {
      const newDocBody = stripUndefined({
        ...payload,
        status: targetStatus,
        createdBy: actor.actorEmail,
        updatedBy: actor.actorEmail,
        ...(targetStatus === 'live' || targetStatus === 'scheduled'
          ? { approvedBy: actor.actorEmail }
          : {}),
        createdAt: now,
        updatedAt: now,
      });
      const createdRef = await addDoc(collection(clientDb, 'promotional_offers'), newDocBody);
      const createdOffer: PromotionalOffer = { ...newDocBody, id: createdRef.id };
      await syncPublicOfferProjection(createdOffer).catch((e) =>
        console.warn('[public-sync] warning:', e)
      );
      await recordOfferAudit({
        offerId: createdRef.id,
        campaignName: createdOffer.campaignName,
        action:
          targetStatus === 'live' || targetStatus === 'scheduled'
            ? 'approve_and_publish'
            : 'create',
        ...actor,
        before: null,
        after: { status: createdOffer.status, title: createdOffer.copy?.title?.en },
      }).catch((e) => console.warn('[audit] warning:', e));
      setToast(`Created "${createdOffer.campaignName}" (${createdOffer.status}).`);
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
      const now = new Date().toISOString();
      const actor = actorInfo();
      const updated: PromotionalOffer = stripUndefined({
        ...offer,
        status: nextStatus,
        updatedBy: actor.actorEmail,
        updatedAt: now,
        ...(auditAction === 'approve_and_publish' ? { approvedBy: actor.actorEmail } : {}),
      });
      await updateDoc(
        doc(clientDb, 'promotional_offers', offer.id),
        stripUndefined({
          status: nextStatus,
          updatedBy: actor.actorEmail,
          updatedAt: now,
          ...(auditAction === 'approve_and_publish' ? { approvedBy: actor.actorEmail } : {}),
        })
      );
      await syncPublicOfferProjection(updated).catch((e) =>
        console.warn('[public-sync] warning:', e)
      );
      await recordOfferAudit({
        offerId: offer.id,
        campaignName: offer.campaignName,
        action: auditAction,
        ...actor,
        before: { status: offer.status },
        after: { status: nextStatus },
      }).catch((e) => console.warn('[audit] warning:', e));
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
      const now = new Date().toISOString();
      const actor = actorInfo();
      const { id: _id, approvedBy: _app, ...rest } = offer;
      const copyBody = stripUndefined({
        ...rest,
        campaignName: `${offer.campaignName} (Copy)`,
        status: 'draft' as OfferStatus,
        coupon: { ...offer.coupon, redemptionCount: 0 },
        createdBy: actor.actorEmail,
        updatedBy: actor.actorEmail,
        createdAt: now,
        updatedAt: now,
      });
      const ref = await addDoc(collection(clientDb, 'promotional_offers'), copyBody);
      await recordOfferAudit({
        offerId: ref.id,
        campaignName: copyBody.campaignName,
        action: 'duplicate',
        ...actor,
        before: { sourceOfferId: offer.id },
        after: { status: 'draft' },
      }).catch(() => undefined);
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
        <>
          <div className="space-y-2">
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
            </div>

            {selectedIds.length > 0 && perms.canPauseOrResume && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
                <span className="font-bold text-[#1E3A8A]">{selectedIds.length} selected</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleBulkAction('pause')}
                    className="rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-white"
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAction('resume')}
                    className="rounded-lg bg-[#10B981] px-2.5 py-1 font-bold text-white"
                  >
                    Resume
                  </button>
                  {perms.canArchive && (
                    <button
                      type="button"
                      onClick={() => handleBulkAction('archive')}
                      className="rounded-lg bg-slate-700 px-2.5 py-1 font-bold text-white"
                    >
                      Archive
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Loading promotional offers...
            </div>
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
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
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
    </div>
  );
}
