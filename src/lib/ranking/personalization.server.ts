import { adminDb } from '@/lib/firebase/admin';
import type { StoreAcceptanceStats } from '@/types/catalog';
import type { OrderLineItem } from '@/types/order';
import { computeLazyDecayFactor } from './listingEngine';
import {
  INTERACTION_AFFINITY_WEIGHTS,
  MAX_CATEGORY_AFFINITY_CAP,
  MAX_PAST_ORDERED_CAP,
  type QueuedProductInteraction,
} from './personalizationTracker';

export type StoreAcceptanceOutcome = 'ACCEPTED' | 'REJECTED' | 'EXPIRED';

export function logServerTrackerBreadcrumb(
  phase: string,
  detail: Record<string, unknown>
): void {
  try {
    console.warn(
      '[ranking/personalization.server]',
      JSON.stringify({ phase, ...detail })
    );
  } catch {
    // Ignore logging errors
  }
}

export function computeNextStoreAcceptance(
  existingStoreData: Record<string, unknown> | null | undefined,
  outcome: StoreAcceptanceOutcome,
  nowIso: string
): {
  acceptanceStats: Required<StoreAcceptanceStats>;
  storeAcceptanceRate: number;
} {
  const rawStats =
    existingStoreData?.acceptanceStats && typeof existingStoreData.acceptanceStats === 'object'
      ? (existingStoreData.acceptanceStats as StoreAcceptanceStats)
      : {};

  let acceptedCount = Math.max(0, Math.floor(Number(rawStats.acceptedCount || 0)));
  let rejectedCount = Math.max(0, Math.floor(Number(rawStats.rejectedCount || 0)));
  let expiredCount = Math.max(0, Math.floor(Number(rawStats.expiredCount || 0)));

  if (outcome === 'ACCEPTED') acceptedCount += 1;
  else if (outcome === 'REJECTED') rejectedCount += 1;
  else if (outcome === 'EXPIRED') expiredCount += 1;

  const totalEvaluated = acceptedCount + rejectedCount + expiredCount;
  const storeAcceptanceRate =
    totalEvaluated > 0
      ? Math.round(Math.min(1, Math.max(0, acceptedCount / totalEvaluated)) * 10_000) / 10_000
      : 1.0;

  return {
    acceptanceStats: {
      acceptedCount,
      rejectedCount,
      expiredCount,
      totalEvaluated,
      acceptanceRate: storeAcceptanceRate,
      updatedAt: nowIso,
    },
    storeAcceptanceRate,
  };
}

export interface PreparedStoreAcceptance {
  storeRef: FirebaseFirestore.DocumentReference;
  storeExists: boolean;
  storeData: Record<string, unknown> | null;
}

/**
 * Safely prepares store snapshot inside an order transaction before any writes occur.
 * Never throws so order/UPI transitions always proceed.
 */
export async function prepareStoreAcceptanceReadInTransaction(
  tx: FirebaseFirestore.Transaction,
  storeId: string | undefined | null,
  alreadyTracked: boolean
): Promise<PreparedStoreAcceptance | null> {
  const cleanStoreId = typeof storeId === 'string' ? storeId.trim() : '';
  if (!cleanStoreId || cleanStoreId.includes('/') || alreadyTracked) return null;
  try {
    const storeRef = adminDb.collection('stores').doc(cleanStoreId);
    const snap = await tx.get(storeRef);
    return {
      storeRef,
      storeExists: snap.exists,
      storeData: snap.exists ? (snap.data() as Record<string, unknown>) : null,
    };
  } catch (err) {
    logServerTrackerBreadcrumb('store_acceptance_read_failed', {
      storeId: cleanStoreId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Applies store acceptanceStats / storeAcceptanceRate update inside an existing order transaction.
 * Fail-safe: swallows unexpected errors so order/UPI transitions never fail.
 */
export function applyStoreAcceptanceWriteInTransaction(
  tx: FirebaseFirestore.Transaction,
  prepared: PreparedStoreAcceptance | null,
  outcome: StoreAcceptanceOutcome,
  nowIso: string
): boolean {
  if (!prepared || !prepared.storeExists) return false;
  try {
    const { acceptanceStats, storeAcceptanceRate } = computeNextStoreAcceptance(
      prepared.storeData,
      outcome,
      nowIso
    );
    tx.set(
      prepared.storeRef,
      {
        acceptanceStats,
        storeAcceptanceRate,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    logServerTrackerBreadcrumb('store_acceptance_write_failed', {
      outcome,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export function buildUpdatedUserAffinityFields(
  existingUserData: Record<string, unknown> | null | undefined,
  events: Array<{
    type: QueuedProductInteraction['type'];
    itemId: string;
    categoryId: string;
    masterItemId?: string;
    price?: number;
    qty?: number;
  }>,
  nowMs: number,
  nowIso: string
): {
  categoryAffinity: Record<string, number>;
  pastOrderedProductIds: string[];
  avgItemPrice?: number;
  priceSampleCount?: number;
  affinityUpdatedAt: string;
} {
  const user = existingUserData || {};
  const decay = computeLazyDecayFactor(
    typeof user.affinityUpdatedAt === 'string' ? user.affinityUpdatedAt : undefined,
    nowMs
  );

  const categoryAffinity: Record<string, number> = {};
  if (user.categoryAffinity && typeof user.categoryAffinity === 'object' && !Array.isArray(user.categoryAffinity)) {
    for (const [catId, rawVal] of Object.entries(user.categoryAffinity as Record<string, unknown>)) {
      const cleanCat = catId.trim();
      const score =
        typeof rawVal === 'number'
          ? rawVal
          : rawVal && typeof rawVal === 'object' && typeof (rawVal as { score?: unknown }).score === 'number'
            ? (rawVal as { score: number }).score
            : 0;
      if (!cleanCat || !Number.isFinite(score) || score <= 0) continue;
      const decayed = Math.round(Math.min(MAX_CATEGORY_AFFINITY_CAP, score * decay) * 1000) / 1000;
      if (decayed > 0.001) {
        categoryAffinity[cleanCat] = decayed;
      }
    }
  }

  let pastOrderedProductIds: string[] = Array.isArray(user.pastOrderedProductIds)
    ? user.pastOrderedProductIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];

  let avgItemPrice =
    typeof user.avgItemPrice === 'number' && Number.isFinite(user.avgItemPrice) && user.avgItemPrice > 0
      ? user.avgItemPrice
      : 0;
  let priceSampleCount =
    typeof user.priceSampleCount === 'number' &&
    Number.isFinite(user.priceSampleCount) &&
    user.priceSampleCount > 0
      ? Math.floor(user.priceSampleCount)
      : 0;

  for (const ev of events) {
    const cleanCat = (ev.categoryId || '').trim();
    const weight = INTERACTION_AFFINITY_WEIGHTS[ev.type] ?? 0;
    if (cleanCat && weight > 0) {
      const current = categoryAffinity[cleanCat] || 0;
      categoryAffinity[cleanCat] = Math.min(
        MAX_CATEGORY_AFFINITY_CAP,
        Math.round((current + weight) * 1000) / 1000
      );
    }

    if (ev.type === 'ORDER_ACCEPTED') {
      const productKey =
        (typeof ev.masterItemId === 'string' && ev.masterItemId.trim()) ||
        (typeof ev.itemId === 'string' && ev.itemId.trim()) ||
        '';
      if (productKey) {
        pastOrderedProductIds = pastOrderedProductIds.filter((id) => id !== productKey);
        pastOrderedProductIds.push(productKey);
      }

      const qty = Math.max(1, Math.floor(Number(ev.qty || 1)));
      if (typeof ev.price === 'number' && Number.isFinite(ev.price) && ev.price > 0) {
        const nextCount = priceSampleCount + qty;
        const nextTotal = avgItemPrice * priceSampleCount + ev.price * qty;
        avgItemPrice = Math.round((nextTotal / nextCount) * 100) / 100;
        priceSampleCount = nextCount;
      }
    }
  }

  pastOrderedProductIds = pastOrderedProductIds.slice(-MAX_PAST_ORDERED_CAP);

  return {
    categoryAffinity,
    pastOrderedProductIds,
    ...(priceSampleCount > 0 ? { avgItemPrice, priceSampleCount } : {}),
    affinityUpdatedAt: nowIso,
  };
}

/**
 * Applies a bounded batch of client interaction events for an authenticated user.
 */
export async function applyInteractionBatchForUser(
  uid: string,
  rawEvents: QueuedProductInteraction[],
  nowMs = Date.now()
): Promise<{ applied: number }> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || cleanUid.includes('/')) {
    return { applied: 0 };
  }

  const events = rawEvents.slice(0, 30);
  if (events.length === 0) return { applied: 0 };

  const nowIso = new Date(nowMs).toISOString();
  const userRef = adminDb.collection('users').doc(cleanUid);

  const acceptedMetricIncrements = new Map<string, number>();
  for (const ev of events) {
    if (ev.type === 'ORDER_ACCEPTED' && ev.itemId && !ev.itemId.includes('/')) {
      acceptedMetricIncrements.set(ev.itemId, (acceptedMetricIncrements.get(ev.itemId) || 0) + 1);
    }
  }
  const metricIds = [...acceptedMetricIncrements.keys()].slice(0, 30);

  await adminDb.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    const metricSnaps =
      metricIds.length > 0
        ? await tx.getAll(...metricIds.map((id) => adminDb.collection('product_metrics').doc(id)))
        : [];

    const userUpdate = buildUpdatedUserAffinityFields(
      userSnap.exists ? (userSnap.data() as Record<string, unknown>) : null,
      events,
      nowMs,
      nowIso
    );

    tx.set(
      userRef,
      {
        ...userUpdate,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    for (const mSnap of metricSnaps) {
      const inc = acceptedMetricIncrements.get(mSnap.id) || 0;
      if (inc <= 0) continue;
      const mData = mSnap.exists ? mSnap.data()! : {};
      const decay = computeLazyDecayFactor(
        typeof mData.lastOrderedAt === 'string' ? mData.lastOrderedAt : undefined,
        nowMs
      );
      const prev7d = Math.max(0, Number(mData.orderCount7d || 0)) * decay;
      const next7d = Math.round((prev7d + inc) * 1000) / 1000;
      tx.set(
        mSnap.ref,
        {
          storeItemId: mSnap.id,
          orderCount7d: next7d,
          lastOrderedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }
  });

  return { applied: events.length };
}

/**
 * Idempotent, fail-safe post-transaction tracker invoked when an order is ACCEPTED.
 * Updates customer's categoryAffinity (+5 cap 50), pastOrderedProductIds (cap 50),
 * avgItemPrice / priceSampleCount, and product_metrics.orderCount7d + lastOrderedAt.
 * Never throws; logs structured breadcrumb on failure so order/UPI transitions succeed.
 */
export async function recordOrderAcceptedPersonalization(params: {
  orderId: string;
  customerUid?: string;
  items?: OrderLineItem[];
  nowMs?: number;
}): Promise<boolean> {
  const cleanOrderId = (params.orderId || '').trim();
  const cleanUid = (params.customerUid || '').trim();
  if (
    !cleanOrderId ||
    cleanOrderId.includes('/') ||
    !cleanUid ||
    cleanUid.includes('/') ||
    !Array.isArray(params.items) ||
    params.items.length === 0
  ) {
    return false;
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  try {
    const orderRef = adminDb.collection('orders').doc(cleanOrderId);
    const userRef = adminDb.collection('users').doc(cleanUid);

    const lineEvents: Array<{
      type: 'ORDER_ACCEPTED';
      itemId: string;
      categoryId: string;
      masterItemId?: string;
      price?: number;
      qty: number;
    }> = [];
    const itemQtyMap = new Map<string, number>();

    for (const line of params.items.slice(0, 50)) {
      const storeItemId = typeof line?.storeItemId === 'string' ? line.storeItemId.trim() : '';
      if (!storeItemId || storeItemId.includes('/')) continue;
      const qty = Math.max(1, Math.floor(Number(line.qty || 1)));
      const unitPrice = Number(line.unitPrice ?? 0);
      const categoryId =
        typeof line.categoryId === 'string' && line.categoryId.trim()
          ? line.categoryId.trim()
          : line.isCombo
            ? 'bundles'
            : '';
      const masterItemId =
        typeof line.masterItemId === 'string' && line.masterItemId.trim()
          ? line.masterItemId.trim()
          : undefined;

      lineEvents.push({
        type: 'ORDER_ACCEPTED',
        itemId: storeItemId,
        categoryId,
        ...(masterItemId ? { masterItemId } : {}),
        ...(Number.isFinite(unitPrice) && unitPrice > 0 ? { price: unitPrice } : {}),
        qty,
      });
      itemQtyMap.set(storeItemId, (itemQtyMap.get(storeItemId) || 0) + qty);
    }

    if (lineEvents.length === 0) return false;
    const metricIds = [...itemQtyMap.keys()].slice(0, 50);

    const committed = await adminDb.runTransaction(async (tx) => {
      const [orderSnap, userSnap, ...metricSnaps] = await tx.getAll(
        orderRef,
        userRef,
        ...metricIds.map((id) => adminDb.collection('product_metrics').doc(id))
      );

      if (!orderSnap.exists) return false;
      if (orderSnap.get('rankingPersonalizationTrackedAt')) {
        return false; // Already tracked idempotently
      }

      const userUpdate = buildUpdatedUserAffinityFields(
        userSnap.exists ? (userSnap.data() as Record<string, unknown>) : null,
        lineEvents,
        nowMs,
        nowIso
      );

      tx.set(
        userRef,
        {
          ...userUpdate,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      for (const mSnap of metricSnaps) {
        const inc = itemQtyMap.get(mSnap.id) || 0;
        if (inc <= 0) continue;
        const mData = mSnap.exists ? mSnap.data()! : {};
        const decay = computeLazyDecayFactor(
          typeof mData.lastOrderedAt === 'string' ? mData.lastOrderedAt : undefined,
          nowMs
        );
        const prev7d = Math.max(0, Number(mData.orderCount7d || 0)) * decay;
        const next7d = Math.round((prev7d + inc) * 1000) / 1000;
        tx.set(
          mSnap.ref,
          {
            storeItemId: mSnap.id,
            orderCount7d: next7d,
            lastOrderedAt: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }

      tx.update(orderRef, {
        rankingPersonalizationTrackedAt: nowIso,
      });

      return true;
    });

    return committed;
  } catch (err) {
    logServerTrackerBreadcrumb('order_accepted_personalization_failed', {
      orderId: cleanOrderId,
      customerUid: cleanUid,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}
