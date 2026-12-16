'use client';

import { useEffect, useState } from 'react';
import { Award, Share2, Sparkles, CheckCircle2 } from 'lucide-react';
import { listAdminData, upsertAdminData } from '@/lib/api/admin-client';
import { ReferralRuleConfig, SubscriptionPlan } from '@/types/growth';

export function PlansAndReferralsManager() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [customerReward, setCustomerReward] = useState('25');
  const [storeReward, setStoreReward] = useState('50');
  const [minOrderInr, setMinOrderInr] = useState('149');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadGrowthConfig = async () => {
    try {
      const [plans, rules] = await Promise.all([
        listAdminData<SubscriptionPlan>('subscription_plans'),
        listAdminData<ReferralRuleConfig & { id: string }>('referral_rules'),
      ]);

      setPlans(plans);

      const defaultRuleDoc = rules.find((rule) => rule.id === 'default');
      if (defaultRuleDoc) {
        const r = defaultRuleDoc;
        setCustomerReward(String(r.customerRewardInr ?? 25));
        setStoreReward(String(r.storeRewardInr ?? 50));
        setMinOrderInr(String(r.minOrderInr ?? 149));
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load growth settings.');
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadGrowthConfig);
  }, []);

  const seedDefaultPlans = async () => {
    setSaving(true);
    setToast(null);
    const now = new Date().toISOString();
    try {
      await upsertAdminData('subscription_plans', 'starter-free', {
        nameEn: 'Starter Free',
        nameKn: '\u0CB8\u0CCD\u0C9F\u0CBE\u0CB0\u0CCD\u0C9F\u0CB0\u0CCD \u0C89\u0C9A\u0CBF\u0CA4',
        priceInr: 0,
        durationDays: 365,
        maxItems: 50,
        searchBoostWeight: 1,
        isActive: true,
        updatedAt: now,
      });
      await upsertAdminData('subscription_plans', 'growth-pro', {
        nameEn: 'Shiggaon Growth Pro',
        nameKn: '\u0C97\u0CCD\u0CB0\u0CCB\u0CA4\u0CCD \u0CAA\u0CCD\u0CB0\u0CCB',
        priceInr: 199,
        durationDays: 30,
        maxItems: 350,
        searchBoostWeight: 2,
        isActive: true,
        updatedAt: now,
      });
      setToast('Seeded Starter Free & Shiggaon Growth Pro plans!');
      await loadGrowthConfig();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save subscription plans.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReferralRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setToast(null);
    try {
      await upsertAdminData('referral_rules', 'default', {
          customerRewardInr: Number(customerReward) || 0,
          storeRewardInr: Number(storeReward) || 0,
          minOrderInr: Number(minOrderInr) || 0,
          isActive: true,
          updatedAt: new Date().toISOString(),
        });
      setToast('Referral reward rules updated!');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save referral rules.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl bg-[#10B981]/10 p-3 text-xs font-bold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4" />
          {toast}
        </div>
      )}

      {/* Subscription Plans Card */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#1E3A8A]" />
            <div>
              <h2 className="text-base font-bold text-[#1E3A8A]">Store Subscription Plans</h2>
              <p className="text-xs text-slate-600">
                Controls shelf SKU caps (snapshotLimits) and search boost weight.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={seedDefaultPlans}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            Seed Default Plans
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {plans.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-slate-900">
                  {p.nameEn} ({p.nameKn})
                </p>
                <span className="rounded-full bg-[#1E3A8A]/10 px-2.5 py-0.5 text-xs font-extrabold text-[#1E3A8A]">
                  INR {p.priceInr} / {p.durationDays}d
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Max Shelf Items: <strong>{p.maxItems}</strong> â€¢ Search Boost:{' '}
                <strong>{p.searchBoostWeight}x</strong>
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Referral Rules Form */}
      <form
        onSubmit={handleSaveReferralRule}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
      >
        <div className="flex items-center gap-2">
          <Share2 className="h-5 w-5 text-[#F59E0B]" />
          <div>
            <h2 className="text-base font-bold text-[#1E3A8A]">Customer & Store Referral Rules</h2>
            <p className="text-xs text-slate-600">
              Rewards credit automatically when a referred user completes a qualifying first order.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Customer Referral Reward (INR)
            </label>
            <input
              type="number"
              min={0}
              value={customerReward}
              onChange={(e) => setCustomerReward(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Store Referral Reward (INR)
            </label>
            <input
              type="number"
              min={0}
              value={storeReward}
              onChange={(e) => setStoreReward(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Min First Order Value (INR)
            </label>
            <input
              type="number"
              min={0}
              value={minOrderInr}
              onChange={(e) => setMinOrderInr(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#F59E0B] px-5 py-2.5 text-xs font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
        >
          Save Referral Rules
        </button>
      </form>
    </div>
  );
}