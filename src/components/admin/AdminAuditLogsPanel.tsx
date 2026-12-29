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
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <History className="h-4 w-4 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold leading-[1.5] text-ink">
              Admin &amp; Store Audit Trail
            </h3>
            <p className="text-xs leading-[1.5] text-muted">
              Human-resolved actors, stores, and platform events
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load(false)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink-secondary hover:bg-surface-subtle"
        >
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {copiedId && (
        <div className="rounded-xl bg-info-surface px-3 py-1.5 text-xs font-semibold text-brand dark:text-info">
          Copied ID: {copiedId}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-danger-surface p-3 text-xs font-semibold text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-surface-subtle" />
      ) : logs.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted">No audit entries recorded yet.</p>
      ) : (
        <div className="divide-y divide-line">
          {logs.map((row) => {
            const actionName = row.action || (row.targetEmail ? 'ROLE_UPDATE' : 'STORE_EVENT');
            const actorName =
              row.actorName ||
              row.actorLabel ||
              (row.actorUid === 'system' ? 'System Automation' : '');
            const actorEmail =
              row.actorEmail && row.actorEmail !== actorName ? row.actorEmail : '';
            const targetText = row.targetLabel || row.targetEmail || '';
            const storeText = row.storeLabel || row.storeName || '';

            return (
              <div key={`${row.source}_${row.id}`} className="space-y-2 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-semibold leading-[1.5] text-brand dark:text-info">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{actionName.replace(/_/g, ' ')}</span>
                  </span>
                  <span className="text-xs font-medium text-muted tabular-nums">
                    {row.createdAt ? new Date(row.createdAt).toLocaleString('en-IN') : ''}
                  </span>
                </div>

                {/* Stacked actor display name above muted email for 360px safety */}
                <div className="flex min-w-0 items-start gap-2 rounded-xl bg-surface-subtle px-3 py-2">
                  <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-semibold leading-[1.45] text-ink">
                      {actorName ? (
                        actorName
                      ) : row.actorUid ? (
                        <button
                          type="button"
                          onClick={() => copyId(row.actorUid!)}
                          className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 font-mono text-xs text-ink-secondary"
                        >
                          {row.actorUid.slice(0, 8)}... <Copy className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : (
                        'System Automation'
                      )}
                    </p>
                    {actorEmail && (
                      <p className="break-all text-xs font-normal leading-[1.45] text-muted">
                        {actorEmail}
                      </p>
                    )}
                  </div>
                </div>

                {(targetText || row.targetUid || storeText || row.storeId) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-[1.5] text-ink-secondary">
                    {(targetText || row.targetUid) && (
                      <span className="min-w-0 break-all">
                        Target:{' '}
                        {targetText ? (
                          <strong className="font-semibold text-ink">{targetText}</strong>
                        ) : (
                          <button
                            type="button"
                            onClick={() => copyId(row.targetUid!)}
                            className="inline-flex items-center gap-1 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-xs text-ink-secondary"
                          >
                            {row.targetUid!.slice(0, 8)}... <Copy className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </span>
                    )}

                    {(storeText || row.storeId) && (
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <Store className="h-3.5 w-3.5 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
                        {storeText ? (
                          <strong className="truncate font-semibold text-ink">{storeText}</strong>
                        ) : (
                          <button
                            type="button"
                            onClick={() => copyId(row.storeId!)}
                            className="inline-flex items-center gap-1 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-xs text-ink-secondary"
                          >
                            {row.storeId!.slice(0, 8)}... <Copy className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                )}

                {row.note && (
                  <p className="text-xs leading-[1.55] text-muted">{row.note}</p>
                )}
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
          className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle text-xs font-semibold text-brand hover:bg-canvas disabled:opacity-50 dark:text-info"
        >
          {loadingMore ? 'Loading more...' : 'Load More Audit Logs'}
        </button>
      )}
    </div>
  );
}
