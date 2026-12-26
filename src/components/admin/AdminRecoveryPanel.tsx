'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, CheckCircle2, ChevronDown, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { apiFetch } from '@/lib/api/client';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import type { AdminSubRole } from '@/types/promotional-offers';

interface RecoveryConfigState {
  secondaryRecoveryEmail: string;
  secondaryEmailVerified: boolean;
  secondaryRecoveryPhone: string;
  allowBreakGlassRecovery: boolean;
  updatedAt?: string;
  updatedByEmail?: string;
  lastRecoveryClaimedAt?: string;
}

interface RecoveryAuditEntry {
  id: string;
  action?: string;
  method?: string;
  targetEmail?: string;
  actorEmail?: string;
  createdAt?: string;
}

export function AdminRecoveryPanel() {
  const [config, setConfig] = useState<RecoveryConfigState>({
    secondaryRecoveryEmail: '',
    secondaryEmailVerified: false,
    secondaryRecoveryPhone: '',
    allowBreakGlassRecovery: true,
  });
  const [envStatus, setEnvStatus] = useState<{
    hasEnvRecoveryEmail: boolean;
    hasBootstrapAdminUid: boolean;
  }>({ hasEnvRecoveryEmail: false, hasBootstrapAdminUid: false });
  const [auditLogs, setAuditLogs] = useState<RecoveryAuditEntry[]>([]);
  const [confirmOwned, setConfirmOwned] = useState(false);

  const [transferEmail, setTransferEmail] = useState('');
  const [demoteSelfTo, setDemoteSelfTo] = useState<AdminSubRole | ''>('');
  const [confirmTransferOpen, setConfirmTransferOpen] = useState(false);

  const [expanded, setExpanded] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRecovery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/recovery');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load admin recovery settings.');
      if (data.config) setConfig(data.config);
      if (data.envStatus) setEnvStatus(data.envStatus);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load recovery settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!expanded || loadedOnce) return;
    const id = window.setTimeout(() => {
      setLoadedOnce(true);
      void loadRecovery();
    }, 0);
    return () => window.clearTimeout(id);
  }, [expanded, loadedOnce, loadRecovery]);

  const handleSaveRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/recovery', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secondaryRecoveryEmail: config.secondaryRecoveryEmail,
          secondaryRecoveryPhone: config.secondaryRecoveryPhone,
          allowBreakGlassRecovery: config.allowBreakGlassRecovery,
          confirmVerifiedOwnership: confirmOwned,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save recovery settings.');
      if (data.config) setConfig(data.config);
      setFeedback(data.message || 'Recovery settings saved.');
      await loadRecovery();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save recovery settings.');
    } finally {
      setSaving(false);
    }
  };

  const executeSuperAdminTransfer = async () => {
    setTransferring(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TRANSFER_SUPER_ADMIN',
          targetEmail: transferEmail.trim().toLowerCase(),
          demoteSelfToSubRole: demoteSelfTo || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Transfer failed.');
      setConfirmTransferOpen(false);
      setTransferEmail('');
      setDemoteSelfTo('');
      setFeedback(data.message || 'Super Admin access granted.');
      await loadRecovery();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to transfer Super Admin.');
    } finally {
      setTransferring(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex min-h-[52px] w-full items-center justify-between gap-2.5 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/40 text-[#1E3A8A] dark:text-blue-300">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
              Admin Recovery &amp; Access Transfer
            </span>
            <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
              Super Admin continuity &amp; break-glass contact
            </span>
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-slate-100 dark:border-slate-800 p-4 sm:p-5">
          <div className="flex flex-wrap gap-1.5 text-xs font-bold">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                envStatus.hasEnvRecoveryEmail
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Env Recovery Email: {envStatus.hasEnvRecoveryEmail ? 'Configured' : 'Unset'}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                envStatus.hasBootstrapAdminUid
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              Bootstrap UID: {envStatus.hasBootstrapAdminUid ? 'Configured' : 'Unset'}
            </span>
          </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-bold text-rose-700 dark:text-rose-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">Loading recovery settings...</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Secondary Verified Recovery Email/Phone */}
          <form onSubmit={handleSaveRecovery} className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
              1. Secondary Verified Recovery Contact
            </h4>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Secondary Recovery Email (Google / Verified Email)
              </label>
              <input
                type="email"
                value={config.secondaryRecoveryEmail}
                onChange={(e) => setConfig({ ...config, secondaryRecoveryEmail: e.target.value })}
                placeholder="backup-owner@gmail.com"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
              />
              {config.secondaryRecoveryEmail && (
                <p className="mt-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                  Verification:{' '}
                  <span className={config.secondaryEmailVerified ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}>
                    {config.secondaryEmailVerified ? 'Verified for break-glass claim' : 'Pending verification'}
                  </span>
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Emergency Backup Phone
              </label>
              <input
                type="tel"
                value={config.secondaryRecoveryPhone}
                onChange={(e) => setConfig({ ...config, secondaryRecoveryPhone: e.target.value })}
                placeholder="+91 9XXXXXXXXX"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-base font-semibold sm:text-xs"
              />
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs font-bold leading-relaxed text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={config.allowBreakGlassRecovery}
                onChange={(e) => setConfig({ ...config, allowBreakGlassRecovery: e.target.checked })}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E3A8A]"
              />
              <span className="min-w-0">
                Allow verified break-glass recovery via{' '}
                <code className="inline-block rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] break-all text-[#1E3A8A] dark:text-blue-300">
                  /login?recovery=admin
                </code>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs font-semibold leading-relaxed text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={confirmOwned}
                onChange={(e) => setConfirmOwned(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E3A8A]"
              />
              <span className="min-w-0">
                Confirm I control this secondary email (required if it has not signed in yet)
              </span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Recovery Contact'}
            </button>
          </form>

          {/* Super Admin Role Transfer / Backup Invite */}
          <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
              <ArrowRightLeft className="h-3.5 w-3.5" />
              2. Super Admin Invite / Transfer Flow
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Grant Super Admin access to a verified backup email without losing access, or demote your current account afterward.
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Recipient Verified Email
              </label>
              <input
                type="email"
                value={transferEmail}
                onChange={(e) => setTransferEmail(e.target.value)}
                placeholder="new-admin@hylodirect.in"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Current Account Action
              </label>
              <BrandedSelectField
                value={demoteSelfTo}
                onChange={(role) => setDemoteSelfTo(role as AdminSubRole | '')}
                title="Current Account Action"
                options={[
                  { value: '', label: 'Keep me as Co-Super Admin (Recommended)' },
                  { value: 'store_ops_admin', label: 'Transfer & switch me to Store Ops Admin' },
                  { value: 'analyst', label: 'Transfer & switch me to Read-Only Analyst' },
                ]}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold"
              />
            </div>
            <button
              type="button"
              disabled={!transferEmail.trim()}
              onClick={() => setConfirmTransferOpen(true)}
              className="min-h-[40px] rounded-xl border border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45 disabled:opacity-45"
            >
              Grant Super Admin Access
            </button>

            {auditLogs.length > 0 && (
              <div className="mt-2 border-t border-slate-200 dark:border-slate-800 pt-2">
                <p className="mb-1 text-xs font-extrabold uppercase text-slate-500 dark:text-slate-400">
                  Recent Recovery &amp; Transfer Audit
                </p>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {auditLogs.slice(0, 4).map((l) => (
                    <li key={l.id} className="truncate">
                      <span className="font-bold text-slate-800 dark:text-slate-200">{l.action}</span> · {l.targetEmail || '—'} ·{' '}
                      {l.createdAt ? new Date(l.createdAt).toLocaleString() : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmTransferOpen}
        title="Confirm Super Admin Grant / Transfer"
        description={`Grant full Super Admin privileges to ${transferEmail.trim()}? This action is immediately enforced via Firebase custom claims and recorded in the immutable audit log.`}
        confirmLabel="Confirm Super Admin Grant"
        severity="warning"
        busy={transferring}
        onClose={() => setConfirmTransferOpen(false)}
        onConfirm={() => void executeSuperAdminTransfer()}
      />
        </div>
      )}
    </div>
  );
}
