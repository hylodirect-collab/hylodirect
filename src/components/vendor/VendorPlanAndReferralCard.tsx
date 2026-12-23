'use client';

import { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Copy, Share2, Sparkles, TrendingUp, Users, X } from 'lucide-react';
import { useLocale } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { formatStoreTimestamp } from '@/lib/store/pending-changes';
import { StoreProfile } from '@/types/catalog';
import { ActiveSubscriptionSnapshot, SubscriptionPlan } from '@/types/growth';

interface Props {
  store: StoreProfile;
  onRefresh: () => Promise<void>;
}

interface ReferralMeData {
  code: string;
  summary: {
    invitedCount: number;
    qualifiedCount: number;
    rewardsGranted: number;
    earnedInr: number;
    earnedPlanDays: number;
    duesCreditedInr: number;
  };
  rules: {
    isActive: boolean;
    customerRewardInr: number;
    storeRewardInr: number;
    sellerPlanExtensionDays: number;
    minOrderInr: number;
    maxRewardsPerReferrer: number;
  };
}

export function VendorPlanAndReferralCard({ store, onRefresh }: Props) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const isKn = locale === 'kn';

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [activeLimits, setActiveLimits] = useState<Partial<ActiveSubscriptionSnapshot> | null>(
    store.snapshotLimits || null
  );
  const [usedItemsCount, setUsedItemsCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmPlan, setConfirmPlan] = useState<SubscriptionPlan | null>(null);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [perkDismissed, setPerkDismissed] = useState(false);
  const [referralData, setReferralData] = useState<ReferralMeData | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setPerkDismissed(window.sessionStorage.getItem('hd_seller_perk_dismissed') === '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadPlansAndUsage = useCallback(async () => {
    setLoading(true);
    try {
      const [res, refRes] = await Promise.all([
        apiFetch('/api/v1/subscriptions/activate', { cache: 'no-store' }),
        apiFetch('/api/v1/referrals/me', { cache: 'no-store' }).catch(() => null),
      ]);
      const data = (await res.json()) as {
        plans?: SubscriptionPlan[];
        activeLimits?: Partial<ActiveSubscriptionSnapshot>;
        usedItemsCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load subscription plans.');
      setPlans(Array.isArray(data.plans) ? data.plans : []);
      if (data.activeLimits) setActiveLimits(data.activeLimits);
      if (typeof data.usedItemsCount === 'number') setUsedItemsCount(data.usedItemsCount);
      if (refRes?.ok) {
        const refJson = (await refRes.json().catch(() => null)) as ReferralMeData | null;
        if (refJson?.code) setReferralData(refJson);
      }
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load subscription plans.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlansAndUsage();
  }, [loadPlansAndUsage]);

  const executeActivatePlan = async (plan: SubscriptionPlan) => {
    setActivatingId(plan.id);
    setToast(null);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/subscriptions/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: plan.id }),
      });
      const result = (await res.json()) as {
        snapshotLimits?: ActiveSubscriptionSnapshot;
        error?: string;
      };
      if (!res.ok) throw new Error(result.error || 'Could not activate this plan.');
      if (result.snapshotLimits) setActiveLimits(result.snapshotLimits);
      setConfirmPlan(null);
      setToast(
        isKn
          ? `${plan.nameKn || plan.nameEn} ಯೋಜನೆ ಸಕ್ರಿಯವಾಗಿದೆ!`
          : `Plan updated to ${plan.nameEn}! Search boost & shelf limit are live.`
      );
      await onRefresh();
    } catch (activateError) {
      setError(
        activateError instanceof Error ? activateError.message : 'Could not activate this plan.'
      );
    } finally {
      setActivatingId(null);
    }
  };

  const activePlanId =
    activeLimits?.planId ||
    store.snapshotLimits?.planId ||
    store.subscriptionPlanId ||
    plans.find((p) => p.isDefault)?.id ||
    plans[0]?.id ||
    'starter-free';
  const activePlanName =
    activeLimits?.planNameEn ||
    store.snapshotLimits?.planNameEn ||
    plans.find((p) => p.id === activePlanId)?.nameEn ||
    'Starter Free';
  const maxItems = Number(activeLimits?.maxItems || store.snapshotLimits?.maxItems || 50);
  const searchBoost = Number(
    activeLimits?.searchBoostWeight || store.snapshotLimits?.searchBoostWeight || store.searchBoostWeight || 1
  );
  const usedCount = usedItemsCount ?? 0;
  const usagePct = maxItems > 0 ? Math.min(100, Math.round((usedCount / maxItems) * 100)) : 0;
  const formattedExpiry = formatStoreTimestamp(
    activeLimits?.expiresAt || store.snapshotLimits?.expiresAt,
    locale
  );

  const referralCode = referralData?.code || '';
  const shareUrl = referralCode
    ? typeof window !== 'undefined'
      ? `${window.location.origin}/${locale}/partner?ref=${encodeURIComponent(referralCode)}`
      : `/${locale}/partner?ref=${encodeURIComponent(referralCode)}`
    : '';

  const whatsappText = encodeURIComponent(
    `Join HyloDirect in Shiggaon using referral code ${referralCode}: ${shareUrl}`
  );

  return (
    <div className="space-y-3.5 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8">
      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Compact Dismissible Partner Perk Strip (so plans sit immediately above the fold) */}
      {!perkDismissed && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-amber-50/70 px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
            <p className="min-w-0 truncate font-bold text-slate-800">
              <span className="text-[#1E3A8A]">Partner Perk:</span> 0% extra promo fee for first 30 days on local upgrades
            </p>
          </div>
          <button
            type="button"
            aria-label="Dismiss partner perk"
            onClick={() => {
              setPerkDismissed(true);
              try {
                window.sessionStorage.setItem('hd_seller_perk_dismissed', '1');
              } catch {
                // ignore
              }
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Compact Active Plan Summary Bar */}
      <div className="space-y-2.5 rounded-2xl border border-[#1E3A8A]/20 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A] text-[#F59E0B]">
              <Award className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-sm font-extrabold text-slate-950">{activePlanName}</h2>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                  {isKn ? 'ಪ್ರಸ್ತುತ ಯೋಜನೆ' : 'Active'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {formattedExpiry
                  ? `${isKn ? 'ಮಾನ್ಯತೆ:' : 'Valid until'} ${formattedExpiry}`
                  : isKn
                    ? 'ಪ್ರಮಾಣಿತ ಅಂಗಡಿ ಯೋಜನೆ'
                    : 'Standard store tier'}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-2.5 py-1 text-xs font-extrabold text-[#1E3A8A]">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            {searchBoost}x Boost
          </span>
        </div>

        {/* Shelf Capacity Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700">
            <span>{isKn ? 'ಶೆಲ್ಫ್ ಉತ್ಪನ್ನ ಬಳಕೆ' : 'Shelf capacity used'}</span>
            <span className="tabular-nums text-[#1E3A8A]">
              {usedItemsCount !== null ? `${usedCount} / ${maxItems} items` : `Max ${maxItems} items`}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${
                usagePct >= 90 ? 'bg-amber-500' : 'bg-[#10B981]'
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Plan Comparison Cards */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="h-44 animate-pulse rounded-2xl bg-white" />
          <div className="h-44 animate-pulse rounded-2xl bg-white" />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {plans.map((p) => {
            const isCurrent = p.id === activePlanId;
            const features =
              Array.isArray(p.features) && p.features.length > 0
                ? p.features
                : [
                    `Up to ${p.maxItems} shelf items`,
                    `${p.searchBoostWeight}x local search boost`,
                    `${p.durationDays} days validity`,
                  ];

            return (
              <div
                key={p.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl border bg-white p-3.5 shadow-2xs ${
                  isCurrent
                    ? 'border-[#1E3A8A] ring-1 ring-[#1E3A8A]/25'
                    : 'border-slate-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-950">
                        {isKn ? p.nameKn || p.nameEn : p.nameEn}
                      </p>
                      <p className="mt-0.5 text-base font-extrabold text-[#1E3A8A] tabular-nums">
                        {p.priceInr === 0 ? 'FREE' : `₹${p.priceInr}`}{' '}
                        <span className="text-xs font-semibold text-slate-500">
                          / {p.durationDays}d
                        </span>
                      </p>
                    </div>
                    {isCurrent && (
                      <span className="shrink-0 rounded-full bg-[#1E3A8A] px-2.5 py-0.5 text-[11px] font-extrabold text-[#F59E0B]">
                        Current Plan
                      </span>
                    )}
                  </div>

                  {p.descriptionEn && (
                    <p className="text-xs text-slate-600">{p.descriptionEn}</p>
                  )}

                  <ul className="space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-700">
                    {features.map((feat) => (
                      <li key={feat} className="flex items-start gap-1.5">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={activatingId === p.id}
                  onClick={() => setConfirmPlan(p)}
                  className={`min-h-[44px] w-full rounded-xl px-4 text-xs font-extrabold transition disabled:opacity-50 ${
                    isCurrent
                      ? 'border border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] hover:bg-blue-100'
                      : 'bg-[#F59E0B] text-[#14295F] hover:bg-[#F59E0B]/90'
                  }`}
                >
                  {activatingId === p.id
                    ? 'Updating...'
                    : isCurrent
                      ? isKn
                        ? 'ಯೋಜನೆ ನವೀಕರಿಸಿ'
                        : 'Renew Plan'
                      : isKn
                        ? 'ಈ ಯೋಜನೆ ಆಯ್ಕೆಮಾಡಿ'
                        : p.priceInr > 0
                          ? `Upgrade to ${p.nameEn}`
                          : `Switch to ${p.nameEn}`}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* WhatsApp Referral Link Card (Clean clearance above 4-tab bottom dock) */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Share2 className="h-4.5 w-4.5 shrink-0 text-[#10B981]" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-[#1E3A8A]">
                {isKn ? 'WhatsApp ನಲ್ಲಿ ಗ್ರಾಹಕರು & ಅಂಗಡಿಗಳನ್ನು ಆಹ್ವಾನಿಸಿ' : 'Refer Customers & Stores on WhatsApp'}
              </h3>
              <p className="text-xs text-slate-600">
                {referralData?.rules
                  ? isKn
                    ? `ಪ್ರತಿ ಅರ್ಹ ಆರ್ಡರ್ / ಅಂಗಡಿ ಅನುಮೋದನೆಗೆ ₹${referralData.rules.storeRewardInr} ಬಾಕಿ ಕ್ರೆಡಿಟ್ + ${referralData.rules.sellerPlanExtensionDays} ದಿನಗಳ ಯೋಜನೆ ವಿಸ್ತರಣೆ.`
                    : `Earn INR ${referralData.rules.storeRewardInr} dues credit + ${referralData.rules.sellerPlanExtensionDays} plan days per qualifying referral.`
                  : 'Share your referral code so new shoppers and sellers get linked automatically.'}
              </p>
            </div>
          </div>
          {referralCode && (
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  void navigator.clipboard.writeText(referralCode).then(() => {
                    setCopiedCode(true);
                    window.setTimeout(() => setCopiedCode(false), 1800);
                  });
                }
              }}
              aria-label="Copy referral code"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 bg-blue-50/70 px-3 text-xs font-extrabold text-[#1E3A8A] hover:bg-blue-100"
            >
              <span className="font-mono">{referralCode}</span>
              {copiedCode ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>

        {/* Bounded Referral Status Summary */}
        {referralData && (
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-center text-xs">
            <div>
              <p className="font-semibold text-slate-500">{isKn ? 'ಆಹ್ವಾನಿತ' : 'Invited'}</p>
              <p className="mt-0.5 text-sm font-extrabold text-slate-950 tabular-nums">
                {referralData.summary.invitedCount}
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-500">{isKn ? 'ಅರ್ಹ' : 'Qualified'}</p>
              <p className="mt-0.5 text-sm font-extrabold text-emerald-700 tabular-nums">
                {referralData.summary.qualifiedCount}
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-500">{isKn ? 'ಗಳಿಸಿದ' : 'Earned'}</p>
              <p className="mt-0.5 text-sm font-extrabold text-[#1E3A8A] tabular-nums">
                {referralData.summary.earnedPlanDays > 0
                  ? `${referralData.summary.earnedPlanDays}d`
                  : `₹${referralData.summary.earnedInr}`}
              </p>
            </div>
          </div>
        )}

        {referralCode ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <input
                readOnly
                aria-label="Referral share URL"
                value={shareUrl}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-slate-700 sm:text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard.writeText(shareUrl).then(() => {
                      setCopiedUrl(true);
                      window.setTimeout(() => setCopiedUrl(false), 1800);
                    });
                  }
                }}
                aria-label="Copy referral link"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-[#1E3A8A] hover:bg-slate-50"
              >
                {copiedUrl ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            <a
              href={`https://wa.me/?text=${whatsappText}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-4 text-xs font-extrabold whitespace-nowrap text-white hover:bg-emerald-600"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Share on WhatsApp</span>
            </a>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Generating your unique store referral link…</span>
          </div>
        )}

        <p className="text-xs text-slate-500">
          {isKn
            ? 'ಮೊದಲ ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್ / ಅಂಗಡಿ ಅನುಮೋದನೆಯ ನಂತರ ಬಹುಮಾನ ಸಿಗುತ್ತದೆ · ಸ್ವಯಂ-ರೇಫರಲ್ ಅನುಮತಿಸಲಾಗುವುದಿಲ್ಲ.'
            : 'Reward credited after first completed order or store approval · Self-referral not eligible.'}
        </p>
      </div>

      <ConfirmModal
        open={Boolean(confirmPlan)}
        onClose={() => setConfirmPlan(null)}
        busy={Boolean(confirmPlan && activatingId === confirmPlan.id)}
        severity="info"
        title={
          confirmPlan?.id === activePlanId
            ? `Renew ${confirmPlan?.nameEn || 'plan'}?`
            : `Switch to ${confirmPlan?.nameEn || 'plan'}?`
        }
        entityName={
          confirmPlan
            ? `${confirmPlan.priceInr === 0 ? 'FREE' : `₹${confirmPlan.priceInr}`} / ${confirmPlan.durationDays} days`
            : undefined
        }
        description={
          confirmPlan
            ? `Your store shelf limit will update to ${confirmPlan.maxItems} items with ${confirmPlan.searchBoostWeight}x local search ranking boost.`
            : ''
        }
        confirmLabel={confirmPlan?.id === activePlanId ? 'Confirm Renewal' : 'Confirm Plan Change'}
        cancelLabel="Cancel"
        onConfirm={async () => {
          if (confirmPlan) {
            await executeActivatePlan(confirmPlan);
          }
        }}
      />
    </div>
  );
}
