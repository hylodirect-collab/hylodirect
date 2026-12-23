'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  MessageCircle,
  Phone,
  PlusCircle,
  RefreshCw,
  Search,
  Star,
  Store,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { StatTile } from '@/components/common/BrandUI';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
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
  new: { label: 'New', cls: 'bg-blue-100 text-[#1E3A8A]' },
  contacted: { label: 'Contacted', cls: 'bg-amber-100 text-amber-900' },
  interested: { label: 'Interested', cls: 'bg-indigo-100 text-indigo-900' },
  onboarding_started: { label: 'Onboarding Started', cls: 'bg-purple-100 text-purple-900' },
  converted: { label: 'Converted', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Opted-Out / Rejected', cls: 'bg-rose-100 text-rose-800' },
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
  const [pincodeFilter, setPincodeFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [assignEmail, setAssignEmail] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<SellerLead | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(searchQuery.trim()), 260);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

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
    void loadLeads(null, false);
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

  return (
    <div className="space-y-4">
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {errorMsg}
        </p>
      )}
      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Pipeline KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="New Leads" value={kpis.newCount} onClick={() => setStatusFilter('new')} />
        <StatTile
          label="Contacted"
          value={kpis.contactedCount}
          tone="amber"
          onClick={() => setStatusFilter('contacted')}
        />
        <StatTile
          label="Onboarding"
          value={kpis.onboardingStartedCount}
          onClick={() => setStatusFilter('onboarding_started')}
        />
        <StatTile
          label="Converted (Mo)"
          value={kpis.convertedThisMonthCount}
          tone="emerald"
          onClick={() => setStatusFilter('converted')}
        />
      </div>

      {/* Filters & Export Toolbar */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shop name, phone, address..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-base sm:text-xs"
            />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-extrabold whitespace-nowrap text-[#1E3A8A] hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => void loadLeads(null, false)}
              aria-label="Refresh leads"
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <BrandedSelectField
            title="Filter by city"
            value={cityFilter}
            onChange={setCityFilter}
            options={cityOptions}
            searchable={cityOptions.length > 8}
          />
          <BrandedSelectField
            title="Filter by vertical"
            value={verticalFilter}
            onChange={setVerticalFilter}
            options={verticalOptions}
            searchable
          />
          <BrandedSelectField
            title="Filter by lead status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={statusOptions}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
          <button
            type="button"
            onClick={() => setNoWebsiteOnly((v) => !v)}
            className={`min-h-[40px] rounded-xl border px-3 font-bold transition ${
              noWebsiteOnly
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-[#F59E0B]'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            No Website
          </button>
          <button
            type="button"
            onClick={() => setHighRatingOnly((v) => !v)}
            className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-3 font-bold transition ${
              highRatingOnly
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-[#F59E0B]'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <Star className="h-3.5 w-3.5" />
            <span>4.0+ ★</span>
          </button>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pincodeFilter}
            onChange={(e) => setPincodeFilter(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Pincode (e.g. 581205)"
            className="min-h-[40px] w-40 rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-xs"
          />
        </div>

        {/* Bulk Assign Bar */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 text-xs">
            <span className="font-extrabold text-[#1E3A8A]">
              {selectedIds.length} selected
            </span>
            <input
              type="email"
              value={assignEmail}
              onChange={(e) => setAssignEmail(e.target.value)}
              placeholder="Assignee email (e.g. ops@hylodirect.in)"
              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:text-xs"
            />
            <button
              type="button"
              disabled={bulkBusy || !assignEmail.trim()}
              onClick={() => void handleBulkAssign()}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-[#1E3A8A] px-3 font-extrabold text-[#F59E0B] disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{bulkBusy ? 'Assigning...' : 'Bulk Assign'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Leads List */}
      {loading ? (
        <div className="space-y-2.5">
          <div className="h-32 animate-pulse rounded-2xl bg-white" />
          <div className="h-32 animate-pulse rounded-2xl bg-white" />
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center">
          <Store className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-extrabold text-slate-900">No seller leads found</p>
          <p className="mt-1 text-xs text-slate-500">
            Run <code>tools/lead-scraper/normalize-and-import.mjs --town=shiggaon</code> to import discovered merchants.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {leads.map((lead) => {
            const st = LEAD_STATUS_BADGE[lead.leadStatus] || LEAD_STATUS_BADGE.new;
            const disabledOutreach = lead.optedOut || lead.leadStatus === 'rejected';
            const verticalMeta = STORE_VERTICALS.find((v) => v.id === lead.vertical);
            const checked = selectedIds.includes(lead.id);

            return (
              <div
                key={lead.id}
                className={`space-y-2.5 rounded-2xl border bg-white p-3.5 shadow-2xs ${
                  disabledOutreach ? 'border-rose-200 bg-rose-50/20 opacity-80' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <label className="mt-0.5 flex h-8 w-6 shrink-0 cursor-pointer items-center justify-center">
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
                        <h3 className="text-sm font-extrabold text-slate-950">{lead.name}</h3>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${st.cls}`}>
                          {st.label}
                        </span>
                        {lead.isPriorityLead && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                            Priority ({lead.leadPriorityScore})
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-slate-700">
                        {verticalMeta?.labelEn || lead.vertical} · {lead.city} ({lead.pincode || '—'})
                        {lead.rating > 0 && ` · ★ ${lead.rating.toFixed(1)} (${lead.reviewCount})`}
                        {lead.noWebsite ? ' · No Website' : ''}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{lead.address}</p>
                      <p className="mt-0.5 font-mono text-xs text-slate-700">
                        {lead.phoneE164}
                        {lead.assignedToEmail ? ` · Assigned: ${lead.assignedToEmail}` : ''}
                        {lead.convertedStoreId ? ` · Store: ${lead.convertedStoreId}` : ''}
                      </p>
                    </div>
                  </div>
                  {lead.googleMapsUrl && (
                    <a
                      href={lead.googleMapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${lead.name} on Google Maps`}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>

                {/* Actions Row */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 text-xs">
                  <a
                    href={disabledOutreach ? undefined : `tel:${lead.phoneE164}`}
                    aria-disabled={disabledOutreach}
                    className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-3 font-bold ${
                      disabledOutreach
                        ? 'pointer-events-none border-slate-200 bg-slate-100 text-slate-400'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <Phone className="h-3.5 w-3.5" />
                    <span>Call</span>
                  </a>

                  <button
                    type="button"
                    disabled={disabledOutreach || busyId === lead.id}
                    onClick={() => void handleGenerateClaim(lead, 'whatsapp', 'en')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#10B981] px-3 font-extrabold text-white hover:bg-emerald-600 disabled:opacity-45"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WhatsApp (EN)</span>
                  </button>

                  <button
                    type="button"
                    disabled={disabledOutreach || busyId === lead.id}
                    onClick={() => void handleGenerateClaim(lead, 'whatsapp', 'kn')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 font-extrabold text-emerald-900 hover:bg-emerald-100 disabled:opacity-45"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WA (KN)</span>
                  </button>

                  <button
                    type="button"
                    disabled={disabledOutreach || busyId === lead.id}
                    onClick={() => void handleGenerateClaim(lead, 'claim_link', 'en')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#1E3A8A]/25 bg-blue-50/70 px-3 font-extrabold text-[#1E3A8A] hover:bg-blue-100 disabled:opacity-45"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Copy Claim Link</span>
                  </button>

                  {lead.leadStatus === 'new' && !disabledOutreach && (
                    <button
                      type="button"
                      disabled={busyId === lead.id}
                      onClick={() => void handleLeadMutation(lead, 'MARK_CONTACTED')}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-45"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Mark Contacted</span>
                    </button>
                  )}

                  {!lead.convertedStoreId && !disabledOutreach && (
                    <button
                      type="button"
                      disabled={busyId === lead.id}
                      onClick={() => void handleLeadMutation(lead, 'CREATE_STORE_DRAFT')}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#1E3A8A] px-3 font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-45"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      <span>Create Store Draft</span>
                    </button>
                  )}

                  {!disabledOutreach && (
                    <button
                      type="button"
                      disabled={busyId === lead.id}
                      onClick={() => setRejectTarget(lead)}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-45"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>Opt-Out / Reject</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {hasMore && nextCursor && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadLeads(nextCursor, true)}
              className="min-h-[44px] w-full rounded-xl border border-[#1E3A8A]/25 bg-white text-xs font-extrabold text-[#1E3A8A] hover:bg-blue-50 disabled:opacity-50"
            >
              {loadingMore ? 'Loading more leads...' : 'Load More Leads (20)'}
            </button>
          )}
        </div>
      )}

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
