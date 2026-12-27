import 'server-only';

import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS } from '@/lib/cache/firestore-cache.server';
import type { ActiveSubscriptionSnapshot, SubscriptionPlan } from '@/types/growth';

export const PLANS_CONFIG_COLLECTION = 'platform_config';
export const PLANS_CONFIG_DOC_ID = 'plans';

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'starter-free',
    nameEn: 'Starter Free',
    nameKn: 'ಸ್ಟಾರ್ಟರ್ ಉಚಿತ',
    priceInr: 0,
    durationDays: 365,
    maxItems: 50,
    searchBoostWeight: 1,
    descriptionEn: 'Launch your Shiggaon store with essential catalogue & UPI checkout.',
    features: [
      'Up to 50 shelf SKUs',
      '1x standard directory visibility',
      'Direct pay-after-acceptance UPI',
    ],
    displayOrder: 1,
    isDefault: true,
    isActive: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'growth-pro',
    nameEn: 'Shiggaon Growth Pro',
    nameKn: 'ಗ್ರೋತ್ ಪ್ರೋ',
    priceInr: 399,
    durationDays: 30,
    maxItems: 350,
    searchBoostWeight: 2,
    descriptionEn: 'Expand catalogue capacity & boost store ranking in local search.',
    features: [
      'Up to 350 shelf SKUs',
      '2x customer search & directory boost',
      'WhatsApp offer posters & repeat alerts',
    ],
    displayOrder: 2,
    isDefault: false,
    isActive: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'ultra',
    nameEn: 'Shiggaon Ultra',
    nameKn: 'ಅಲ್ಟ್ರಾ',
    priceInr: 599,
    durationDays: 30,
    maxItems: 1000,
    searchBoostWeight: 3,
    descriptionEn: 'Top local spotlight visibility and priority onboarding for power sellers.',
    features: [
      'Up to 1000 shelf SKUs',
      'Top spotlight placement slots',
      'Priority onboarding support',
    ],
    displayOrder: 3,
    isDefault: false,
    isActive: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function sanitizeSubscriptionPlan(
  raw: unknown,
  fallbackIndex = 0
): SubscriptionPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const rawId = typeof r.id === 'string' ? r.id.trim() : '';
  const safeId = rawId
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 64);
  if (!safeId) return null;

  const nameEn = String(r.nameEn || safeId).trim().slice(0, 80);
  const nameKn = String(r.nameKn || nameEn).trim().slice(0, 80);
  const priceInr = Math.max(0, Math.min(99999, Math.round(Number(r.priceInr ?? 0) || 0)));
  const durationDays = Math.max(1, Math.min(3650, Math.round(Number(r.durationDays ?? 30) || 30)));
  const maxItems = Math.max(1, Math.min(10000, Math.round(Number(r.maxItems ?? 50) || 50)));
  const rawBoost = Number(r.searchBoostWeight ?? 1);
  const searchBoostWeight = Number.isFinite(rawBoost)
    ? Math.max(1, Math.min(10, Math.round(rawBoost * 10) / 10))
    : 1;
  const descriptionEn =
    typeof r.descriptionEn === 'string' ? r.descriptionEn.trim().slice(0, 180) : '';
  const features = Array.isArray(r.features)
    ? r.features
        .filter((f): f is string => typeof f === 'string' && Boolean(f.trim()))
        .map((f) => f.trim().slice(0, 120))
        .slice(0, 8)
    : [];
  const displayOrder = Number.isFinite(Number(r.displayOrder))
    ? Math.max(0, Math.min(999, Math.round(Number(r.displayOrder))))
    : fallbackIndex + 1;

  return {
    id: safeId,
    nameEn,
    nameKn,
    priceInr,
    durationDays,
    maxItems,
    searchBoostWeight,
    ...(descriptionEn ? { descriptionEn } : {}),
    ...(features.length > 0 ? { features } : {}),
    displayOrder,
    isDefault: Boolean(r.isDefault),
    isActive: r.isActive !== false,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : new Date().toISOString(),
  };
}

export function normalizePlanList(rawPlans: unknown): SubscriptionPlan[] {
  const arr = Array.isArray(rawPlans) ? rawPlans : [];
  const seen = new Set<string>();
  const cleaned: SubscriptionPlan[] = [];
  arr.forEach((item, idx) => {
    const sanitized = sanitizeSubscriptionPlan(item, idx);
    if (!sanitized || seen.has(sanitized.id)) return;
    seen.add(sanitized.id);
    cleaned.push(sanitized);
  });

  if (cleaned.length === 0) {
    return DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p }));
  }

  // Sort by displayOrder, then priceInr
  cleaned.sort(
    (a, b) =>
      Number(a.displayOrder ?? 999) - Number(b.displayOrder ?? 999) ||
      a.priceInr - b.priceInr
  );

  // Ensure exactly one active plan is marked default when active plans exist
  const activePlans = cleaned.filter((p) => p.isActive);
  if (activePlans.length > 0 && !activePlans.some((p) => p.isDefault)) {
    const firstActiveId = activePlans[0].id;
    return cleaned.map((p) => ({ ...p, isDefault: p.id === firstActiveId }));
  }
  let foundDefault = false;
  return cleaned.map((p) => {
    if (p.isDefault && p.isActive && !foundDefault) {
      foundDefault = true;
      return p;
    }
    return { ...p, isDefault: false };
  });
}

const getCachedAllPlansInternal = unstable_cache(
  async (): Promise<SubscriptionPlan[]> => {
    const configSnap = await adminDb
      .collection(PLANS_CONFIG_COLLECTION)
      .doc(PLANS_CONFIG_DOC_ID)
      .get();

    if (configSnap.exists) {
      const data = configSnap.data();
      if (Array.isArray(data?.plans) && data.plans.length > 0) {
        return normalizePlanList(data.plans);
      }
    }

    // Backwards-compatible fallback to legacy subscription_plans collection (bounded)
    const legacySnap = await adminDb.collection('subscription_plans').limit(30).get();
    if (!legacySnap.empty) {
      return normalizePlanList(
        legacySnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      );
    }

    return DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p }));
  },
  ['hylo-cached-subscription-plans-v1'],
  {
    tags: [CACHE_TAGS.PLANS, CACHE_TAGS.SETTINGS],
    revalidate: 300,
  }
);

export async function getCachedSubscriptionPlans(
  includeInactive = false
): Promise<SubscriptionPlan[]> {
  const all = await getCachedAllPlansInternal();
  if (includeInactive) return all;
  const active = all.filter((p) => p.isActive !== false);
  return active.length > 0 ? active : DEFAULT_SUBSCRIPTION_PLANS;
}

export async function getDefaultSubscriptionPlan(): Promise<SubscriptionPlan> {
  const active = await getCachedSubscriptionPlans(false);
  return active.find((p) => p.isDefault) || active[0] || DEFAULT_SUBSCRIPTION_PLANS[0];
}

export async function resolveStorePlanLimits(store: {
  subscriptionPlanId?: unknown;
  snapshotLimits?: Partial<ActiveSubscriptionSnapshot> | null;
  searchBoostWeight?: unknown;
}): Promise<{
  planId: string;
  planNameEn: string;
  maxItems: number;
  searchBoostWeight: number;
  durationDays: number;
  startsAt?: string;
  expiresAt?: string;
  graceUntil?: string;
  isExpired: boolean;
  inGracePeriod: boolean;
}> {
  const plans = await getCachedSubscriptionPlans(true);
  const defaultPlan =
    plans.find((p) => p.isActive && p.isDefault) || plans[0] || DEFAULT_SUBSCRIPTION_PLANS[0];

  const snapshot = store.snapshotLimits;
  const snapPlanId = typeof snapshot?.planId === 'string' ? snapshot.planId.trim() : '';
  const storePlanId = typeof store.subscriptionPlanId === 'string' ? store.subscriptionPlanId.trim() : '';
  const matchedPlan = plans.find((p) => p.id === (snapPlanId || storePlanId)) || null;
  const effectivePlan = matchedPlan || defaultPlan;

  const startsAt =
    typeof snapshot?.startsAt === 'string' && snapshot.startsAt.trim()
      ? snapshot.startsAt.trim()
      : undefined;
  const expiresAt =
    typeof snapshot?.expiresAt === 'string' && snapshot.expiresAt.trim()
      ? snapshot.expiresAt.trim()
      : undefined;
  const graceUntil =
    typeof snapshot?.graceUntil === 'string' && snapshot.graceUntil.trim()
      ? snapshot.graceUntil.trim()
      : undefined;

  const nowMs = Date.now();
  const expiresMs = expiresAt ? Date.parse(expiresAt) : NaN;
  const graceMs = graceUntil ? Date.parse(graceUntil) : NaN;
  const isPaidPlan = Number(effectivePlan.priceInr || 0) > 0;
  const pastExpiry = isPaidPlan && Number.isFinite(expiresMs) && expiresMs <= nowMs;
  const pastGrace =
    isPaidPlan &&
    ((Number.isFinite(graceMs) && graceMs <= nowMs) ||
      (!Number.isFinite(graceMs) && pastExpiry));
  const inGracePeriod = Boolean(pastExpiry && !pastGrace);
  const isExpired = Boolean(pastGrace);

  // Single source of truth:
  // If expired past grace period -> fall back to Admin default plan limits/boost.
  // Otherwise, prefer the matched live plan config so Admin edits (e.g., 2x boost, shelf cap)
  // never drift out of sync with stale store snapshots.
  const sourcePlan = isExpired ? defaultPlan : effectivePlan;
  const resolvedMax = matchedPlan
    ? sourcePlan.maxItems
    : Number.isFinite(Number(snapshot?.maxItems)) && Number(snapshot?.maxItems) > 0
      ? Number(snapshot?.maxItems)
      : sourcePlan.maxItems;
  const resolvedBoost = matchedPlan
    ? sourcePlan.searchBoostWeight
    : Number.isFinite(Number(snapshot?.searchBoostWeight)) && Number(snapshot?.searchBoostWeight) >= 1
      ? Number(snapshot?.searchBoostWeight)
      : Number.isFinite(Number(store.searchBoostWeight)) && Number(store.searchBoostWeight) >= 1
        ? Number(store.searchBoostWeight)
        : sourcePlan.searchBoostWeight;

  return {
    planId: isExpired ? defaultPlan.id : snapPlanId || storePlanId || effectivePlan.id,
    planNameEn: isExpired
      ? defaultPlan.nameEn
      : effectivePlan.nameEn ||
        (typeof snapshot?.planNameEn === 'string' && snapshot.planNameEn.trim()) ||
        defaultPlan.nameEn,
    maxItems: Math.max(1, resolvedMax),
    searchBoostWeight: Math.max(1, resolvedBoost),
    durationDays: Math.max(1, Number(sourcePlan.durationDays || 30)),
    ...(startsAt ? { startsAt } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(graceUntil ? { graceUntil } : {}),
    isExpired,
    inGracePeriod,
  };
}
