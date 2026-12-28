'use client';

import { useCallback, useEffect, useState } from 'react';
import { BarChart3, BellRing, CheckCircle2, Loader2, RefreshCw, Send } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { NOTIFICATION_CATEGORY_CATALOG, type NotificationCategoryId } from '@/types/notifications';
import { TableSkeleton } from '@/components/common/HyloSkeletons';

interface CategoryStatRow {
  category: NotificationCategoryId;
  label: string;
  critical: boolean;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  converted: number;
  suppressed: number;
  deferred: number;
  failed: number;
  openRatePct: number;
  clickRatePct: number;
  optOutRatePct: number;
}

interface DeliveryLogRow {
  id: string;
  uid: string;
  category: string;
  title: string;
  status: string;
  reason?: string;
  createdAt: string;
}

export function NotificationAnalyticsManager() {
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [summary, setSummary] = useState({
    activePushTokens: 0,
    usersWithPreferences: 0,
    globalOptOutCount: 0,
  });
  const [stats, setStats] = useState<CategoryStatRow[]>([]);
  const [logs, setLogs] = useState<DeliveryLogRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [audience, setAudience] = useState<'customers' | 'vendors' | 'admins'>('customers');
  const [category, setCategory] = useState<NotificationCategoryId>('offers_promotions');
  const [title, setTitle] = useState('Special Savings in your town, {{customerName}}!');
  const [message, setMessage] = useState(
    'Hi {{customerName}}, use code TEST50 for Flat ₹50 OFF on local store orders above ₹100 today.'
  );
  const [actionHref, setActionHref] = useState('/en');

  const loadAnalytics = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/notifications', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load notification analytics.');
      if (data.summary) setSummary(data.summary);
      setStats(Array.isArray(data.categoryStats) ? data.categoryStats : []);
      setLogs(Array.isArray(data.recentLogs) ? data.recentLogs : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAnalytics();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAnalytics]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audience, category, title, message, actionHref }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to dispatch notifications.');
      setFeedback(
        `Dispatched to ${data.targetedCount} user(s): ${JSON.stringify(data.summary || {})}`
      );
      await loadAnalytics();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Dispatch failed.');
    } finally {
      setSending(false);
    }
  };

  if (loading) return <TableSkeleton rows={5} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[#1E3A8A] dark:text-blue-300">
            Push &amp; Personalized Notification Analytics
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Delivery, quiet-hour deferral, preference suppression, opt-out rates &amp; engagement across portals.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAnalytics()}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{feedback}</span>
        </div>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Active Web Push Tokens</span>
          <p className="mt-1 text-2xl font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
            {summary.activePushTokens}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Users Configured Preferences</span>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {summary.usersWithPreferences}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Global Opt-Outs</span>
          <p className="mt-1 text-2xl font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
            {summary.globalOptOutCount}
          </p>
        </div>
      </div>

      {/* Category Engagement Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-3">
          <BarChart3 className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
          <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100 uppercase">Category Engagement &amp; Opt-Out</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-3 py-2.5">Sent</th>
                <th className="px-3 py-2.5">Delivered</th>
                <th className="px-3 py-2.5">Suppressed</th>
                <th className="px-3 py-2.5">Quiet Deferred</th>
                <th className="px-3 py-2.5">Open %</th>
                <th className="px-3 py-2.5">Opt-Out %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.map((row) => (
                <tr key={row.category} className="hover:bg-slate-50 dark:hover:bg-slate-800">
                  <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-slate-100">
                    {row.label}
                    {row.critical && (
                      <span className="ml-1.5 rounded bg-blue-50 dark:bg-blue-950/45 px-1.5 py-0.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                        CRITICAL
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{row.sent}</td>
                  <td className="px-3 py-2.5 font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">{row.delivered}</td>
                  <td className="px-3 py-2.5 text-amber-700 dark:text-amber-300 tabular-nums">{row.suppressed}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 tabular-nums">{row.deferred}</td>
                  <td className="px-3 py-2.5 font-bold text-[#1E3A8A] dark:text-blue-300 tabular-nums">{row.openRatePct}%</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.optOutRatePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Personalized Broadcast Form */}
      <form onSubmit={handleDispatch} className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
          <h3 className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
            Send Preference-Gated Personalized Notification
          </h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <BrandedSelectField
            value={audience}
            onChange={(nextAudience) =>
              setAudience(nextAudience as 'customers' | 'vendors' | 'admins')
            }
            title="Notification audience"
            options={[
              { value: 'customers', label: 'Customers' },
              { value: 'vendors', label: 'Store Owners' },
              { value: 'admins', label: 'Admins' },
            ]}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-semibold"
          />
          <BrandedSelectField
            value={category}
            onChange={(nextCategory) => setCategory(nextCategory as NotificationCategoryId)}
            title="Notification category"
            options={NOTIFICATION_CATEGORY_CATALOG.map((notificationCategory) => ({
              value: notificationCategory.id,
              label: notificationCategory.labelEn,
            }))}
            searchable
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-semibold"
          />
          <input
            type="text"
            value={actionHref}
            onChange={(e) => setActionHref(e.target.value)}
            placeholder="Deep link path (e.g. /en)"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs"
          />
        </div>
        <input
          required
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (supports {{customerName}}, {{sellerName}})"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold"
        />
        <textarea
          required
          rows={2}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Body message..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-[#F59E0B] disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Dispatch Now
          </button>
        </div>
      </form>

      {/* Recent Delivery Log */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
        <h3 className="mb-2 text-xs font-extrabold text-slate-800 dark:text-slate-200 uppercase">Recent Delivery Audit Logs</h3>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No notification deliveries logged yet.</p>
        ) : (
          <div className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
            {logs.slice(0, 25).map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-slate-900 dark:text-slate-100">{log.title}</span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">({log.category})</span>
                </div>
                <span className="rounded-full bg-white dark:bg-slate-900 px-2 py-0.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 ring-1 ring-slate-200 dark:ring-slate-700">
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
