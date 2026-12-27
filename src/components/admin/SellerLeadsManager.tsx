'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  MessageCircle,
  MoreVertical,
  Phone,
  PlusCircle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  Store,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField, BrandedSelectionSheet } from '@/components/common/BrandedSelectionSheet';
import { AdminListPaginator, type AdminPageSize } from '@/components/admin/AdminListPaginator';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
import { STORE_VERTICALS } from '@/lib/store/verticals';
import type { CityConfig } from '@/types/admin';
import type { SellerLead, SellerLeadStatus } from '@/types/seller-lead';

interface LeadKpis {
  newCount: number;
  contactedCount: number;
  onboardingStartedCount: number;
  convertedThisMonthCount: number;
}

const LEAD_STATUS_BADGE: Record<SellerLeadStatus, { label: string; cls: string }> = {
  new: { label: 'New', cls: 'bg-blue-100 dark:bg-blue-900/50 text-[#1E3A8A] dark:text-blue-300' },
  contacted: { label: 'Contacted', cls: 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200' },
  interested: { label: 'Interested', cls: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200' },
  onboarding_started: { label: 'Onboarding Started', cls: 'bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200' },
  converted: { label: 'Converted', cls: 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300' },
  rejected: { label: 'Opted-Out / Rejected', cls: 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300' },
};

export function SellerLeadsManager({
  cities,
  onDataChanged,
}: {
  cities?: CityConfig[];
  onDataChanged?: () => void;
}) {
  const { config: publicConfig } = usePublicConfig();
  const [leads, setLeads] = useState<SellerLead[]>([]);
  const [kpis, setKpis] = useState<LeadKpis>({
    newCount: 0,
    contactedCount: 0,
    onboardingStartedCount: 0,
    convertedThisMonthCount: 0,
  });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [cityFilter, setCityFilter] = useState('all');
  const [verticalFilter, setVerticalFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [noWebsiteOnly, setNoWebsiteOnly] = useState(false);
  const [highRatingOnly, setHighRatingOnly] = useState(false);
  const [hasPhoneOnly, setHasPhoneOnly] = useState(false);
  const [pincodeFilter, setPincodeFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [pageSize, setPageSize] = useState<AdminPageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [overflowLead, setOverflowLead] = useState<SellerLead | null>(null);
  const [expandedAddresses, setExpandedAddresses] = useState<Record<string, boolean>>({});
  const { maxHeightPx: filterSheetMaxHeight } = useVisualViewportHeight(filtersOpen, 16);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [assignEmail, setAssignEmail] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<SellerLead | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setCurrentPage(1);
      setDebouncedQ(searchQuery.trim());
    }, 260);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    queueMicrotask(() => {
      setCurrentPage(1);
    });
  }, [cityFilter, verticalFilter, statusFilter, noWebsiteOnly, highRatingOnly, hasPhoneOnly, pincodeFilter]);

  const buildParams = useCallback(
    (cursor?: string | null) => {
      const sp = new URLSearchParams({ limit: '20' });
      if (cityFilter !== 'all') sp.set('city', cityFilter);
      if (verticalFilter !== 'all') sp.set('vertical', verticalFilter);
      if (statusFilter !== 'all') sp.set('leadStatus', statusFilter);
      if (noWebsiteOnly) sp.set('noWebsite', '1');
      if (highRatingOnly) sp.set('highRating', '1');
      if (pincodeFilter.trim()) sp.set('pincode', pincodeFilter.trim());
      if (debouncedQ) sp.set('q', debouncedQ);
      if (cursor) sp.set('cursor', cursor);
      return sp;
    },
    [cityFilter, verticalFilter, statusFilter, noWebsiteOnly, highRatingOnly, pincodeFilter, debouncedQ]
  );

  const loadLeads = useCallback(
    async (cursor: string | null = null, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch(`/api/v1/admin/leads?${buildParams(cursor).toString()}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as {
          leads?: SellerLead[];
          nextCursor?: string | null;
          hasMore?: boolean;
          kpis?: LeadKpis;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not load seller leads.');
        const rows = Array.isArray(data.leads) ? data.leads : [];
        setLeads((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...rows.filter((x) => !seen.has(x.id))];
        });
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
        if (data.kpis) setKpis(data.kpis);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load seller leads.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [buildParams]
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadLeads(null, false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadLeads]);

  const handleGenerateClaim = async (
    lead: SellerLead,
    channel: 'claim_link' | 'whatsapp',
    locale: 'en' | 'kn' = 'en'
  ) => {
    setBusyId(lead.id);
    setErrorMsg(null);
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/admin/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'GENERATE_CLAIM_LINK',
          leadId: lead.id,
          locale,
          channel,
        }),
      });
      const json = (await res.json()) as { claimUrl?: string; error?: string };
      if (!res.ok || !json.claimUrl) {
        throw new Error(json.error || 'Could not generate signed claim link.');
      }

      if (channel === 'whatsapp') {
        const digits = lead.phoneE164.replace(/\D/g, '');
        const waMsg =
          locale === 'kn'
            ? `ನಮಸ್ಕಾರ ${lead.name}!\nHyloDirect ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತನ್ನಿ — 0% ಕಮಿಷನ್ ಆರಂಭದೊಂದಿಗೆ ನೇರ UPI ಪಾವತಿ ಪಡೆಯಿರಿ.\nನಿಮ್ಮ ವಿವರಗಳನ್ನು ಇಲ್ಲಿ ದೃಢೀಕರಿಸಿ: ${json.claimUrl}`
            : `Hello ${lead.name}!\nBring your store online on HyloDirect with direct UPI payouts & local customer orders.\nClaim your prefilled store profile here: ${json.claimUrl}`;
        const waUrl = `https://wa.me/${digits}?text=${encodeURIComponent(waMsg)}`;
        window.open(waUrl, '_blank', 'noopener,noreferrer');
        setToast(`Opened WhatsApp invite (${locale.toUpperCase()}) for ${lead.name}.`);
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(json.claimUrl);
        setToast(`Copied signed claim link for ${lead.name}!`);
      }
      await loadLeads(null, false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Claim link action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleLeadMutation = async (
    lead: SellerLead,
    action: 'MARK_CONTACTED' | 'OPT_OUT_REJECT' | 'CREATE_STORE_DRAFT',
    note?: string
  ) => {
    setBusyId(lead.id);
    setErrorMsg(null);
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/admin/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          leadId: lead.id,
          channel: action === 'MARK_CONTACTED' ? 'call' : undefined,
          note,
        }),
      });
      const json = (await res.json()) as { storeId?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update lead.');

      if (action === 'CREATE_STORE_DRAFT') {
        setToast(`Created unclaimed store draft (${json.storeId}) for ${lead.name}.`);
        onDataChanged?.();
      } else if (action === 'OPT_OUT_REJECT') {
        setToast(`Marked ${lead.name} as opted-out / rejected.`);
      } else {
        setToast(`Marked ${lead.name} as contacted.`);
      }
      await loadLeads(null, false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkAssign = async () => {
    if (selectedIds.length === 0 || !assignEmail.trim()) return;
    setBulkBusy(true);
    setErrorMsg(null);
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/admin/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_ASSIGN',
          leadIds: selectedIds,
          assignedToEmail: assignEmail.trim(),
        }),
      });
      const json = (await res.json()) as { updatedCount?: number; error?: string };
      if (!res.ok) throw new Error(json.error || 'Bulk assign failed.');
      setToast(`Assigned ${json.updatedCount ?? selectedIds.length} lead(s) to ${assignEmail.trim()}.`);
      setSelectedIds([]);
      await loadLeads(null, false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk assign failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportCsv = () => {
    const sp = buildParams(null);
    sp.set('exportCsv', '1');
    window.open(`/api/v1/admin/leads?${sp.toString()}`, '_blank', 'noopener,noreferrer');
  };

  const activeCitiesList =
    cities && cities.length > 0
      ? cities
      : Object.values(publicConfig.cities || {}).filter((c) => c.isActive !== false);

  const cityOptions = [
    { value: 'all', label: 'All Cities' },
    ...(activeCitiesList.length > 0
      ? activeCitiesList.map((c) => ({ value: c.id, label: c.name?.en || c.id }))
      : [{ value: 'shiggaon', label: 'Shiggaon' }]),
  ];

  const verticalOptions = [
    { value: 'all', label: 'All Verticals' },
    ...STORE_VERTICALS.filter((v) => v.id !== 'all').map((v) => ({
      value: v.id,
      label: v.labelEn,
    })),
  ];

  const statusOptions = [
    { value: 'all', label: 'All Statuses' },
    { value: 'new', label: 'New' },
    { value: 'contacted', label: 'Contacted' },
    { value: 'interested', label: 'Interested' },
    { value: 'onboarding_started', label: 'Onboarding Started' },
    { value: 'converted', label: 'Converted' },
    { value: 'rejected', label: 'Opted-Out / Rejected' },
  ];

  const activeAdvancedFilterCount =
    (cityFilter !== 'all' ? 1 : 0) +
    (verticalFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (pincodeFilter.trim() ? 1 : 0);

  const visibleLeads = hasPhoneOnly
    ? leads.filter((l) => Boolean(l.phoneE164 && l.phoneE164.trim()))
    : leads;

  const toggleKpiStatus = (target: SellerLeadStatus) => {
    setStatusFilter((prev) => (prev === target ? 'all' : target));
  };

  const copyLeadText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setToast(`Copied ${label} to clipboard.`);
    } catch {
      setErrorMsg(`Could not copy ${label}.`);
    }
  };

  return (
    <div className="space-y-3">
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Slim Single-Row Horizontal KPI Strip */}
      <div
        role="group"
        aria-label="Seller leads pipeline summary"
        className="flex min-w-0 items-center gap-1 overflow-x-auto touch-pan-x rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shadow-2xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {(
          [
            { key: 'new', label: 'New', count: kpis.newCount, activeCls: 'bg-[#1E3A8A] text-white', idleCls: 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700' },
            { key: 'contacted', label: 'Contacted', count: kpis.contactedCount, activeCls: 'bg-amber-500 text-slate-950', idleCls: 'text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-900/35' },
            { key: 'onboarding_started', label: 'Onboard', count: kpis.onboardingStartedCount, activeCls: 'bg-[#1E3A8A] text-white', idleCls: 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700' },
            { key: 'converted', label: 'Converted', count: kpis.convertedThisMonthCount, activeCls: 'bg-[#10B981] text-white', idleCls: 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/35' },
          ] as const
        ).map((item, idx) => {
          const isActive = statusFilter === item.key;
          return (
            <div key={item.key} className="flex shrink-0 items-center gap-1">
              {idx > 0 && <span aria-hidden="true" className="text-slate-300">·</span>}
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => toggleKpiStatus(item.key)}
                className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-bold transition ${
                  isActive ? item.activeCls : item.idleCls
                }`}
              >
                <span>{item.label}</span>
                <span className="font-extrabold tabular-nums">{item.count}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Compact 2-Row Filter & Export Toolbar */}
      <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs">
        {/* Row 1: Search + Export CSV + Refresh */}
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shop, phone, area..."
              aria-label="Search seller leads"
              className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-800/90 pr-3 pl-9 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-[#1E3A8A]/60 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/10 sm:text-xs"
            />
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            aria-label="Export CSV"
            title="Export CSV"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 sm:w-auto sm:gap-1.5 sm:px-3"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="hidden text-xs font-extrabold sm:inline">CSV</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadLeads(null, false)}
            aria-label="Refresh leads"
            title="Refresh"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Row 2: Quick Chip Rail + Filters (N) Trigger */}
        <div className="flex min-w-0 items-center gap-2 overflow-hidden">
          <div className="relative min-w-0 flex-1 overflow-hidden">
            <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto touch-pan-x snap-x pr-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => {
                  setNoWebsiteOnly(false);
                  setHighRatingOnly(false);
                  setHasPhoneOnly(false);
                  setStatusFilter('all');
                }}
                className={`inline-flex min-h-[36px] shrink-0 snap-start items-center whitespace-nowrap rounded-xl border px-2.5 text-xs font-extrabold transition ${
                  !noWebsiteOnly && !highRatingOnly && !hasPhoneOnly && statusFilter === 'all'
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setNoWebsiteOnly((v) => !v)}
                className={`inline-flex min-h-[36px] shrink-0 snap-start items-center whitespace-nowrap rounded-xl border px-2.5 text-xs font-bold transition ${
                  noWebsiteOnly
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                No Website
              </button>
              <button
                type="button"
                onClick={() => setHighRatingOnly((v) => !v)}
                className={`inline-flex min-h-[36px] shrink-0 snap-start items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-xs font-bold transition ${
                  highRatingOnly
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Star className="h-3 w-3 shrink-0" />
                <span>4.0+</span>
              </button>
              <button
                type="button"
                onClick={() => setHasPhoneOnly((v) => !v)}
                className={`inline-flex min-h-[36px] shrink-0 snap-start items-center whitespace-nowrap rounded-xl border px-2.5 text-xs font-bold transition ${
                  hasPhoneOnly
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                Has Phone
              </button>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 h-full w-6 bg-gradient-to-l from-white dark:from-slate-900 to-transparent"
            />
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-xs font-extrabold transition ${
              activeAdvancedFilterCount > 0
                ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>Filters{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}</span>
          </button>
        </div>

        {/* Bulk Assign Bar */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 p-2.5 text-xs">
            <span className="font-extrabold text-[#1E3A8A] dark:text-blue-300">
              {selectedIds.length} selected
            </span>
            <input
              type="email"
              value={assignEmail}
              onChange={(e) => setAssignEmail(e.target.value)}
              placeholder="Assignee email..."
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-base sm:text-xs"
            />
            <button
              type="button"
              disabled={bulkBusy || !assignEmail.trim()}
              onClick={() => void handleBulkAssign()}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg bg-[#1E3A8A] px-3 font-extrabold text-[#F59E0B] disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{bulkBusy ? 'Assigning...' : 'Assign'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Leads List */}
      {loading ? (
        <div className="space-y-2.5">
          <div className="h-32 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
          <div className="h-32 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
        </div>
      ) : visibleLeads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <Store className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-extrabold text-slate-900 dark:text-slate-100">No seller leads found</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adjust active filters or import new leads with <code>tools/lead-scraper</code>.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="min-h-[220px] max-h-[calc(100dvh-20rem)] flex-1 space-y-2.5 overflow-y-auto touch-pan-y pr-0.5">
            {(() => {
              const totalPages = Math.max(1, Math.ceil(visibleLeads.length / pageSize));
              const safePage = Math.min(currentPage, totalPages);
              const startIdx = (safePage - 1) * pageSize;
              return visibleLeads.slice(startIdx, startIdx + pageSize);
            })().map((lead) => {
            const st = LEAD_STATUS_BADGE[lead.leadStatus] || LEAD_STATUS_BADGE.new;
            const disabledOutreach = lead.optedOut || lead.leadStatus === 'rejected';
            const verticalMeta = STORE_VERTICALS.find((v) => v.id === lead.vertical);
            const checked = selectedIds.includes(lead.id);
            const addressExpanded = Boolean(expandedAddresses[lead.id]);
            const canCreateDraft = !lead.convertedStoreId;

            return (
              <div
                key={lead.id}
                className={`space-y-2.5 rounded-2xl border bg-white dark:bg-slate-900 p-3.5 shadow-2xs ${
                  disabledOutreach ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50/20 dark:bg-rose-950/35 opacity-85' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <label className="flex h-11 w-7 shrink-0 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        disabled={disabledOutreach}
                        checked={checked}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, lead.id]
                              : prev.filter((id) => id !== lead.id)
                          )
                        }
                        aria-label={`Select ${lead.name}`}
                        className="h-4 w-4 accent-[#1E3A8A]"
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="line-clamp-2 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                          {lead.name}
                        </h3>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${st.cls}`}>
                          {st.label}
                        </span>
                        {lead.isPriorityLead && (
                          <span className="rounded-full bg-amber-100 dark:bg-amber-900/45 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                            Priority {lead.leadPriorityScore}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {verticalMeta?.labelEn || lead.vertical} · {lead.city} ({lead.pincode || '—'})
                        {lead.rating > 0 ? ` · ★ ${lead.rating.toFixed(1)} (${lead.reviewCount})` : ''}
                      </p>

                      {lead.address && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAddresses((prev) => ({
                              ...prev,
                              [lead.id]: !prev[lead.id],
                            }))
                          }
                          className="mt-0.5 block w-full text-left text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <span className={addressExpanded ? '' : 'line-clamp-2'}>
                            {lead.address}
                          </span>
                        </button>
                      )}

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        {disabledOutreach ? (
                          <span className="inline-flex items-center gap-1 font-mono text-slate-400 line-through">
                            <Phone className="h-3 w-3 shrink-0" />
                            {lead.phoneE164}
                          </span>
                        ) : (
                          <a
                            href={`tel:${lead.phoneE164}`}
                            className="inline-flex min-h-[28px] items-center gap-1 font-mono font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
                          >
                            <Phone className="h-3 w-3 shrink-0" />
                            {lead.phoneE164}
                          </a>
                        )}
                        {lead.assignedToEmail && (
                          <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            · Assigned: {lead.assignedToEmail}
                          </span>
                        )}
                        {lead.convertedStoreId && (
                          <button
                            type="button"
                            onClick={() => void copyLeadText(lead.convertedStoreId || '', 'Draft ID')}
                            title={`Copy draft ID: ${lead.convertedStoreId}`}
                            aria-label="Copy draft ID"
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100"
                          >
                            <span>Draft created</span>
                            <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {lead.googleMapsUrl && (
                    <a
                      href={lead.googleMapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${lead.name} on Google Maps`}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>

                {/* Clean 1-Row Action Bar (1 Primary + Compact Icons + Overflow) */}
                <div className="flex min-w-0 items-center gap-1.5 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
                  {canCreateDraft ? (
                    <button
                      type="button"
                      disabled={disabledOutreach || busyId === lead.id}
                      onClick={() => void handleLeadMutation(lead, 'CREATE_STORE_DRAFT')}
                      className="inline-flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-2.5 font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-45"
                    >
                      <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Create Draft</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={disabledOutreach || busyId === lead.id}
                      onClick={() => void handleGenerateClaim(lead, 'whatsapp', 'en')}
                      className="inline-flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#10B981] px-2.5 font-extrabold text-white hover:bg-emerald-600 disabled:opacity-45"
                    >
                      <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>WhatsApp</span>
                    </button>
                  )}

                  <a
                    href={disabledOutreach ? undefined : `tel:${lead.phoneE164}`}
                    aria-disabled={disabledOutreach}
                    aria-label={`Call ${lead.name}`}
                    title="Call"
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      disabledOutreach
                        ? 'pointer-events-none border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 text-slate-400'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Phone className="h-4 w-4" />
                  </a>

                  <button
                    type="button"
                    disabled={disabledOutreach || lead.leadStatus !== 'new' || busyId === lead.id}
                    onClick={() => void handleLeadMutation(lead, 'MARK_CONTACTED')}
                    aria-label={`Mark ${lead.name} contacted`}
                    title={lead.leadStatus === 'new' ? 'Mark Contacted' : 'Already Contacted'}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    disabled={disabledOutreach || busyId === lead.id}
                    onClick={() => void handleGenerateClaim(lead, 'claim_link', 'en')}
                    aria-label={`Copy claim link for ${lead.name}`}
                    title="Copy Claim Link"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-blue-50/70 dark:bg-blue-950/40 text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-100 disabled:opacity-40"
                  >
                    <Link2 className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    disabled={busyId === lead.id}
                    onClick={() => setOverflowLead(lead)}
                    aria-label={`More actions for ${lead.name}`}
                    title="More actions"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}

          </div>

          <AdminListPaginator
            totalFiltered={visibleLeads.length}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setCurrentPage(1);
              setPageSize(size);
            }}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            itemLabel="leads"
            hasMoreServer={hasMore && Boolean(nextCursor)}
            loadingMore={loadingMore}
            onLoadMoreServer={() => {
              if (nextCursor) void loadLeads(nextCursor, true);
            }}
          />
        </div>
      )}

      {/* Advanced Filters Sheet (City, Vertical, Status, Pincode) */}
      {filtersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leads-filters-title"
          className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
        >
          <div
            style={filterSheetMaxHeight ? { maxHeight: `${filterSheetMaxHeight}px` } : undefined}
            className="flex max-h-[85svh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl sm:max-w-md sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3">
              <h3 id="leads-filters-title" className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                Filter Seller Leads
              </h3>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="Close lead filters"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">City</label>
                <BrandedSelectField
                  title="Filter by city"
                  value={cityFilter}
                  onChange={setCityFilter}
                  options={cityOptions}
                  searchable={cityOptions.length > 8}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Vertical</label>
                <BrandedSelectField
                  title="Filter by vertical"
                  value={verticalFilter}
                  onChange={setVerticalFilter}
                  options={verticalOptions}
                  searchable
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Lead Status</label>
                <BrandedSelectField
                  title="Filter by lead status"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={statusOptions}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Pincode</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincodeFilter}
                  onChange={(e) => setPincodeFilter(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Pincode"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 text-base sm:text-xs"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  setCityFilter('all');
                  setVerticalFilter('all');
                  setStatusFilter('all');
                  setPincodeFilter('');
                }}
                className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-white hover:bg-[#14295F]"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lead Overflow Actions Sheet */}
      <BrandedSelectionSheet
        open={Boolean(overflowLead)}
        onClose={() => setOverflowLead(null)}
        title={overflowLead?.name || 'Lead Actions'}
        subtitle={overflowLead ? `${overflowLead.city} · ${overflowLead.phoneE164}` : undefined}
        options={
          overflowLead
            ? (() => {
                const disabledOutreach =
                  overflowLead.optedOut || overflowLead.leadStatus === 'rejected';
                return [
                  ...(!overflowLead.convertedStoreId
                    ? [
                        {
                          value: 'WA_EN',
                          label: 'WhatsApp (EN)',
                          metadata: disabledOutreach
                            ? 'Disabled (opted out)'
                            : 'Send English onboarding claim link',
                          disabled: disabledOutreach,
                          badgeTone: 'emerald' as const,
                        },
                      ]
                    : []),
                  {
                    value: 'WA_KN',
                    label: 'WhatsApp (KN)',
                    metadata: disabledOutreach
                      ? 'Disabled (opted out)'
                      : 'Send Kannada onboarding claim link',
                    disabled: disabledOutreach,
                    badgeTone: 'emerald' as const,
                  },
                  {
                    value: 'COPY_LINK',
                    label: 'Copy Claim Link',
                    metadata: disabledOutreach ? 'Disabled (opted out)' : 'Signed /partner link',
                    disabled: disabledOutreach,
                  },
                  {
                    value: 'CALL',
                    label: 'Call Merchant',
                    metadata: overflowLead.phoneE164,
                    disabled: disabledOutreach,
                  },
                  {
                    value: 'COPY_PHONE',
                    label: 'Copy Phone Number',
                    metadata: overflowLead.phoneE164,
                  },
                  {
                    value: 'COPY_ID',
                    label: 'Copy Lead ID',
                    metadata: overflowLead.id,
                  },
                  ...(overflowLead.googleMapsUrl
                    ? [{ value: 'OPEN_MAPS', label: 'Open in Google Maps' }]
                    : []),
                  {
                    value: 'OPT_OUT',
                    label: 'Opt-Out / Reject Lead',
                    metadata: disabledOutreach
                      ? 'Already opted out / rejected'
                      : 'Stop all outreach permanently',
                    icon: <Ban className="h-4 w-4 shrink-0 text-rose-600" />,
                    disabled: disabledOutreach,
                    badge: disabledOutreach ? 'Opted Out' : undefined,
                    badgeTone: 'rose' as const,
                  },
                ];
              })()
            : []
        }
        onChange={(actionKey) => {
          const target = overflowLead;
          setOverflowLead(null);
          if (!target) return;
          const disabledOutreach = target.optedOut || target.leadStatus === 'rejected';
          if (actionKey === 'WA_EN' && !disabledOutreach) {
            void handleGenerateClaim(target, 'whatsapp', 'en');
          } else if (actionKey === 'WA_KN' && !disabledOutreach) {
            void handleGenerateClaim(target, 'whatsapp', 'kn');
          } else if (actionKey === 'COPY_LINK' && !disabledOutreach) {
            void handleGenerateClaim(target, 'claim_link', 'en');
          } else if (actionKey === 'CALL' && !disabledOutreach) {
            window.location.href = `tel:${target.phoneE164}`;
          } else if (actionKey === 'COPY_PHONE') {
            void copyLeadText(target.phoneE164, 'phone number');
          } else if (actionKey === 'COPY_ID') {
            void copyLeadText(target.id, 'Lead ID');
          } else if (actionKey === 'OPEN_MAPS' && target.googleMapsUrl) {
            window.open(target.googleMapsUrl, '_blank', 'noopener,noreferrer');
          } else if (actionKey === 'OPT_OUT' && !disabledOutreach) {
            setRejectTarget(target);
          }
        }}
      />

      <ConfirmModal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        busy={Boolean(rejectTarget && busyId === rejectTarget.id)}
        severity="danger"
        title={`Opt-Out / Reject "${rejectTarget?.name || ''}"?`}
        description="Outreach actions (Call, WhatsApp, Claim Link, Store Draft) will be permanently disabled for this merchant and future scraper imports will skip them."
        showReasonInput
        reasonPlaceholder="e.g. Merchant requested opt-out / Not interested"
        confirmLabel="Confirm Opt-Out"
        onConfirm={async (extra) => {
          if (!rejectTarget) return;
          const target = rejectTarget;
          setRejectTarget(null);
          await handleLeadMutation(target, 'OPT_OUT_REJECT', extra?.reason);
        }}
      />
    </div>
  );
}
