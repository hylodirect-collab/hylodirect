'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  LifeBuoy,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { HyloActionLoader } from '@/components/common/HyloLoaders';
import type { SupportTicket, TicketStatus } from '@/types/ticket';

interface TicketsBoardProps {
  portal: 'customer' | 'seller' | 'admin';
  locale?: 'en' | 'kn';
  compact?: boolean;
}

const STATUS_BADGE: Record<TicketStatus, { label: string; cls: string }> = {
  OPEN: { label: 'Open', cls: 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200' },
  IN_PROGRESS: { label: 'In Progress', cls: 'bg-blue-100 dark:bg-blue-900/50 text-[#1E3A8A] dark:text-blue-300' },
  RESOLVED: { label: 'Resolved', cls: 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300' },
  CLOSED: { label: 'Closed', cls: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300' },
};

export function TicketsBoard({ portal, locale = 'en', compact = false }: TicketsBoardProps) {
  const isKn = locale === 'kn';
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | TicketStatus>('ALL');
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [pageSize, setPageSize] = useState<10 | 20 | 50>(10);
  const [pageIndex, setPageIndex] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ portal, limit: '50' });
      const res = await apiFetch(`/api/v1/tickets?${qs.toString()}`, { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        tickets?: SupportTicket[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load tickets.');
      setTickets(Array.isArray(data.tickets) ? data.tickets : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load tickets.');
    } finally {
      setLoading(false);
    }
  }, [portal]);

  useEffect(() => {
    const sync = () => {
      void loadTickets();
    };
    queueMicrotask(sync);
  }, [loadTickets]);

  const storeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tickets) {
      if (t.storeId && !map.has(t.storeId)) {
        map.set(t.storeId, t.storeName || t.storeId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ value: id, label: name }));
  }, [tickets]);

  const counts = useMemo(
    () => ({
      ALL: tickets.length,
      OPEN: tickets.filter((t) => t.status === 'OPEN').length,
      IN_PROGRESS: tickets.filter((t) => t.status === 'IN_PROGRESS').length,
      RESOLVED: tickets.filter((t) => t.status === 'RESOLVED').length,
      CLOSED: tickets.filter((t) => t.status === 'CLOSED').length,
    }),
    [tickets]
  );

  const filtered = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (portal === 'admin' && storeFilter !== 'ALL' && t.storeId !== storeFilter) return false;
      return true;
    });
  }, [tickets, statusFilter, storeFilter, portal]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(pageIndex, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const runTicketAction = async (
    ticketId: string,
    action: 'REPLY' | 'MARK_ADDRESSED' | 'RESOLVE' | 'CLOSE' | 'REOPEN' | 'ESCALATE'
  ) => {
    const text = (replyDrafts[ticketId] || '').trim();
    const resolutionNote = (resolutionDrafts[ticketId] || '').trim();
    if (action === 'REPLY' && !text) {
      setError(isKn ? 'ದಯವಿಟ್ಟು ಸಂದೇಶವನ್ನು ನಮೂದಿಸಿ.' : 'Please enter a reply message.');
      return;
    }

    setBusyTicketId(ticketId);
    setError(null);
    setToast(null);
    try {
      const res = await apiFetch(`/api/v1/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          ...(text ? { text } : {}),
          ...(resolutionNote ? { resolutionNote } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ticket?: SupportTicket;
        error?: string;
      };
      if (!res.ok || !data.ticket) throw new Error(data.error || 'Could not update ticket.');
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? data.ticket! : t)));
      if (text) setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      if (resolutionNote) setResolutionDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      setToast(
        action === 'REPLY'
          ? isKn ? 'ಪ್ರತ್ಯುತ್ತರ ಕಳುಹಿಸಲಾಗಿದೆ.' : 'Reply sent.'
          : `${data.ticket.ticketNo} updated (${data.ticket.status.replace('_', ' ')}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ticket update failed.');
    } finally {
      setBusyTicketId(null);
    }
  };

  const filterTabs: Array<{ id: 'ALL' | TicketStatus; label: string }> = [
    { id: 'ALL', label: isKn ? 'ಎಲ್ಲಾ' : 'All' },
    { id: 'OPEN', label: isKn ? 'ತೆರೆದ' : 'Open' },
    { id: 'IN_PROGRESS', label: isKn ? 'ಪ್ರಗತಿಯಲ್ಲಿದೆ' : 'In Progress' },
    { id: 'RESOLVED', label: isKn ? 'ಪರಿಹಾರ' : 'Resolved' },
    ...(portal === 'admin' ? [{ id: 'CLOSED' as const, label: 'Closed' }] : []),
  ];

  return (
    <div className="space-y-2.5">
      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-bold text-rose-800 dark:text-rose-300">
          {error}
        </div>
      )}

      <div
        className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs ${
          compact
            ? 'h-[calc(100dvh-16rem-env(safe-area-inset-bottom))] min-h-[340px]'
            : 'h-[calc(100dvh-14.5rem-env(safe-area-inset-bottom))] min-h-[360px]'
        }`}
      >
        {/* Filter Header */}
        <div className="shrink-0 space-y-2 border-b border-slate-100 dark:border-slate-800 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <LifeBuoy className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                {portal === 'customer'
                  ? isKn ? 'ನನ್ನ ದೂರುಗಳು & ಟಿಕೆಟ್‌ಗಳು' : 'My Support Tickets'
                  : portal === 'seller'
                    ? isKn ? 'ಗ್ರಾಹಕರ ಸಮಸ್ಯೆಗಳು' : 'Store Support Tickets'
                    : 'Support Tickets'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void loadTickets()}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isKn ? 'ರಿಫ್ರೆಶ್' : 'Refresh'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filterTabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setPageIndex(1);
                  }}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-xs font-extrabold transition ${
                    active
                      ? 'bg-[#1E3A8A] text-[#F59E0B]'
                      : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="opacity-80 tabular-nums">({counts[tab.id]})</span>
                </button>
              );
            })}
          </div>

          {portal === 'admin' && storeOptions.length > 0 && (
            <BrandedSelectField
              title="Filter tickets by store"
              ariaLabel="Filter tickets by store"
              value={storeFilter}
              onChange={(val) => {
                setStoreFilter(val);
                setPageIndex(1);
              }}
              options={[{ value: 'ALL', label: 'All Stores' }, ...storeOptions]}
              searchable
              className="min-h-9 w-full py-1 text-xs"
            />
          )}
        </div>

        {/* Scrollable Tickets List */}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
              ))}
            </div>
          ) : paginated.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-6 text-center">
              <LifeBuoy className="mx-auto h-7 w-7 text-slate-300" />
              <p className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">
                {isKn ? 'ಯಾವುದೇ ಟಿಕೆಟ್‌ಗಳಿಲ್ಲ' : 'No support tickets in this view'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {portal === 'customer'
                  ? isKn
                    ? 'ಆರ್ಡರ್ ಪುಟದಿಂದ "ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ" ಬಳಸಿ ಟಿಕೆಟ್ ತೆರೆಯಿರಿ.'
                    : 'Use "Raise Concern" on any order if you need help.'
                  : 'All customer concerns for this filter are clear.'}
              </p>
            </div>
          ) : (
            paginated.map((t) => {
              const badge = STATUS_BADGE[t.status] || STATUS_BADGE.OPEN;
              const isOpen = expandedId === t.id;
              const isClosed = t.status === 'CLOSED';
              return (
                <div
                  key={t.id}
                  className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedId(isOpen ? null : t.id)}
                    className="flex w-full items-start justify-between gap-2 text-left"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-[#EEF4FF] dark:bg-blue-950/45 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-[#1E3A8A] dark:text-blue-300">
                          {t.ticketNo}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          Order #{t.shortOrderNo}
                        </span>
                        {t.priority === 'HIGH' && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 dark:bg-rose-900/45 px-2 py-0.5 text-[10px] font-extrabold text-rose-800 dark:text-rose-300">
                            <AlertTriangle className="h-2.5 w-2.5" /> HIGH
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-extrabold text-slate-950 dark:text-slate-50">{t.category}</p>
                      <p className="line-clamp-1 text-[11px] text-slate-600 dark:text-slate-300">
                        <Store className="mr-1 inline h-3 w-3 text-slate-400" />
                        {t.storeName} · {t.customerName}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <MessageSquare className="h-3 w-3" />
                        <span>{t.messages?.length || 1}</span>
                        {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                      {t.photoUrl && (
                        <a
                          href={t.photoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={t.photoUrl} alt="Ticket attachment" className="max-h-40 w-full object-contain p-1" />
                        </a>
                      )}

                      {/* Conversation Thread */}
                      <div className="space-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 p-2.5">
                        {(t.messages || []).map((msg) => {
                          const roleCls =
                            msg.senderRole === 'admin'
                              ? 'bg-[#1E3A8A] text-[#F59E0B]'
                              : msg.senderRole === 'seller'
                                ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-900 dark:text-emerald-200'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200';
                          return (
                            <div key={msg.id} className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900 dark:text-slate-100">
                                  <span>{msg.senderName}</span>
                                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${roleCls}`}>
                                    {msg.senderRole}
                                  </span>
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {new Date(msg.createdAt).toLocaleString(isKn ? 'kn-IN' : 'en-IN', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })}
                                </span>
                              </div>
                              <p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-300">{msg.text}</p>
                            </div>
                          );
                        })}
                      </div>

                      {t.resolutionNote && (
                        <p className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          Resolution: {t.resolutionNote}
                        </p>
                      )}

                      {(!isClosed || portal === 'admin') && (
                        <div className="space-y-2">
                          <div className="flex gap-1.5">
                            <input
                              value={replyDrafts[t.id] || ''}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                              }
                              placeholder={isKn ? 'ಪ್ರತ್ಯುತ್ತರ ಬರೆಯಿರಿ...' : 'Write a reply...'}
                              className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busyTicketId === t.id}
                              onClick={() => void runTicketAction(t.id, 'REPLY')}
                              className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>{isKn ? 'ಕಳುಹಿಸಿ' : 'Reply'}</span>
                            </button>
                          </div>

                          {(portal === 'seller' || portal === 'admin') && (
                            <div className="space-y-1.5 pt-0.5">
                              {portal === 'admin' && (
                                <input
                                  value={resolutionDrafts[t.id] || ''}
                                  onChange={(e) =>
                                    setResolutionDrafts((prev) => ({
                                      ...prev,
                                      [t.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Optional resolution / internal note..."
                                  className="min-h-9 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 text-xs text-slate-900 dark:text-slate-100"
                                />
                              )}
                              <div className="flex flex-wrap gap-1.5">
                                {portal === 'seller' && t.status !== 'RESOLVED' && (
                                  <button
                                    type="button"
                                    disabled={busyTicketId === t.id}
                                    onClick={() => void runTicketAction(t.id, 'MARK_ADDRESSED')}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-[#10B981] px-3 text-xs font-extrabold text-white hover:bg-emerald-600 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Mark Addressed</span>
                                  </button>
                                )}
                                {portal === 'admin' && t.status !== 'RESOLVED' && (
                                  <button
                                    type="button"
                                    disabled={busyTicketId === t.id}
                                    onClick={() => void runTicketAction(t.id, 'RESOLVE')}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-[#10B981] px-3 text-xs font-extrabold text-white disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Resolve</span>
                                  </button>
                                )}
                                {portal === 'admin' && t.priority !== 'HIGH' && (
                                  <button
                                    type="button"
                                    disabled={busyTicketId === t.id}
                                    onClick={() => void runTicketAction(t.id, 'ESCALATE')}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 text-xs font-extrabold text-amber-900 dark:text-amber-200 disabled:opacity-50"
                                  >
                                    <ShieldAlert className="h-3.5 w-3.5" />
                                    <span>Escalate</span>
                                  </button>
                                )}
                                {portal === 'admin' && t.status !== 'CLOSED' && (
                                  <button
                                    type="button"
                                    disabled={busyTicketId === t.id}
                                    onClick={() => void runTicketAction(t.id, 'CLOSE')}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-slate-800 dark:text-slate-200 disabled:opacity-50"
                                  >
                                    <Lock className="h-3.5 w-3.5" />
                                    <span>Close Ticket</span>
                                  </button>
                                )}
                                {portal === 'admin' && t.status === 'CLOSED' && (
                                  <button
                                    type="button"
                                    disabled={busyTicketId === t.id}
                                    onClick={() => void runTicketAction(t.id, 'REOPEN')}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/45 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 disabled:opacity-50"
                                  >
                                    <span>Reopen</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Pinned 10 / 20 / 50 Pagination Bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80 px-2.5 py-2">
          <div className="flex items-center gap-1" role="group" aria-label="Tickets per page">
            {([10, 20, 50] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                aria-pressed={pageSize === sz}
                onClick={() => {
                  setPageSize(sz);
                  setPageIndex(1);
                }}
                className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums transition ${
                  pageSize === sz
                    ? 'bg-[#1E3A8A] text-[#F59E0B] shadow-2xs'
                    : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-[#1E3A8A]/40'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
            {safePage} / {totalPages}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPageIndex((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-[11px] font-extrabold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPageIndex((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-[#1E3A8A] px-2 text-[11px] font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <HyloActionLoader
        open={Boolean(busyTicketId)}
        message={isKn ? 'ಟಿಕೆಟ್ ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...' : 'Updating support ticket...'}
      />
    </div>
  );
}
