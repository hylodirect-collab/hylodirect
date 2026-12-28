'use client';

import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Edit3,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Share2,
  Star,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { ReferralRuleConfig, SubscriptionPlan } from '@/types/growth';

interface PlanDraftForm {
  id: string;
  isNew: boolean;
  nameEn: string;
  nameKn: string;
  priceInr: string;
  durationDays: string;
  maxItems: string;
  searchBoostWeight: string;
  descriptionEn: string;
  featuresText: string;
  isActive: boolean;
  isDefault: boolean;
}

function planToForm(plan?: SubscriptionPlan | null): PlanDraftForm {
  if (!plan) {
    return {
      id: '',
      isNew: true,
      nameEn: '',
      nameKn: '',
      priceInr: '99',
      durationDays: '30',
      maxItems: '150',
      searchBoostWeight: '1.5',
      descriptionEn: '',
      featuresText: '',
      isActive: true,
      isDefault: false,
    };
  }
  return {
    id: plan.id,
    isNew: false,
    nameEn: plan.nameEn,
    nameKn: plan.nameKn || '',
    priceInr: String(plan.priceInr),
    durationDays: String(plan.durationDays),
    maxItems: String(plan.maxItems),
    searchBoostWeight: String(plan.searchBoostWeight),
    descriptionEn: plan.descriptionEn || '',
    featuresText: Array.isArray(plan.features) ? plan.features.join('\n') : '',
    isActive: plan.isActive !== false,
    isDefault: Boolean(plan.isDefault),
  };
}

export function PlansAndReferralsManager() {
  const [activeSectionTab, setActiveSectionTab] = useState<'plans' | 'referrals' | 'upi'>('plans');
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [editingForm, setEditingForm] = useState<PlanDraftForm | null>(null);
  const [customerReward, setCustomerReward] = useState('25');
  const [storeReward, setStoreReward] = useState('50');
  const [sellerPlanExtensionDays, setSellerPlanExtensionDays] = useState('7');
  const [minOrderInr, setMinOrderInr] = useState('149');
  const [maxRewardsPerReferrer, setMaxRewardsPerReferrer] = useState('10');
  const [referralActive, setReferralActive] = useState(true);
  const [referralStats, setReferralStats] = useState<{
    totalCount: number;
    creditedCount: number;
    blockedCount: number;
  } | null>(null);
  const [platformUpiId, setPlatformUpiId] = useState('');
  const [platformUpiName, setPlatformUpiName] = useState('');
  const [platformQrUrl, setPlatformQrUrl] = useState('');
  const [platformBankNote, setPlatformBankNote] = useState('');
  const [uploadingQr, setUploadingQr] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [fullPlatformSettings, setFullPlatformSettings] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadGrowthConfig = async () => {
    setLoading(true);
    try {
      const [plansRes, refRes, settingsRes] = await Promise.all([
        apiFetch('/api/v1/admin/plans', { cache: 'no-store' }),
        apiFetch('/api/v1/admin/referrals', { cache: 'no-store' }),
        apiFetch('/api/v1/admin/settings', { cache: 'no-store' }).catch(() => null),
      ]);
      if (settingsRes?.ok) {
        const sJson = (await settingsRes.json().catch(() => null)) as {
          settings?: Record<string, unknown> & {
            payments?: {
              upiId?: string;
              upiName?: string;
              qrImageUrl?: string;
              bankNote?: string;
            };
          };
        } | null;
        if (sJson?.settings) {
          setFullPlatformSettings(sJson.settings);
          setPlatformUpiId(sJson.settings.payments?.upiId || '');
          setPlatformUpiName(sJson.settings.payments?.upiName || '');
          setPlatformQrUrl(sJson.settings.payments?.qrImageUrl || '');
          setPlatformBankNote(sJson.settings.payments?.bankNote || '');
        }
      }
      const plansJson = (await plansRes.json()) as {
        plans?: SubscriptionPlan[];
        error?: string;
      };
      if (!plansRes.ok) throw new Error(plansJson.error || 'Could not load plans.');
      setPlans(Array.isArray(plansJson.plans) ? plansJson.plans : []);

      if (refRes.ok) {
        const refJson = (await refRes.json()) as {
          config?: ReferralRuleConfig;
          stats?: { totalCount: number; creditedCount: number; blockedCount: number };
        };
        if (refJson.config) {
          setCustomerReward(String(refJson.config.customerRewardInr ?? 25));
          setStoreReward(String(refJson.config.storeRewardInr ?? 50));
          setSellerPlanExtensionDays(String(refJson.config.sellerPlanExtensionDays ?? 7));
          setMinOrderInr(String(refJson.config.minOrderInr ?? 149));
          setMaxRewardsPerReferrer(String(refJson.config.maxRewardsPerReferrer ?? 10));
          setReferralActive(refJson.config.isActive !== false);
        }
        if (refJson.stats) setReferralStats(refJson.stats);
      }
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load growth settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadGrowthConfig);
  }, []);

  const persistPlans = async (nextPlans: SubscriptionPlan[], message: string) => {
    setSaving(true);
    setToast(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/plans', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plans: nextPlans }),
      });
      const data = (await res.json()) as { plans?: SubscriptionPlan[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save subscription plans.');
      if (Array.isArray(data.plans)) setPlans(data.plans);
      setToast(message);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save subscription plans.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePlanForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingForm) return;
    const cleanNameEn = editingForm.nameEn.trim();
    if (!cleanNameEn) {
      setError('Plan name (English) is required.');
      return;
    }
    const computedId = (editingForm.isNew ? editingForm.id.trim() || cleanNameEn : editingForm.id)
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 64);
    if (!computedId) {
      setError('Enter a valid plan slug or name.');
      return;
    }

    const features = editingForm.featuresText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);

    const updatedPlan: SubscriptionPlan = {
      id: computedId,
      nameEn: cleanNameEn,
      nameKn: editingForm.nameKn.trim() || cleanNameEn,
      priceInr: Math.max(0, Math.round(Number(editingForm.priceInr) || 0)),
      durationDays: Math.max(1, Math.round(Number(editingForm.durationDays) || 30)),
      maxItems: Math.max(1, Math.round(Number(editingForm.maxItems) || 50)),
      searchBoostWeight: Math.max(1, Number(editingForm.searchBoostWeight) || 1),
      descriptionEn: editingForm.descriptionEn.trim(),
      features,
      isActive: editingForm.isActive,
      isDefault: editingForm.isDefault && editingForm.isActive,
      displayOrder: editingForm.isNew ? plans.length + 1 : undefined,
      updatedAt: new Date().toISOString(),
    };

    const nextList = editingForm.isNew
      ? [...plans, updatedPlan]
      : plans.map((p) => (p.id === updatedPlan.id ? { ...p, ...updatedPlan } : p));

    const finalList = updatedPlan.isDefault
      ? nextList.map((p) => ({ ...p, isDefault: p.id === updatedPlan.id }))
      : nextList;

    await persistPlans(
      finalList,
      editingForm.isNew ? `Created plan "${updatedPlan.nameEn}".` : `Updated "${updatedPlan.nameEn}".`
    );
    setEditingForm(null);
  };

  const movePlan = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= plans.length) return;
    const copy = [...plans];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const reindexed = copy.map((p, i) => ({ ...p, displayOrder: i + 1 }));
    await persistPlans(reindexed, 'Plan order updated.');
  };

  const setDefaultPlan = async (planId: string) => {
    const next = plans.map((p) => ({
      ...p,
      isDefault: p.id === planId,
      isActive: p.id === planId ? true : p.isActive,
    }));
    await persistPlans(next, 'Default store plan updated.');
  };

  const togglePlanActive = async (planId: string) => {
    const activeCount = plans.filter((p) => p.isActive).length;
    const target = plans.find((p) => p.id === planId);
    if (target?.isActive && activeCount <= 1) {
      setError('Keep at least one active plan available for stores.');
      return;
    }
    const next = plans.map((p) =>
      p.id === planId
        ? { ...p, isActive: !p.isActive, isDefault: !p.isActive ? p.isDefault : false }
        : p
    );
    await persistPlans(next, 'Plan availability updated.');
  };

  const resetDefaultPlans = async () => {
    const now = new Date().toISOString();
    await persistPlans(
      [
        {
          id: 'starter-free',
          nameEn: 'Starter Free',
          nameKn: 'ಸ್ಟಾರ್ಟರ್ ಉಚಿತ',
          priceInr: 0,
          durationDays: 365,
          maxItems: 50,
          searchBoostWeight: 1,
          descriptionEn: 'Launch your local store with essential catalogue & UPI checkout.',
          features: [
            'Up to 50 shelf SKUs',
            '1x standard directory visibility',
            'Direct pay-after-acceptance UPI',
          ],
          displayOrder: 1,
          isDefault: true,
          isActive: true,
          updatedAt: now,
        },
        {
          id: 'growth-pro',
          nameEn: 'Growth Pro',
          nameKn: 'ಗ್ರೋತ್ ಪ್ರೋ',
          priceInr: 199,
          durationDays: 30,
          maxItems: 350,
          searchBoostWeight: 2,
          descriptionEn: 'Expand catalogue capacity & boost store ranking in local search.',
          features: [
            'Up to 350 shelf SKUs',
            '2x customer search & directory boost',
            'Promotional store banners & combo bundles',
          ],
          displayOrder: 2,
          isDefault: false,
          isActive: true,
          updatedAt: now,
        },
      ],
      'Restored default Starter Free & Growth Pro plans.'
    );
  };

  const handleSaveReferralRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setToast(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/referrals', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerRewardInr: Number(customerReward) || 0,
          storeRewardInr: Number(storeReward) || 0,
          sellerPlanExtensionDays: Number(sellerPlanExtensionDays) || 0,
          minOrderInr: Number(minOrderInr) || 0,
          maxRewardsPerReferrer: Number(maxRewardsPerReferrer) || 10,
          isActive: referralActive,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save referral rules.');
      setToast('Referral reward rules & anti-fraud caps updated!');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save referral rules.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}
      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Segmented Tab Switcher: Plans | Referrals | Receiving UPI */}
      <div
        role="tablist"
        aria-label="Plans and payouts sections"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800"
      >
        {(
          [
            { id: 'plans', label: 'Plans' },
            { id: 'referrals', label: 'Referrals' },
            { id: 'upi', label: 'Receiving UPI' },
          ] as const
        ).map((tab) => {
          const active = activeSectionTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSectionTab(tab.id)}
              className={`min-h-[44px] whitespace-nowrap rounded-xl px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] ${
                active
                  ? 'bg-[#1E3A8A] text-white shadow-2xs dark:bg-blue-600'
                  : 'text-slate-700 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-700/70'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Dynamic Subscription Plans Manager */}
      {activeSectionTab === 'plans' && (
      <div className="space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
            <div>
              <h2 className="text-base font-extrabold text-[#1E3A8A] dark:text-blue-300">
                Store Subscription Plans (Dynamic)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Cached in <code>platform_config/plans</code>. Enforces live shelf SKU caps and search ranking boost.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void resetDefaultPlans()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Defaults</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditingForm(planToForm(null))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Add Plan</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="h-28 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        ) : (
          <div className="space-y-2.5">
            {plans.map((p, index) => (
              <div
                key={p.id}
                className={`space-y-2.5 rounded-2xl border p-3.5 ${
                  p.isActive ? 'border-slate-200 dark:border-slate-800 bg-slate-50/45 dark:bg-slate-800/45' : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/70 opacity-75'
                }`}
              >
                {/* Top row: Plan identity on left + reorder arrows cleanly top-right */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="break-words text-sm font-semibold text-slate-950 dark:text-slate-50">
                        {p.nameEn}
                      </p>
                      {p.nameKn && p.nameKn !== p.nameEn && (
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">({p.nameKn})</span>
                      )}
                      {p.isDefault && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/45 dark:text-amber-200">
                          <Star className="h-3 w-3" /> Default
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          p.isActive
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/45 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {p.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#1E3A8A] tabular-nums dark:text-blue-300">
                      ₹{p.priceInr} / {p.durationDays}d · {p.maxItems} SKUs · {p.searchBoostWeight}x Boost
                    </p>
                    {p.descriptionEn && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{p.descriptionEn}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={saving || index === 0}
                      onClick={() => void movePlan(index, -1)}
                      aria-label={`Move ${p.nameEn} up`}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving || index === plans.length - 1}
                      onClick={() => void movePlan(index, 1)}
                      aria-label={`Move ${p.nameEn} down`}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Dedicated bottom action row with zero clipping at 320px–360px */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                  {!p.isDefault && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void setDefaultPlan(p.id)}
                      className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 disabled:opacity-40"
                    >
                      Set Default
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void togglePlanActive(p.id)}
                    className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    {p.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditingForm(planToForm(p))}
                    aria-label={`Edit ${p.nameEn}`}
                    className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-blue-50/70 dark:bg-blue-950/40 px-2.5 text-xs font-semibold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-100"
                  >
                    <Edit3 className="h-3.5 w-3.5 shrink-0" />
                    <span>Edit</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Inline Add / Edit Plan Drawer */}
        {editingForm && (
          <form
            onSubmit={handleSavePlanForm}
            className="space-y-3 rounded-2xl border-2 border-[#1E3A8A]/25 dark:border-blue-700/55 bg-blue-50/35 dark:bg-blue-950/40 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
                {editingForm.isNew ? 'Create Subscription Plan' : `Edit Plan: ${editingForm.nameEn}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingForm(null)}
                aria-label="Close plan editor"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Plan Name (English) *
                <input
                  required
                  value={editingForm.nameEn}
                  onChange={(e) => setEditingForm({ ...editingForm, nameEn: e.target.value })}
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Plan Name (Kannada)
                <input
                  value={editingForm.nameKn}
                  onChange={(e) => setEditingForm({ ...editingForm, nameKn: e.target.value })}
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Price (INR) *
                <input
                  type="number"
                  min={0}
                  value={editingForm.priceInr}
                  onChange={(e) => setEditingForm({ ...editingForm, priceInr: e.target.value })}
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Duration (Days) *
                <input
                  type="number"
                  min={1}
                  value={editingForm.durationDays}
                  onChange={(e) => setEditingForm({ ...editingForm, durationDays: e.target.value })}
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Max Shelf Items / SKUs *
                <input
                  type="number"
                  min={1}
                  value={editingForm.maxItems}
                  onChange={(e) => setEditingForm({ ...editingForm, maxItems: e.target.value })}
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Search Boost Multiplier (e.g. 1, 2, 3) *
                <input
                  type="number"
                  min={1}
                  max={10}
                  step="0.5"
                  value={editingForm.searchBoostWeight}
                  onChange={(e) =>
                    setEditingForm({ ...editingForm, searchBoostWeight: e.target.value })
                  }
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 sm:col-span-2">
                Short Description
                <input
                  value={editingForm.descriptionEn}
                  onChange={(e) =>
                    setEditingForm({ ...editingForm, descriptionEn: e.target.value })
                  }
                  placeholder="Summary shown on Seller Plans page"
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 sm:col-span-2">
                Features / Highlights (one per line)
                <textarea
                  rows={3}
                  value={editingForm.featuresText}
                  onChange={(e) =>
                    setEditingForm({ ...editingForm, featuresText: e.target.value })
                  }
                  placeholder={'Up to 350 shelf SKUs\n2x customer search boost'}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-bold text-slate-800 dark:text-slate-200">
              <label className="flex min-h-10 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingForm.isActive}
                  onChange={(e) => setEditingForm({ ...editingForm, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A8A]"
                />
                <span>Active plan</span>
              </label>
              <label className="flex min-h-10 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingForm.isDefault}
                  onChange={(e) => setEditingForm({ ...editingForm, isDefault: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A8A]"
                />
                <span>Default plan for new stores</span>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingForm(null)}
                className="min-h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save Plan'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
      )}

      {/* Referral Rules Form */}
      {activeSectionTab === 'referrals' && (
      <form
        onSubmit={handleSaveReferralRule}
        className="space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-[#F59E0B]" />
            <div>
              <h2 className="text-base font-extrabold text-[#1E3A8A] dark:text-blue-300">
                Hardened Customer &amp; Store Referral Rules
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Server-computed coupons, dues credits &amp; plan days granted only on completed first order or store approval.
              </p>
            </div>
          </div>
          {referralStats && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold">
              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-300 tabular-nums">
                {referralStats.totalCount} Total
              </span>
              <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/45 px-2.5 py-1 text-emerald-800 dark:text-emerald-300 tabular-nums">
                {referralStats.creditedCount} Credited
              </span>
              <span className="rounded-full bg-rose-100 dark:bg-rose-900/45 px-2.5 py-1 text-rose-800 dark:text-rose-300 tabular-nums">
                {referralStats.blockedCount} Self-Blocked
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Customer Reward (₹)
            </label>
            <input
              type="number"
              min={0}
              value={customerReward}
              onChange={(e) => setCustomerReward(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Store Credit (₹)
            </label>
            <input
              type="number"
              min={0}
              value={storeReward}
              onChange={(e) => setStoreReward(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Plan Bonus (Days)
            </label>
            <input
              type="number"
              min={0}
              max={180}
              value={sellerPlanExtensionDays}
              onChange={(e) => setSellerPlanExtensionDays(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Min 1st Order (₹)
            </label>
            <input
              type="number"
              min={0}
              value={minOrderInr}
              onChange={(e) => setMinOrderInr(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Max Rewards / User
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={maxRewardsPerReferrer}
              onChange={(e) => setMaxRewardsPerReferrer(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm tabular-nums"
            />
          </div>
          <label className="flex min-h-[40px] cursor-pointer items-center gap-2 self-end rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 text-xs font-bold text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={referralActive}
              onChange={(e) => setReferralActive(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#1E3A8A]"
            />
            <span className="truncate">Program Active</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded-xl bg-[#F59E0B] px-5 py-2.5 text-xs font-extrabold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
        >
          Save Referral Rules
        </button>
      </form>
      )}

      {/* Platform Payment / Receiving UPI Details (for Seller Plans & Dues UTR Transfers) */}
      {activeSectionTab === 'upi' && (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const cleanUpi = platformUpiId.trim();
          if (cleanUpi && !/^[\w.-]+@[\w.-]+$/.test(cleanUpi)) {
            setError('Enter a valid receiving UPI ID (example: hylodirect@icici).');
            return;
          }
          setSavingPayment(true);
          setToast(null);
          setError(null);
          try {
            const payload = {
              ...(fullPlatformSettings || {}),
              payments: {
                upiId: cleanUpi,
                upiName: platformUpiName.trim(),
                qrImageUrl: platformQrUrl.trim(),
                bankNote: platformBankNote.trim(),
              },
            };
            const res = await apiFetch('/api/v1/admin/settings', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const data = (await res.json()) as {
              settings?: Record<string, unknown>;
              error?: string;
            };
            if (!res.ok) throw new Error(data.error || 'Could not save receiving UPI details.');
            if (data.settings) setFullPlatformSettings(data.settings);
            setToast('Platform receiving UPI & payment details saved.');
          } catch (saveErr) {
            setError(saveErr instanceof Error ? saveErr.message : 'Save failed.');
          } finally {
            setSavingPayment(false);
          }
        }}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/50 dark:text-blue-300">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#1E3A8A] dark:text-blue-300">
              Platform Payment / Receiving UPI
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Company UPI &amp; QR details shown to sellers paying for PRO/ULTRA plans or dues. Leave blank to fall back to server environment defaults.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="plat-upi-id" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Receiving UPI ID
            </label>
            <input
              id="plat-upi-id"
              value={platformUpiId}
              onChange={(e) => setPlatformUpiId(e.target.value)}
              placeholder="e.g. hylodirect@icici"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="plat-upi-name" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              UPI Display Name
            </label>
            <input
              id="plat-upi-name"
              value={platformUpiName}
              onChange={(e) => setPlatformUpiName(e.target.value)}
              placeholder="e.g. Bloomlite Technologies"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="plat-bank-note" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Bank / Transfer Note (optional)
            </label>
            <textarea
              id="plat-bank-note"
              rows={3}
              maxLength={300}
              value={platformBankNote}
              onChange={(e) => setPlatformBankNote(e.target.value)}
              placeholder="Optional instructions, e.g. Share 12-digit UTR after paying for plan activation."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
          {platformQrUrl ? (
            <img
              src={platformQrUrl}
              alt="Platform UPI QR preview"
              className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1 dark:border-slate-700"
            />
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-900">
              <QrCode className="h-6 w-6" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Payment QR Image (optional, Cloudinary WebP)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#1E3A8A]/30 bg-white px-3 text-xs font-medium text-[#1E3A8A] transition hover:bg-blue-50 dark:border-blue-700/60 dark:bg-slate-900 dark:text-blue-300">
                <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{uploadingQr ? 'Uploading...' : platformQrUrl ? 'Replace QR' : 'Upload QR'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={uploadingQr}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setUploadingQr(true);
                    setError(null);
                    try {
                      const fd = new FormData();
                      fd.append('file', file);
                      fd.append('folder', 'platform-payments');
                      const res = await apiFetch('/api/v1/media/upload', {
                        method: 'POST',
                        body: fd,
                      });
                      const json = (await res.json()) as { url?: string; error?: string };
                      if (!res.ok || !json.url) {
                        throw new Error(json.error || 'Could not upload QR image.');
                      }
                      setPlatformQrUrl(json.url);
                      setToast('QR uploaded — tap Save Receiving Details to persist.');
                    } catch (uploadErr) {
                      setError(uploadErr instanceof Error ? uploadErr.message : 'QR upload failed.');
                    } finally {
                      setUploadingQr(false);
                    }
                  }}
                />
              </label>
              {platformQrUrl && (
                <button
                  type="button"
                  onClick={() => setPlatformQrUrl('')}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 px-3 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-300"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingPayment || uploadingQr}
          className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-5 text-xs font-semibold text-white transition hover:bg-[#14295F] disabled:opacity-50 dark:bg-[#F59E0B] dark:text-slate-900"
        >
          <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{savingPayment ? 'Saving...' : 'Save Receiving Details'}</span>
        </button>
      </form>
      )}
    </div>
  );
}
