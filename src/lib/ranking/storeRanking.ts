import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { resolveEffectivePlan } from '@/lib/plans/entitlements';
import type { StoreAcceptanceStats } from '@/types/catalog';
import type { UserProfile } from '@/types/domain';
import type { PublicStoreSummary } from '@/types/inventory';
import type { PlanBoostConfig, UserRankingSignals } from './types';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LAZY_DECAY_BASE = 0.9;

const WEIGHT_ACTIVE_CART_STORE = 35;
const WEIGHT_PAST_ORDERED_STORE = 25;
const WEIGHT_CATEGORY_AFFINITY = 20;
const WEIGHT_STORE_RELIABILITY = 20;

export type StoreRankingUserProfile =
  | Pick<UserProfile, 'uid' | 'categoryAffinity' | 'affinityUpdatedAt'>
  | UserRankingSignals
  | null
  | undefined;

export interface RankStoresForUserOptions {
  cityId: string;
  activeCartStoreId?: string | null;
  pastOrderedStoreIds?: readonly string[] | null;
  storeCategoryMap?: Record<string, readonly string[]> | null;
  planBoostConfig?: PlanBoostConfig | null;
  nowMs?: number;
}

export interface StoreRankingScoreDetails {
  isOpen: boolean;
  score: number;
  acceptanceRate: number;
  searchBoostWeight: number;
  stableHash: number;
  breakdown: {
    activeCartBoost: number;
    pastOrderBoost: number;
    affinityOverlapBoost: number;
    reliabilityScore: number;
    planBoost?: number;
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function sanitizeCityId(cityId: string | null | undefined): string {
  const clean = typeof cityId === 'string' ? cityId.trim().toLowerCase() : '';
  if (!clean || clean.includes('/') || clean.length > 80) return '';
  return clean;
}

function stableStoreHash(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function computeLazyDecayFactor(
  updatedAt: string | number | null | undefined,
  nowMs: number
): number {
  if (updatedAt === null || updatedAt === undefined || updatedAt === '') return 1;
  const tsMs = typeof updatedAt === 'number' ? updatedAt : Date.parse(String(updatedAt));
  if (!Number.isFinite(tsMs) || tsMs <= 0) return 1;
  const elapsedMs = Math.max(0, nowMs - tsMs);
  return Math.pow(LAZY_DECAY_BASE, elapsedMs / WEEK_MS);
}

function resolveStoreAcceptanceRate(store: {
  storeAcceptanceRate?: number;
  acceptanceStats?: StoreAcceptanceStats;
}): number {
  if (
    typeof store.storeAcceptanceRate === 'number' &&
    Number.isFinite(store.storeAcceptanceRate)
  ) {
    return clamp01(store.storeAcceptanceRate);
  }
  const stats = store.acceptanceStats;
  if (stats && typeof stats === 'object') {
    if (typeof stats.acceptanceRate === 'number' && Number.isFinite(stats.acceptanceRate)) {
      return clamp01(stats.acceptanceRate);
    }
    const accepted = Math.max(0, Number(stats.acceptedCount || 0));
    const rejected = Math.max(0, Number(stats.rejectedCount || 0));
    const expired = Math.max(0, Number(stats.expiredCount || 0));
    const total = Math.max(accepted + rejected + expired, Math.max(0, Number(stats.totalEvaluated || 0)));
    if (total > 0) {
      return clamp01(accepted / total);
    }
  }
  return 1.0;
}

function isStoreEligibleForList(store: PublicStoreSummary, cleanCityId: string): boolean {
  if (!store || typeof store.id !== 'string' || !store.id) return false;
  if (store.isDeleted === true) return false;
  if (store.isActive === false) return false;
  if (store.isApproved === false) return false;
  if (cleanCityId && store.cityId && sanitizeCityId(store.cityId) !== cleanCityId) {
    return false;
  }
  return true;
}

function computeDecayedCategoryAffinity(
  userProfile: NonNullable<StoreRankingUserProfile>,
  nowMs: number
): { map: Map<string, number>; total: number } {
  const map = new Map<string, number>();
  let total = 0;
  const raw = userProfile.categoryAffinity;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { map, total: 0 };
  }

  const decay = computeLazyDecayFactor(userProfile.affinityUpdatedAt, nowMs);
  for (const [catId, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    const cleanCat = catId.trim().toLowerCase();
    if (!cleanCat) continue;
    const score =
      typeof rawVal === 'number'
        ? rawVal
        : rawVal &&
            typeof rawVal === 'object' &&
            typeof (rawVal as { score?: unknown }).score === 'number'
          ? (rawVal as { score: number }).score
          : 0;
    if (!Number.isFinite(score) || score <= 0) continue;
    const decayed = score * decay;
    if (decayed > 0) {
      map.set(cleanCat, decayed);
      total += decayed;
    }
  }
  return { map, total };
}

function collectStoreCategories(
  store: PublicStoreSummary,
  storeCategoryMap?: Record<string, readonly string[]> | null
): Set<string> {
  const cats = new Set<string>();
  const mapped = storeCategoryMap?.[store.id];
  if (Array.isArray(mapped)) {
    for (const c of mapped) {
      if (typeof c === 'string' && c.trim()) cats.add(c.trim().toLowerCase());
    }
  }
  if (Array.isArray(store.topCategoryIds)) {
    for (const c of store.topCategoryIds) {
      if (typeof c === 'string' && c.trim()) cats.add(c.trim().toLowerCase());
    }
  }
  if (typeof store.storeCategory === 'string' && store.storeCategory.trim()) {
    cats.add(store.storeCategory.trim().toLowerCase());
  }
  return cats;
}

function resolveBoundedPlanBoost(
  store: PublicStoreSummary,
  planBoostConfig: PlanBoostConfig | null | undefined,
  nowMs: number
): number {
  if (!planBoostConfig || planBoostConfig.enabled !== true) return 0;
  const storeRec = store as unknown as {
    planTier?: string;
    subscriptionPlanId?: string;
    planOverride?: string | null;
    planOverrideUntil?: string | number | null;
    foundingSeller?: boolean;
    searchBoostWeight?: number;
  };
  let tier = resolveEffectivePlan(storeRec, nowMs);
  // Fallback strictly when public summary only carries searchBoostWeight
  if (
    tier === 'STARTER' &&
    !storeRec.planTier &&
    !storeRec.subscriptionPlanId &&
    !storeRec.planOverride &&
    typeof storeRec.searchBoostWeight === 'number'
  ) {
    if (storeRec.searchBoostWeight >= 3) tier = 'POWER';
    else if (storeRec.searchBoostWeight >= 2) tier = 'GROWTH';
  }
  if (tier === 'POWER') {
    const raw = Number(planBoostConfig.powerBoost);
    return Number.isFinite(raw) ? Math.min(15, Math.max(0, raw)) : 0;
  }
  if (tier === 'GROWTH') {
    const raw = Number(planBoostConfig.growthBoost);
    return Number.isFinite(raw) ? Math.min(10, Math.max(0, raw)) : 0;
  }
  return 0;
}

export function evaluateStoreScoreForUser(
  store: PublicStoreSummary,
  userProfile: StoreRankingUserProfile,
  options: RankStoresForUserOptions,
  precomputedAffinity?: { map: Map<string, number>; total: number }
): StoreRankingScoreDetails {
  const nowMs = options.nowMs ?? Date.now();
  const isOpen = evaluateStoreAvailability(
    {
      isOpen: store.isOpen,
      closedNote: store.closedNote,
      isPausedForDues: store.isPausedForDues,
      isApproved: store.isApproved ?? true,
      schedule: store.schedule ?? null,
      manualOverride: store.manualOverride ?? null,
    },
    'en',
    new Date(nowMs)
  ).isOpen;

  const acceptanceRate = resolveStoreAcceptanceRate(store);
  const searchBoostWeight = Number.isFinite(Number(store.searchBoostWeight))
    ? Number(store.searchBoostWeight)
    : 1;
  const planBoost = isOpen
    ? resolveBoundedPlanBoost(store, options.planBoostConfig, nowMs)
    : 0;
  const stableHash = stableStoreHash(store.id);

  // Guest path: zero personalization signals; deterministic reliability + optional bounded plan boost + ID order
  if (!userProfile) {
    const baseReliability = Math.round(acceptanceRate * 100 * 10_000) / 10_000;
    const guestScore =
      planBoost > 0
        ? Math.min(100, Math.round((baseReliability * 0.85 + planBoost) * 10_000) / 10_000)
        : baseReliability;
    return {
      isOpen,
      score: guestScore,
      acceptanceRate,
      searchBoostWeight,
      stableHash,
      breakdown: {
        activeCartBoost: 0,
        pastOrderBoost: 0,
        affinityOverlapBoost: 0,
        reliabilityScore: baseReliability,
        ...(planBoost > 0 ? { planBoost } : {}),
      },
    };
  }

  const cleanActiveCartStoreId =
    typeof options.activeCartStoreId === 'string' ? options.activeCartStoreId.trim() : '';
  const activeCartBoost =
    cleanActiveCartStoreId && store.id === cleanActiveCartStoreId
      ? WEIGHT_ACTIVE_CART_STORE
      : 0;

  const pastOrderedSet = Array.isArray(options.pastOrderedStoreIds)
    ? new Set(
        options.pastOrderedStoreIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim())
      )
    : null;
  const pastOrderBoost = pastOrderedSet?.has(store.id) ? WEIGHT_PAST_ORDERED_STORE : 0;

  const affinityData = precomputedAffinity ?? computeDecayedCategoryAffinity(userProfile, nowMs);
  let affinityOverlapBoost = 0;
  if (affinityData.total > 0) {
    const storeCats = collectStoreCategories(store, options.storeCategoryMap);
    let matchedAffinity = 0;
    for (const catId of storeCats) {
      matchedAffinity += affinityData.map.get(catId) || 0;
    }
    const overlapRatio = clamp01(matchedAffinity / affinityData.total);
    affinityOverlapBoost = Math.round(overlapRatio * WEIGHT_CATEGORY_AFFINITY * 10_000) / 10_000;
  }

  const reliabilityScore =
    Math.round(acceptanceRate * WEIGHT_STORE_RELIABILITY * 10_000) / 10_000;
  const totalScore =
    Math.round(
      Math.min(
        100,
        Math.max(
          0,
          activeCartBoost + pastOrderBoost + affinityOverlapBoost + reliabilityScore + planBoost
        )
      ) * 10_000
    ) / 10_000;

  return {
    isOpen,
    score: totalScore,
    acceptanceRate,
    searchBoostWeight,
    stableHash,
    breakdown: {
      activeCartBoost,
      pastOrderBoost,
      affinityOverlapBoost,
      reliabilityScore,
      ...(planBoost > 0 ? { planBoost } : {}),
    },
  };
}

/**
 * Pure, zero-read per-user dynamic store ranking.
 * - Hard sort tier first: eligible Open stores always outrank Closed stores.
 * - Guests (`userProfile === null`): open status -> storeAcceptanceRate -> searchBoostWeight -> stable ID.
 * - Logged-in users: open status -> deterministic 0-100 score (activeCartStoreId, pastOrderedStoreIds,
 *   decayed categoryAffinity overlap, storeAcceptanceRate) -> searchBoostWeight -> stable ID.
 * - Preserves input `PublicStoreSummary` objects untouched.
 */
export function rankStoresForUser<T extends PublicStoreSummary>(
  stores: readonly T[],
  userProfile: StoreRankingUserProfile,
  options: RankStoresForUserOptions
): T[] {
  if (!Array.isArray(stores) || stores.length === 0) return [];
  const cleanCityId = sanitizeCityId(options.cityId);
  const nowMs = options.nowMs ?? Date.now();
  const isGuest = !userProfile;

  const precomputedAffinity = userProfile
    ? computeDecayedCategoryAffinity(userProfile, nowMs)
    : undefined;

  const scored: Array<{ store: T; details: StoreRankingScoreDetails }> = [];
  for (const store of stores) {
    if (!isStoreEligibleForList(store, cleanCityId)) continue;
    scored.push({
      store,
      details: evaluateStoreScoreForUser(
        store,
        userProfile,
        { ...options, nowMs },
        precomputedAffinity
      ),
    });
  }

  scored.sort((a, b) => {
    // Tier 1: Open stores strictly before Closed stores
    if (a.details.isOpen !== b.details.isOpen) {
      return Number(b.details.isOpen) - Number(a.details.isOpen);
    }

    if (isGuest) {
      if (options.planBoostConfig?.enabled) {
        const scoreDiff = b.details.score - a.details.score;
        if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
      }
      const accDiff = b.details.acceptanceRate - a.details.acceptanceRate;
      if (Math.abs(accDiff) > 1e-6) return accDiff;
    } else {
      const scoreDiff = b.details.score - a.details.score;
      if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
      const accDiff = b.details.acceptanceRate - a.details.acceptanceRate;
      if (Math.abs(accDiff) > 1e-6) return accDiff;
    }

    const boostDiff = b.details.searchBoostWeight - a.details.searchBoostWeight;
    if (Math.abs(boostDiff) > 1e-6) return boostDiff;

    if (a.details.stableHash !== b.details.stableHash) {
      return a.details.stableHash - b.details.stableHash;
    }
    return a.store.id.localeCompare(b.store.id);
  });

  return scored.map((entry) => entry.store);
}
