'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw, Save, ShieldCheck, Sliders } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import type { PlatformSettings, PlatformSettingsAuditLog } from '@/types/platform';
import { FormSkeleton } from '@/components/common/HyloSkeletons';

export function PlatformSettingsManager({
  onDataChanged,
}: {
  onDataChanged?: () => void;
} = {}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [auditLogs, setAuditLogs] = useState<PlatformSettingsAuditLog[]>([]);

  const loadSettings = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/settings', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load platform settings.');
      setSettings(data.settings || null);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoading(true);
      void loadSettings();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update platform settings.');
      setSettings(data.settings);
      setFeedback('Platform rules saved and applied immediately across Seller Onboarding & Admin portals.');
      await loadSettings();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <FormSkeleton fields={6} />;
  }

  if (errorMsg && !settings) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-xs font-semibold text-red-700">
        <span>{errorMsg}</span>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadSettings();
          }}
          className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 font-bold text-red-700 shadow-xs"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!settings) return null;

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="hd-surface space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-[#1E3A8A]">
              <Sliders className="h-4 w-4" /> Platform Configuration & Business Rules
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Changes take effect immediately without code deployments and are audited below.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadSettings();
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Onboarding & Minimum Products */}
        <div className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-800">
              Minimum Products Before Store Submission (Default: 10)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={settings.minProductsBeforeSubmission}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  minProductsBeforeSubmission: Math.max(1, Number(e.target.value || 10)),
                })
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#1E3A8A]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Stores already submitted keep their submission snapshot so rule updates do not break in-flight reviews.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-800">
                Max Images / Product
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={settings.maxImagesPerProduct}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    maxImagesPerProduct: Math.max(1, Number(e.target.value || 5)),
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-800">
                Max Upload Size (MB)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={settings.maxImageSizeMb}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    maxImageSizeMb: Math.max(1, Number(e.target.value || 5)),
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        {/* Approval & Sync Toggles */}
        <div className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
            <ShieldCheck className="h-4 w-4" /> Approval, Onboarding & SKU Synchronization Policies
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(
              [
                [
                  'requireProductApproval',
                  'Require Admin approval on newly added seller products before storefront listing',
                ],
                [
                  'requireNewSkuReview',
                  'Send seller-created custom SKUs to the Admin Master Sync Review queue',
                ],
                [
                  'autoSyncMasterUpdatesToSeller',
                  'Propagate Master Catalogue metadata updates (never overwriting seller price/stock)',
                ],
                [
                  'requireStoreLogoAndBanner',
                  'Require Store Logo & Banner before Store Profile counts as complete',
                ],
                [
                  'requireBankDetails',
                  'Require Bank Settlement Details alongside Shop UPI ID',
                ],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs font-medium text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={Boolean(settings[key])}
                  onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Suspension & Risk Thresholds */}
        <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-800">
              Auto-Pause Dues Threshold (INR)
            </label>
            <input
              type="number"
              min={0}
              value={settings.storeSuspensionRules.maxPendingDuesInr}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  storeSuspensionRules: {
                    ...settings.storeSuspensionRules,
                    maxPendingDuesInr: Number(e.target.value || 0),
                  },
                })
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-800">
              Cancellation Review Threshold (Count)
            </label>
            <input
              type="number"
              min={1}
              value={settings.storeSuspensionRules.autoPauseOnHighCancellations}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  storeSuspensionRules: {
                    ...settings.storeSuspensionRules,
                    autoPauseOnHighCancellations: Math.max(1, Number(e.target.value || 5)),
                  },
                })
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Notification Templates */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
            Seller Notification Templates
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ['storeSubmittedTitle', 'On Store Submitted (Title)'],
                ['storeApprovedTitle', 'On Store Approved (Title)'],
                ['storeChangesTitle', 'On Changes Requested (Title)'],
                ['skuApprovedTitle', 'On New Master SKU Approved (Title)'],
                ['skuMatchedTitle', 'On Seller SKU Matched to Master (Title)'],
              ] as const
            ).map(([tplKey, label]) => (
              <div key={tplKey}>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">{label}</label>
                <input
                  type="text"
                  value={settings.notificationTemplates[tplKey]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      notificationTemplates: {
                        ...settings.notificationTemplates,
                        [tplKey]: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#1E3A8A]/90 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving Platform Settings...' : 'Save Platform Rules'}
        </button>
      </form>

      {/* Audit History */}
      <div className="hd-surface space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#1E3A8A]">
          <History className="h-4 w-4" /> Settings Change Audit Log
        </h3>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No configuration changes recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {auditLogs.slice(0, 15).map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div>
                  <p className="font-bold text-slate-800">{log.settingKey}</p>
                  <p className="text-[11px] text-slate-500">
                    {log.actorEmail || 'Admin'}:{' '}
                    <span className="line-through opacity-75">
                      {JSON.stringify(log.previousValue)}
                    </span>{' '}
                    → <span className="font-semibold text-[#10B981]">{JSON.stringify(log.nextValue)}</span>
                  </p>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
