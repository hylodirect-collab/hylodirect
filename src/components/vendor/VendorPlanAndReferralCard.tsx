'use client';

import { useCallback, useEffect, useState } from 'react';
import { Award, CalendarDays, CheckCircle2, Clock, Copy, Share2, Sparkles, TrendingUp, Users, Wallet, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloActionLoader } from '@/components/common/HyloLoaders';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { LaunchPartnerBanner } from '@/components/vendor/LaunchPartnerBanner';
import { SellerPaymentProofSheet } from '@/components/vendor/SellerPaymentProofSheet';
import { isLaunchPromoActive, type CanonicalConfigPlanKey } from '@/lib/config/globalConfigSchema';
import { formatInr } from '@/lib/format/currency';
import { formatStoreTimestamp } from '@/lib/store/pending-changes';
import { StoreProfile } from '@/types/catalog';
import { ActiveSubscriptionSnapshot, SubscriptionPlan } from '@/types/growth';

type ResolvedPlanLimits = Partial<ActiveSubscriptionSnapshot> & {
  durationDays?: number;
  isExpired?: boolean;
  inGracePeriod?: boolean;
};

function formatShortPlanDate(iso: string | undefined, locale: 'en' | 'kn'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(locale === 'kn' ? 'kn-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return d.toLocaleDateString();
  }
}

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
  const tPay = useTranslations('sellerPayments');
  const { config: publicConfig } = usePublicConfig();
  const globalCfg = publicConfig.globalConfig;
  const promoActive = globalCfg ? isLaunchPromoActive(globalCfg) : false;

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [activeLimits, setActiveLimits] = useState<ResolvedPlanLimits | null>(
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
  const [nowMs, setNowMs] = useState(0);
  const [paymentSheetState, setPaymentSheetState] = useState<{
    purpose: 'DUES' | 'PLAN';
    amount: number;
    planId?: string;
    planName?: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    queueMicrotask(() => {
      try {
        setPerkDismissed(window.sessionStorage.getItem('hd_seller_perk_dismissed') === '1');
      } catch {
        // ignore storage errors
      }
    });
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
      setNowMs(Date.now());
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load subscription plans.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPlansAndUsage();
    }, 0);
    return () => window.clearTimeout(id);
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
    'starter';
  const matchedActivePlan = plans.find((p) => p.id === activePlanId) || null;
  const activePlanName =
    (isKn ? matchedActivePlan?.nameKn || matchedActivePlan?.nameEn : matchedActivePlan?.nameEn) ||
    activeLimits?.planNameEn ||
    store.snapshotLimits?.planNameEn ||
    (isKn ? 'ಸ್ಟಾರ್ಟರ್' : 'Starter');
  // Single source of truth: read boost & shelf limit from live matched plan config first
  const maxItems = Number(
    matchedActivePlan?.maxItems || activeLimits?.maxItems || store.snapshotLimits?.maxItems || 50
  );
  const searchBoost = Number(
    matchedActivePlan?.searchBoostWeight ||
      activeLimits?.searchBoostWeight ||
      store.snapshotLimits?.searchBoostWeight ||
      store.searchBoostWeight ||
      1
  );
  const usedCount = usedItemsCount ?? 0;
  const usagePct = maxItems > 0 ? Math.min(100, Math.round((usedCount / maxItems) * 100)) : 0;

  const startsAtIso = activeLimits?.startsAt || store.snapshotLimits?.startsAt;
  const expiresAtIso = activeLimits?.expiresAt || store.snapshotLimits?.expiresAt;
  const activatedLabel = formatShortPlanDate(startsAtIso, locale);
  const expiryLabel = formatShortPlanDate(expiresAtIso, locale);
  const totalPlanDays = Math.max(
    1,
    Number(matchedActivePlan?.durationDays || activeLimits?.durationDays || 30)
  );
  const expiresMs = expiresAtIso ? Date.parse(expiresAtIso) : NaN;
  const startsMs = startsAtIso ? Date.parse(startsAtIso) : NaN;
  const daysLeft =
    nowMs > 0 && Number.isFinite(expiresMs)
      ? Math.max(0, Math.ceil((expiresMs - nowMs) / 86_400_000))
      : null;
  const inferredTotalDays =
    Number.isFinite(expiresMs) && Number.isFinite(startsMs) && expiresMs > startsMs
      ? Math.max(1, Math.round((expiresMs - startsMs) / 86_400_000))
      : totalPlanDays;
  const daysRemainingPct =
    daysLeft !== null
      ? Math.min(100, Math.max(0, Math.round((daysLeft / inferredTotalDays) * 100)))
      : 100;
  const inGrace = Boolean(activeLimits?.inGracePeriod);
  const isExpired = Boolean(activeLimits?.isExpired);
  const maxPaidPrice = plans.reduce((max, pl) => Math.max(max, Number(pl.priceInr || 0)), 0);
  const formattedExpiry = formatStoreTimestamp(expiresAtIso, locale);

  const referralCode = referralData?.code || '';
  const shareUrl = referralCode
    ? typeof window !== 'undefined'
      ? `${window.location.origin}/${locale}/vendor?ref=${encodeURIComponent(referralCode)}`
      : `/${locale}/vendor?ref=${encodeURIComponent(referralCode)}`
    : '';

  const whatsappText = encodeURIComponent(
    `Join HyloDirect in your town using referral code ${referralCode}: ${shareUrl}`
  );

  return (
    <div className="space-y-3.5 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8">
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

      {/* Compact Dismissible Partner Perk Strip (so plans sit immediately above the fold) */}
      {!perkDismissed && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-gradient-to-r from-amber-50 dark:from-amber-950/40 via-white dark:via-slate-900 to-amber-50/70 dark:to-amber-950/35 px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
            <p className="min-w-0 truncate font-bold text-slate-800 dark:text-slate-200">
              <span className="text-[#1E3A8A] dark:text-blue-300">Partner Perk:</span> 0% extra promo fee for first 30 days on local upgrades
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
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active Plan Card with Subtle Shimmer Sweep & Full Lifecycle Dates */}
      <div className="hd-plan-shimmer space-y-3 rounded-2xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-gradient-to-br from-white dark:from-slate-900 via-blue-50/40 dark:via-blue-950/35 to-amber-50/35 dark:to-amber-950/30 p-4 shadow-[0_10px_28px_-16px_rgba(30,58,138,0.4)]">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A] text-[#F59E0B] shadow-sm">
              <Award className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">{activePlanName}</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    isExpired
                      ? 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300'
                      : inGrace
                        ? 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                        : 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  {isExpired
                    ? isKn ? 'ಅವಧಿ ಮುಗಿದಿದೆ' : 'Expired'
                    : inGrace
                      ? isKn ? 'ಗ್ರೇಸ್ ಅವಧಿ' : 'Grace Period'
                      : isKn ? 'ಪ್ರಸ್ತುತ ಯೋಜನೆ' : 'Active'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {formattedExpiry
                  ? `${isKn ? 'ಮಾನ್ಯತೆ:' : 'Valid until'} ${expiryLabel}`
                  : isKn
                    ? 'ಪ್ರಮಾಣಿತ ಅಂಗಡಿ ಯೋಜನೆ'
                    : 'Standard store tier'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="inline-flex items-center gap-1 rounded-xl bg-[#1E3A8A] px-2.5 py-1 text-[11px] font-extrabold text-[#F59E0B]">
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
              {searchBoost}x Boost
            </span>
            {daysLeft !== null && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                  daysLeft <= 7
                    ? 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                {daysLeft === 0
                  ? isKn ? 'ಇಂದು ಮುಕ್ತಾಯ' : 'Expires today'
                  : `${daysLeft} ${isKn ? 'ದಿನಗಳು ಬಾಕಿ' : daysLeft === 1 ? 'day left' : 'days left'}`}
              </span>
            )}
          </div>
        </div>

        {/* Activated On / Expires On Metadata Strip */}
        {(startsAtIso || expiresAtIso) && (
          <div className="relative z-10 space-y-1.5 rounded-xl border border-[#1E3A8A]/10 bg-white/85 dark:bg-slate-900/85 p-2.5">
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="min-w-0">
                <p className="flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400">
                  <CalendarDays className="h-3 w-3 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                  <span>{isKn ? 'ಸಕ್ರಿಯಗೊಂಡ ದಿನಾಂಕ' : 'Activated On'}</span>
                </p>
                <p className="mt-0.5 truncate font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {activatedLabel}
                </p>
              </div>
              <div className="min-w-0 text-right">
                <p className="font-semibold text-slate-500 dark:text-slate-400">
                  {isKn ? 'ಮುಕ್ತಾಯ ದಿನಾಂಕ' : 'Expires On'}
                </p>
                <p className="mt-0.5 truncate font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {expiryLabel}
                </p>
              </div>
            </div>
            {daysLeft !== null && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    daysLeft <= 7 ? 'bg-[#F59E0B]' : 'bg-[#1E3A8A]'
                  }`}
                  style={{ width: `${Math.max(4, daysRemainingPct)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Shelf Capacity Progress Bar */}
        <div className="relative z-10 space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
            <span>{isKn ? 'ಶೆಲ್ಫ್ ಉತ್ಪನ್ನ ಬಳಕೆ' : 'Shelf capacity used'}</span>
            <span className="tabular-nums text-[#1E3A8A] dark:text-blue-300">
              {usedItemsCount !== null ? `${usedCount} / ${maxItems} items` : `Max ${maxItems} items`}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/90 dark:bg-slate-900/90 ring-1 ring-slate-200/70 dark:ring-slate-700">
            <div
              className={`h-full rounded-full transition-all ${
                usagePct >= 90 ? 'bg-amber-500' : 'bg-[#10B981]'
              }`}
              style={{ width: `${Math.max(usagePct > 0 ? 4 : 0, usagePct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Platform Dues & Direct UPI UTR Submission Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
              {tPay('purposeDues')}: {formatInr(Number(store.duesBalance || 0))}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {store.isPausedForDues
                ? isKn
                  ? 'ಬಾಕಿ ಮಿತಿ ಮೀರಿದೆ — ಪಾವತಿ ಪುರಾವೆ ಸಲ್ಲಿಸಿ'
                  : 'Paused for dues — pay via UPI and submit 12-digit UTR'
                : tPay('submitUtr')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            setPaymentSheetState({
              purpose: 'DUES',
              amount: Math.max(100, Math.round(Number(store.duesBalance || 0))),
            })
          }
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#10B981] px-4 text-xs font-extrabold text-white hover:bg-[#059669]"
        >
          <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{tPay('payHyloViaUpi')}</span>
        </button>
      </div>

      {/* Launch Partner Promo Banner */}
      {store.cityId && <LaunchPartnerBanner townId={store.cityId} />}

      {/* Plan Comparison Cards with Progressive Budget-Scaled Glow */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="h-44 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
          <div className="h-44 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2">
          {plans
            .filter((p) => {
              const key = String(p.id || '').toLowerCase() as CanonicalConfigPlanKey;
              const cfgPlan = globalCfg?.plans?.[key];
              return cfgPlan ? cfgPlan.visible !== false : true;
            })
            .map((p) => {
            const planKey = String(p.id || '').toLowerCase() as CanonicalConfigPlanKey;
            const cfgPlan = globalCfg?.plans?.[planKey];
            const isPurchasable = cfgPlan ? cfgPlan.purchasable !== false : true;
            const isFreeOnLaunch = Boolean(cfgPlan?.freeOnLaunch && promoActive);
            const isCurrent = p.id === activePlanId;
            const price = Number(cfgPlan?.priceInr ?? p.priceInr ?? 0);
            const isFreeTier = price <= 0;
            const isPremiumTier = !isFreeTier && maxPaidPrice > 0 && price >= maxPaidPrice;
            const isMidTier = !isFreeTier && !isPremiumTier;
            const features =
              Array.isArray(p.features) && p.features.length > 0
                ? p.features
                : [
                    `Up to ${p.maxItems} shelf items`,
                    `${p.searchBoostWeight}x local search boost`,
                    `${p.durationDays} days validity`,
                  ];

            const tierGlowCls = isFreeTier
              ? 'border-line'
              : isPremiumTier
                ? 'border-accent/60 bg-accent-surface/35'
                : 'border-brand/35 bg-info-surface/35';

            return (
              <div
                key={p.id}
                className={`relative flex flex-col justify-between gap-3 rounded-2xl border bg-white dark:bg-slate-900 p-4 transition ${tierGlowCls} ${
                  isCurrent ? 'ring-2 ring-[#1E3A8A]/30' : ''
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                        {isKn ? p.nameKn || p.nameEn : p.nameEn}
                      </p>
                      <p className="mt-0.5 text-lg font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                        {isFreeTier ? 'FREE' : `₹${price}`}{' '}
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          / {p.durationDays}d
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {isFreeOnLaunch && (
                        <span className="rounded-full bg-accent-surface px-2.5 py-0.5 text-xs font-extrabold leading-[1.4] text-accent-ink">
                          {isKn ? 'ಪ್ರಾರಂಭದಲ್ಲಿ ಉಚಿತ' : 'Free on Launch'}
                        </span>
                      )}
                      {!isPurchasable && (
                        <span className="rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-extrabold leading-[1.4] text-muted">
                          {isKn ? 'ಶೀಘ್ರದಲ್ಲಿ' : 'Coming Soon'}
                        </span>
                      )}
                      {isCurrent && (
                        <span className="rounded-full bg-[#1E3A8A] px-2.5 py-0.5 text-[10px] font-extrabold text-[#F59E0B]">
                          Current Plan
                        </span>
                      )}
                      {!isCurrent && isPremiumTier && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#1E3A8A] to-indigo-700 px-2.5 py-0.5 text-[10px] font-extrabold text-[#F59E0B] shadow-2xs">
                          <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                          Best Value
                        </span>
                      )}
                      {!isCurrent && isMidTier && (
                        <span className="rounded-full bg-amber-100 dark:bg-amber-900/45 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:text-amber-200">
                          Popular
                        </span>
                      )}
                    </div>
                  </div>

                  {p.descriptionEn && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">{p.descriptionEn}</p>
                  )}

                  <ul className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-2 text-xs text-slate-700 dark:text-slate-300">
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
                  disabled={activatingId === p.id || !isPurchasable}
                  onClick={() => setConfirmPlan(p)}
                  className={`min-h-[44px] w-full rounded-xl px-4 text-xs font-extrabold transition disabled:opacity-50 ${
                    isCurrent
                      ? 'border border-[#1E3A8A] dark:border-blue-400 bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-100'
                      : isPremiumTier
                        ? 'bg-gradient-to-r from-[#1E3A8A] to-indigo-800 text-[#F59E0B] shadow-md hover:brightness-105'
                        : isMidTier
                          ? 'bg-[#F59E0B] text-[#14295F] shadow-sm hover:bg-[#F59E0B]/90'
                          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {!isPurchasable
                    ? isKn
                      ? 'ಶೀಘ್ರದಲ್ಲಿ'
                      : 'Coming Soon'
                    : activatingId === p.id
                      ? 'Updating...'
                      : isCurrent
                        ? isKn
                          ? 'ಯೋಜನೆ ನವೀಕರಿಸಿ'
                          : 'Renew Plan'
                        : isFreeOnLaunch
                          ? isKn
                            ? 'ಉಚಿತವಾಗಿ ಪ್ರಾರಂಭಿಸಿ'
                            : 'Start Free on Launch'
                          : isKn
                            ? 'ಈ ಯೋಜನೆ ಆಯ್ಕೆಮಾಡಿ'
                            : price > 0
                              ? `Upgrade to ${p.nameEn}`
                              : `Switch to ${p.nameEn}`}
                </button>
                {price > 0 && isPurchasable && !isFreeOnLaunch && (
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentSheetState({
                        purpose: 'PLAN',
                        amount: price,
                        planId: p.id,
                        planName: isKn ? p.nameKn || p.nameEn : p.nameEn,
                      })
                    }
                    className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#10B981]/40 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 text-xs font-extrabold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/70"
                  >
                    <Wallet className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
                    <span className="truncate">{tPay('payHyloViaUpi')}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* WhatsApp Referral Link Card (Clean clearance above 4-tab bottom dock) */}
      <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Share2 className="h-4.5 w-4.5 shrink-0 text-[#10B981]" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
                {isKn ? 'WhatsApp ನಲ್ಲಿ ಗ್ರಾಹಕರು & ಅಂಗಡಿಗಳನ್ನು ಆಹ್ವಾನಿಸಿ' : 'Refer Customers & Stores on WhatsApp'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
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
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-blue-50/70 dark:bg-blue-950/40 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-100"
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
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/75 p-2.5 text-center text-xs">
            <div>
              <p className="font-semibold text-slate-500 dark:text-slate-400">{isKn ? 'ಆಹ್ವಾನಿತ' : 'Invited'}</p>
              <p className="mt-0.5 text-sm font-extrabold text-slate-950 dark:text-slate-50 tabular-nums">
                {referralData.summary.invitedCount}
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-500 dark:text-slate-400">{isKn ? 'ಅರ್ಹ' : 'Qualified'}</p>
              <p className="mt-0.5 text-sm font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {referralData.summary.qualifiedCount}
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-500 dark:text-slate-400">{isKn ? 'ಗಳಿಸಿದ' : 'Earned'}</p>
              <p className="mt-0.5 text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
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
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-base text-slate-700 dark:text-slate-300 sm:text-xs"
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
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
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
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Generating your unique store referral link…</span>
          </div>
        )}

        <p className="text-xs text-slate-500 dark:text-slate-400">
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
      <HyloActionLoader
        open={Boolean(activatingId)}
        message={isKn ? 'ನಿಮ್ಮ ಯೋಜನೆಯನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲಾಗುತ್ತಿದೆ...' : 'Updating your store plan...'}
        submessage={isKn ? 'ಶೆಲ್ಫ್ ಮಿತಿ ಮತ್ತು ಹುಡುಕಾಟ ಬೂಸ್ಟ್ ಸಿಂಕ್ ಆಗುತ್ತಿದೆ.' : 'Syncing shelf capacity & search boost.'}
      />
      <SellerPaymentProofSheet
        open={Boolean(paymentSheetState)}
        onClose={() => setPaymentSheetState(null)}
        storeId={store.id}
        defaultPurpose={paymentSheetState?.purpose || 'DUES'}
        defaultAmount={paymentSheetState?.amount || 0}
        planId={paymentSheetState?.planId}
        planName={paymentSheetState?.planName}
        duesBalance={Number(store.duesBalance || 0)}
        onSubmitted={async () => {
          await loadPlansAndUsage();
          await onRefresh();
        }}
      />
    </div>
  );
}
