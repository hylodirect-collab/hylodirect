import 'server-only';
import { adminDb } from '@/lib/firebase/admin';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';
import type { CanonicalPlanId } from '@/lib/plans/labels';

export type AiQuotaFeature = 'photoPolish' | 'titleCleanup';

export interface AiQuotaBucket {
  used: number;
  limit: number;
  remaining: number;
  exceeded: boolean;
}

export interface StoreAiQuotaSummary {
  monthKey: string;
  plan: CanonicalPlanId;
  photoPolish: AiQuotaBucket;
  titleCleanup: AiQuotaBucket;
}

/**
 * Locked US-26 monthly per-store AI quotas by canonical plan ID.
 * Local sharp Normal Studio mode never consumes quota.
 */
export const MONTHLY_AI_QUOTAS: Readonly<
  Record<CanonicalPlanId, Record<AiQuotaFeature, number>>
> = {
  starter: {
    photoPolish: 2,
    titleCleanup: 5,
  },
  growth: {
    photoPolish: 15,
    titleCleanup: 50,
  },
  power: {
    photoPolish: 50,
    titleCleanup: 1000, // high cap treated as unlimited for normal shop operations
  },
};

export function getUtcMonthKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export function resolveCanonicalPlanId(store: StorePlanLike | null | undefined): CanonicalPlanId {
  const tier = resolveEffectivePlan(store);
  if (tier === 'POWER') return 'power';
  if (tier === 'GROWTH') return 'growth';
  return 'starter';
}

function getQuotaDocRef(storeId: string, monthKey: string) {
  const safeStore = storeId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return adminDb.collection('system_limits').doc(`store_ai_quota_${safeStore}_${monthKey}`);
}

function buildBucket(usedRaw: unknown, limit: number): AiQuotaBucket {
  const used = Math.max(0, Math.floor(Number(usedRaw) || 0));
  const remaining = Math.max(0, limit - used);
  return {
    used,
    limit,
    remaining,
    exceeded: used >= limit,
  };
}

export async function getStoreAiQuotaSummary(
  storeId: string,
  store: StorePlanLike | null | undefined,
  monthKey: string = getUtcMonthKey()
): Promise<StoreAiQuotaSummary> {
  const plan = resolveCanonicalPlanId(store);
  const limits = MONTHLY_AI_QUOTAS[plan];
  const snap = await getQuotaDocRef(storeId, monthKey).get();
  const data = snap.exists ? snap.data() || {} : {};
  return {
    monthKey,
    plan,
    photoPolish: buildBucket(data.photoPolishCount, limits.photoPolish),
    titleCleanup: buildBucket(data.titleCleanupCount, limits.titleCleanup),
  };
}

/**
 * Atomically increments monthly AI usage strictly AFTER a successful AI generation.
 */
export async function recordStoreAiQuotaSuccess(
  storeId: string,
  store: StorePlanLike | null | undefined,
  feature: AiQuotaFeature,
  actorUid: string,
  monthKey: string = getUtcMonthKey()
): Promise<StoreAiQuotaSummary> {
  const plan = resolveCanonicalPlanId(store);
  const limits = MONTHLY_AI_QUOTAS[plan];
  const ref = getQuotaDocRef(storeId, monthKey);
  const fieldName = feature === 'photoPolish' ? 'photoPolishCount' : 'titleCleanupCount';
  const nowIso = new Date().toISOString();

  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() || {} : {};
    const nextPhoto =
      feature === 'photoPolish'
        ? Math.max(0, Math.floor(Number(data.photoPolishCount) || 0)) + 1
        : Math.max(0, Math.floor(Number(data.photoPolishCount) || 0));
    const nextTitle =
      feature === 'titleCleanup'
        ? Math.max(0, Math.floor(Number(data.titleCleanupCount) || 0)) + 1
        : Math.max(0, Math.floor(Number(data.titleCleanupCount) || 0));

    tx.set(
      ref,
      {
        storeId,
        monthKey,
        plan,
        [fieldName]: feature === 'photoPolish' ? nextPhoto : nextTitle,
        photoPolishCount: nextPhoto,
        titleCleanupCount: nextTitle,
        lastActorUid: actorUid,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    return {
      monthKey,
      plan,
      photoPolish: buildBucket(nextPhoto, limits.photoPolish),
      titleCleanup: buildBucket(nextTitle, limits.titleCleanup),
    };
  });
}
