'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, Play, RefreshCw, Save, ShieldCheck, Sliders, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { broadcastPublicConfigChange } from '@/components/common/PublicConfigProvider';
import {
  CUSTOMER_BG_PRESETS,
  normalizeCustomerBgTheme,
  normalizeSellerBgTheme,
  SELLER_BG_PRESETS,
} from '@/lib/theme/smart-backgrounds';
import type {
  CustomerBgTheme,
  PlatformSettings,
  PlatformSettingsAuditLog,
  SellerBgTheme,
} from '@/types/platform';
import { FormSkeleton } from '@/components/common/HyloSkeletons';
import {
  StickyBar,
  StickyBottomBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';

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
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [auditLogs, setAuditLogs] = useState<PlatformSettingsAuditLog[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  const loadSettings = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/settings', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load platform settings.');
      setSettings(data.settings || null);
      if (data.settings) setSavedSnapshot(JSON.stringify(data.settings));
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

  const executeSave = async () => {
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
      setSavedSnapshot(JSON.stringify(data.settings));
      setConfirmSaveOpen(false);
      setFeedback('Platform rules saved and synced across Customer, Seller & Admin portals.');
      broadcastPublicConfigChange('platform_settings_updated');
      await loadSettings();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setConfirmSaveOpen(true);
  };

  const isDirty = Boolean(settings && savedSnapshot && JSON.stringify(settings) !== savedSnapshot);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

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
    <StickyContainer hasBottomBar className="space-y-5">
      <StickyBar position="inline-top" ariaLabel="Platform settings navigation">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-600">
            <a href="#rules-onboarding" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Onboarding</a>
            <a href="#rules-policies" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Policies</a>
            <a href="#rules-suspension" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Suspension</a>
            <a href="#rules-templates" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Templates</a>
            <a href="#rules-audit" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Audit Log</a>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
          >
            Reset Defaults
          </button>
        </div>
      </StickyBar>

      <form id="platform-settings-form" onSubmit={handleSave} className="hd-surface space-y-5 p-5 sm:p-6">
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
        <div id="rules-onboarding" className="scroll-mt-24 grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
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

          <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-800">
                Trash Retention Window (Days)
              </label>
              <input
                type="number"
                min={7}
                max={365}
                value={settings.trashRetentionDays ?? 30}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    trashRetentionDays: Math.max(7, Math.min(365, Number(e.target.value || 30))),
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-800">
                Customer Platform Fee (INR)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={settings.platformFeeInr ?? 0}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    platformFeeInr: Math.max(0, Math.min(100, Number(e.target.value || 0))),
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
              />
            </div>
          </div>
        </div>

        <ConfirmModal
          open={confirmReset}
          onClose={() => setConfirmReset(false)}
          onConfirm={() => {
            setSettings({
              ...settings,
              minProductsBeforeSubmission: 10,
              requireStoreLogoAndBanner: false,
              requireBankDetails: false,
              requireProductApproval: true,
              requireNewSkuReview: true,
              autoSyncMasterUpdatesToSeller: true,
              maxImageSizeMb: 5,
              maxImagesPerProduct: 5,
              trashRetentionDays: 30,
              platformFeeInr: 0,
              launchAnimation: {
                enabled: true,
                mode: 'auto',
                minDurationMs: 1200,
                maxDurationMs: 3200,
              },
            });
            setConfirmReset(false);
          }}
          severity="warning"
          title="Reset platform settings to defaults?"
          entityName="Global Platform Settings"
          description="This resets onboarding rules, trash retention (30 days), and platform fees back to system defaults in the form."
          recoveryHint="Changes are not persisted until you click Save Changes."
          confirmLabel="Reset Form Values"
        />

        <ConfirmModal
          open={confirmSaveOpen}
          onClose={() => setConfirmSaveOpen(false)}
          onConfirm={() => void executeSave()}
          busy={saving}
          severity="warning"
          title="Apply updated platform settings?"
          entityName={`Min Products: ${settings.minProductsBeforeSubmission} • Retention: ${settings.trashRetentionDays ?? 30}d • Fee: INR ${settings.platformFeeInr ?? 0}`}
          description="These rules take effect immediately across Customer checkout, Store Owner onboarding, and Admin Trash without a deployment."
          confirmLabel="Save & Sync Settings"
        />

        {/* Approval & Sync Toggles */}
        <div id="rules-policies" className="scroll-mt-24 space-y-2.5">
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
        <div id="rules-suspension" className="scroll-mt-24 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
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

        {/* App Launch Animation Controls */}
        <div id="rules-launch-animation" className="scroll-mt-24 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
                <Sparkles className="h-4 w-4 text-[#F59E0B]" /> App Launch Animation (Runtime Feature Flag)
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Toggle cold-start splash animation across all portals or tune min/max duration without redeployment.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('hylo:replay-launch'))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#1E3A8A] shadow-2xs hover:bg-blue-50"
            >
              <Play className="h-3.5 w-3.5" />
              Replay Launch Animation
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={settings.launchAnimation?.enabled ?? true}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    launchAnimation: {
                      enabled: e.target.checked,
                      mode: settings.launchAnimation?.mode || 'auto',
                      minDurationMs: settings.launchAnimation?.minDurationMs ?? 1200,
                      maxDurationMs: settings.launchAnimation?.maxDurationMs ?? 3200,
                    },
                  })
                }
                className="h-4 w-4 rounded border-slate-300"
              />
              Enable Launch Animation
            </label>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Motion Mode</label>
              <select
                value={settings.launchAnimation?.mode || 'auto'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    launchAnimation: {
                      enabled: settings.launchAnimation?.enabled ?? true,
                      mode: e.target.value as 'auto' | 'full' | 'reduced' | 'instant',
                      minDurationMs: settings.launchAnimation?.minDurationMs ?? 1200,
                      maxDurationMs: settings.launchAnimation?.maxDurationMs ?? 3200,
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                <option value="auto">Auto (Device + Motion Aware)</option>
                <option value="full">Full Choreography</option>
                <option value="reduced">Reduced Fade Fallback</option>
                <option value="instant">Instant Handoff (Skip)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Min Duration (ms)</label>
              <input
                type="number"
                min={0}
                max={2500}
                step={100}
                value={settings.launchAnimation?.minDurationMs ?? 1200}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    launchAnimation: {
                      enabled: settings.launchAnimation?.enabled ?? true,
                      mode: settings.launchAnimation?.mode || 'auto',
                      minDurationMs: Math.min(2500, Math.max(0, Number(e.target.value || 0))),
                      maxDurationMs: settings.launchAnimation?.maxDurationMs ?? 3200,
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Max Duration (ms)</label>
              <input
                type="number"
                min={800}
                max={6000}
                step={100}
                value={settings.launchAnimation?.maxDurationMs ?? 3200}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    launchAnimation: {
                      enabled: settings.launchAnimation?.enabled ?? true,
                      mode: settings.launchAnimation?.mode || 'auto',
                      minDurationMs: settings.launchAnimation?.minDurationMs ?? 1200,
                      maxDurationMs: Math.min(6000, Math.max(800, Number(e.target.value || 3200))),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
              />
            </div>
          </div>
        </div>

        {/* UI Appearance & Glowing Effect Tokens */}
        <div id="rules-appearance" className="scroll-mt-24 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
              UI Appearance &amp; Glowing Border Tokens
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Safe WCAG AA design presets only (respects reduced-motion). Never raw CSS or scripts.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Glow Intensity</label>
              <select
                value={settings.uiAppearance?.glowIntensity || 'low'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    uiAppearance: {
                      glowIntensity: e.target.value as 'off' | 'low' | 'medium',
                      accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                      cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                      animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                      customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                      sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                <option value="off">Off (Minimal Border)</option>
                <option value="low">Low (Subtle Brand Glow)</option>
                <option value="medium">Medium (Prominent Highlight)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Accent Palette Token</label>
              <select
                value={settings.uiAppearance?.accentToken || 'navy_amber'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    uiAppearance: {
                      glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                      accentToken: e.target.value as
                        | 'navy_amber'
                        | 'emerald_gold'
                        | 'indigo_sky'
                        | 'crimson_warm',
                      cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                      animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                      customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                      sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                <option value="navy_amber">Hylo Navy &amp; Amber (Default)</option>
                <option value="emerald_gold">Emerald &amp; Gold</option>
                <option value="indigo_sky">Indigo &amp; Sky</option>
                <option value="crimson_warm">Crimson &amp; Warm</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Card Elevation</label>
              <select
                value={settings.uiAppearance?.cardElevation || 'soft'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    uiAppearance: {
                      glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                      accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                      cardElevation: e.target.value as 'flat' | 'soft' | 'elevated',
                      animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                      customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                      sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                <option value="flat">Flat (Crisp 1px Border)</option>
                <option value="soft">Soft Shadow (Default)</option>
                <option value="elevated">Elevated Cards</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Customer Smart Background (Default)</label>
              <select
                value={normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme)}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    uiAppearance: {
                      glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                      accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                      cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                      animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                      customerBgTheme: e.target.value as CustomerBgTheme,
                      sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                {CUSTOMER_BG_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Seller Console Background (Default)</label>
              <select
                value={normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme)}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    uiAppearance: {
                      glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                      accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                      cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                      animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                      customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                      sellerBgTheme: e.target.value as SellerBgTheme,
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                {SELLER_BG_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
            <input
              type="checkbox"
              checked={settings.uiAppearance?.animatedPendingHighlights ?? true}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  uiAppearance: {
                    glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                    accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                    cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                    animatedPendingHighlights: e.target.checked,
                    customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                    sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                  },
                })
              }
              className="h-4 w-4 accent-[#1E3A8A]"
            />
            Enable subtle animated border highlights on pending/active KPI cards
          </label>
        </div>

        {/* Notification Templates */}
        <div id="rules-templates" className="scroll-mt-24 space-y-3">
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

        {/* Policy & Support Page Overrides */}
        <details id="rules-policy-pages" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
            Storefront Policy &amp; Support Copy Overrides (Optional)
          </summary>
          <p className="mt-1 text-[11px] text-slate-600">
            Leave blank to use HyloDirect Shiggaon defaults. Saved changes sync to Terms, Privacy, Refund, About Us &amp; Help pages via cached public config.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Support Phone</label>
              <input
                type="text"
                placeholder="+91 80000 00000"
                value={settings.policyOverrides?.supportPhone || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    policyOverrides: {
                      ...settings.policyOverrides,
                      supportPhone: e.target.value,
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Support Email</label>
              <input
                type="email"
                placeholder="support@hylodirect.in"
                value={settings.policyOverrides?.supportEmail || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    policyOverrides: {
                      ...settings.policyOverrides,
                      supportEmail: e.target.value,
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            {(
              [
                ['aboutEn', 'About Us Note (Optional)'],
                ['termsEn', 'Terms & Conditions Note (Optional)'],
                ['privacyEn', 'Privacy Policy Note (Optional)'],
                ['refundEn', 'Refund & Cancellation Note (Optional)'],
                ['helpEn', 'Help & Support Note (Optional)'],
              ] as const
            ).map(([fieldKey, label]) => (
              <div key={fieldKey} className={fieldKey === 'helpEn' ? 'sm:col-span-2' : ''}>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">{label}</label>
                <textarea
                  rows={2}
                  value={settings.policyOverrides?.[fieldKey] || ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      policyOverrides: {
                        ...settings.policyOverrides,
                        [fieldKey]: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            ))}
          </div>
        </details>

      </form>

      {/* Audit History */}
      <div id="rules-audit" className="scroll-mt-24 hd-surface space-y-3 p-5">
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

      <StickyBottomBar visible aboveDock ariaLabel="Save platform settings">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-xs">
            {isDirty ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-800">
                <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                Unsaved configuration changes
              </span>
            ) : (
              <span className="font-semibold text-emerald-700">
                All rules synced with live platform
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isDirty && savedSnapshot && (
              <StickyButton
                variant="secondary"
                onClick={() => setSettings(JSON.parse(savedSnapshot) as PlatformSettings)}
                className="min-h-10 px-3 py-1.5 text-xs"
              >
                Discard
              </StickyButton>
            )}
            <StickyButton
              type="submit"
              form="platform-settings-form"
              variant="primary"
              loading={saving}
              loadingLabel="Saving..."
              disabled={!isDirty}
              disabledReason="Modify a setting above to save"
            >
              <Save className="h-4 w-4" />
              <span>Save Platform Rules</span>
            </StickyButton>
          </div>
        </div>
      </StickyBottomBar>
    </StickyContainer>
  );
}
