'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';

interface AuditRow {
  id: string;
  source: string;
  action?: string;
  actorEmail?: string;
  actorUid?: string;
  targetEmail?: string;
  targetUid?: string;
  storeId?: string;
  note?: string;
  createdAt?: string;
}

export function AdminAuditLogsPanel() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/orders?mode=audit_logs&limit=20');
      const data = (await res.json()) as { logs?: AuditRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load audit logs.');
      setLogs(data.logs || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#1E3A8A]" />
          <h3 className="text-sm font-extrabold text-slate-950">Admin & Store Audit Trail</h3>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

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
          {logs.map((row) => (
            <div key={`${row.source}_${row.id}`} className="py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-[#1E3A8A]">
                  {row.action || (row.targetEmail ? 'ROLE_UPDATE' : 'STORE_EVENT')}
                </span>
                <span className="text-[10px] text-slate-500">
                  {row.createdAt ? new Date(row.createdAt).toLocaleString('en-IN') : ''}
                </span>
              </div>
              <p className="mt-0.5 text-slate-700">
                Actor: {row.actorEmail || row.actorUid || 'system'}
                {row.targetEmail ? ` → Target: ${row.targetEmail}` : ''}
                {row.storeId ? ` · Store: ${row.storeId}` : ''}
              </p>
              {row.note && <p className="mt-0.5 text-[11px] text-slate-500">{row.note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
