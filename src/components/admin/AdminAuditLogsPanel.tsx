'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, History, RefreshCw, ShieldCheck, Store, User } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';

interface AuditRow {
  id: string;
  source: string;
  action?: string;
  actorLabel?: string;
  actorEmail?: string;
  actorName?: string;
  actorUid?: string;
  targetLabel?: string;
  targetEmail?: string;
  targetUid?: string;
  storeLabel?: string;
  storeName?: string;
  storeId?: string;
  note?: string;
  createdAt?: string;
}

export function AdminAuditLogsPanel() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [roleCursor, setRoleCursor] = useState<string | null>(null);
  const [storeCursor, setStoreCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (append = false, nextR?: string | null, nextS?: string | null) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ mode: 'audit_logs', limit: '20' });
      if (append && nextR) qs.set('roleCursor', nextR);
      if (append && nextS) qs.set('storeCursor', nextS);
      const res = await apiFetch(`/api/v1/admin/orders?${qs.toString()}`);
      const data = (await res.json()) as {
        logs?: AuditRow[];
        nextRoleCursor?: string | null;
        nextStoreCursor?: string | null;
        hasMore?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load audit logs.');
      setLogs((prev) => (append ? [...prev, ...(data.logs || [])] : data.logs || []));
      setRoleCursor(data.nextRoleCursor || null);
      setStoreCursor(data.nextStoreCursor || null);
      setHasMore(Boolean(data.hasMore));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load logs.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void load(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const copyId = (val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedId(val);
    window.setTimeout(() => setCopiedId((prev) => (prev === val ? null : prev)), 1500);
  };

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#1E3A8A]" />
          <div>
            <h3 className="text-sm font-extrabold text-slate-950">Admin &amp; Store Audit Trail</h3>
            <p className="text-xs text-slate-500">
              Human-resolved actors, stores, and platform events
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load(false)}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {copiedId && (
        <div className="rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#1E3A8A]">
          Copied ID: {copiedId}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-800">
          {error}
        </p>
      )}

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
      ) : logs.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">No audit entries recorded yet.</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {logs.map((row) => {
            const actionName = row.action || (row.targetEmail ? 'ROLE_UPDATE' : 'STORE_EVENT');
            const actorText =
              row.actorLabel ||
              row.actorName ||
              row.actorEmail ||
              (row.actorUid === 'system' ? 'System Automation' : '');
            const targetText = row.targetLabel || row.targetEmail || '';
            const storeText = row.storeLabel || row.storeName || '';

            return (
              <div key={`${row.source}_${row.id}`} className="space-y-1.5 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-extrabold text-[#1E3A8A]">
                    <ShieldCheck className="h-3 w-3" />
                    {actionName.replace(/_/g, ' ')}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {row.createdAt ? new Date(row.createdAt).toLocaleString('en-IN') : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    <User className="h-3 w-3 text-slate-500" />
                    Actor:{' '}
                    {actorText ? (
                      <span>{actorText}</span>
                    ) : row.actorUid ? (
                      <button
                        type="button"
                        onClick={() => copyId(row.actorUid!)}
                        className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700"
                      >
                        {row.actorUid.slice(0, 8)}… <Copy className="h-2.5 w-2.5" />
                      </button>
                    ) : (
                      'System Automation'
                    )}
                  </span>

                  {(targetText || row.targetUid) && (
                    <span className="text-slate-600">
                      Target:{' '}
                      {targetText ? (
                        <strong className="text-slate-800">{targetText}</strong>
                      ) : (
                        <button
                          type="button"
                          onClick={() => copyId(row.targetUid!)}
                          className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700"
                        >
                          {row.targetUid!.slice(0, 8)}… <Copy className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </span>
                  )}

                  {(storeText || row.storeId) && (
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <Store className="h-3 w-3 text-[#1E3A8A]" />
                      {storeText ? (
                        <strong className="text-slate-800">{storeText}</strong>
                      ) : (
                        <button
                          type="button"
                          onClick={() => copyId(row.storeId!)}
                          className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700"
                        >
                          {row.storeId!.slice(0, 8)}… <Copy className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </span>
                  )}
                </div>

                {row.note && <p className="text-xs text-slate-500">{row.note}</p>}
              </div>
            );
          })}
        </div>
      )}

      {hasMore && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => void load(true, roleCursor, storeCursor)}
          className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 text-xs font-extrabold text-[#1E3A8A] hover:bg-slate-100 disabled:opacity-50"
        >
          {loadingMore ? 'Loading more...' : 'Load More Audit Logs'}
        </button>
      )}
    </div>
  );
}
