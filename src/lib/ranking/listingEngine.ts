import { adminDb, isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import type { StoreAcceptanceStats } from '@/types/catalog';
import type { UserProfile } from '@/types/domain';
import type { CatalogSearchItem, PublicStoreSummary } from '@/types/inventory';
import {
  getRankingConfig,
  normalizeTimezone,
  sanitizeCityId,
} from './config';
import {
  MAX_CANDIDATE_POOL_LIMIT,
  MAX_PAST_ORDERED_PRODUCT_IDS,
  type CandidateProduct,
  type EligibleCatalogItem,
  type GetCandidateProductsInput,
  type ListingScoreBreakdown,
  type ListingScoreContext,
  type ListingScoreResult,
  type RankedListingItem,
  type RankingTimeSlot,
  type ResolvedRankingConfig,
  type ShelfQueryInput,
  type StoreRelatedShelfInput,
  type UserRankingSignals,
} from './types';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const LAZY_DECAY_BASE = 0.9;
const FALLBACK_STANDALONE_MAX_LOG_POP = Math.log1p(50);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function stableIdHash(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeLazyDecayFactor(
  updatedAt: string | number | null | undefined,
  nowMs = Date.now()
): number {
  if (updatedAt === null || updatedAt === undefined || updatedAt === '') return 1;
  const tsMs =
    typeof updatedAt === 'number'
      ? updatedAt
      : Date.parse(String(updatedAt));
  if (!Number.isFinite(tsMs) || tsMs <= 0) return 1;
  const elapsedMs = Math.max(0, nowMs - tsMs);
  const weeks = elapsedMs / WEEK_MS;
  return Math.pow(LAZY_DECAY_BASE, weeks);
}

export function getLocalHourInTimezone(nowMs: number, timezone: string): number {
  const safeTz = normalizeTimezone(timezone);
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(new Date(nowMs));
    const parsed = Number.parseInt(formatted, 10);
    if (Number.isFinite(parsed)) {
      return parsed === 24 ? 0 : Math.min(23, Math.max(0, parsed));
    }
  } catch {
    // Fallback to UTC+5:30 calculation if Intl timezone lookup fails unexpectedly
  }
  const fallback = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  return fallback.getUTCHours();
}

export function hasVerifiedProductImage(item: {
  hasVerifiedImage?: boolean;
  imageUrl?: string | null;
}): boolean {
  if (item.hasVerifiedImage === true) return true;
  if (item.hasVerifiedImage === false) return false;
  const url = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
  if (!url) return false;
  const lower = url.toLowerCase();
  if (
    lower.includes('/placeholders/') ||
    lower.includes('default-product') ||
    lower.includes('default-category') ||
    lower.includes('placeholder')
  ) {
    return false;
  }
  return url.startsWith('/') || url.startsWith('https://') || url.startsWith('http://');
}

export function resolveStoreAcceptanceRate(
  store?: {
    storeAcceptanceRate?: number;
    acceptanceStats?: StoreAcceptanceStats;
  } | null
): number {
  if (!store) return 1.0;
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
    const countedTotal = accepted + rejected + expired;
    const total = Math.max(countedTotal, Math.max(0, Number(stats.totalEvaluated || 0)));
    if (total > 0) {
      return clamp01(accepted / total);
    }
  }
  return 1.0;
}

export function normalizeUserRankingSignals(
  raw: UserRankingSignals | Partial<UserProfile> | Record<string, unknown> | null | undefined,
  uid?: string
): UserRankingSignals | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;

  const categoryAffinity: Record<string, number> = {};
  if (src.categoryAffinity && typeof src.categoryAffinity === 'object' && !Array.isArray(src.categoryAffinity)) {
    for (const [catId, val] of Object.entries(src.categoryAffinity as Record<string, unknown>)) {
      const cleanCat = catId.trim();
      if (!cleanCat) continue;
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        categoryAffinity[cleanCat] = val;
      } else if (
        val &&
        typeof val === 'object' &&
        typeof (val as { score?: unknown }).score === 'number' &&
        Number.isFinite((val as { score: number }).score) &&
        (val as { score: number }).score > 0
      ) {
        categoryAffinity[cleanCat] = (val as { score: number }).score;
      }
    }
  }

  const pastOrderedProductIds = Array.isArray(src.pastOrderedProductIds)
    ? Array.from(
        new Set(
          src.pastOrderedProductIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim())
        )
      ).slice(0, MAX_PAST_ORDERED_PRODUCT_IDS)
    : [];

  const avgItemPrice =
    typeof src.avgItemPrice === 'number' && Number.isFinite(src.avgItemPrice) && src.avgItemPrice > 0
      ? src.avgItemPrice
      : undefined;
  const priceSampleCount =
    typeof src.priceSampleCount === 'number' &&
    Number.isFinite(src.priceSampleCount) &&
    src.priceSampleCount >= 0
      ? Math.floor(src.priceSampleCount)
      : undefined;
  const affinityUpdatedAt =
    typeof src.affinityUpdatedAt === 'string' && src.affinityUpdatedAt.trim()
      ? src.affinityUpdatedAt.trim()
      : undefined;

  return {
    ...(uid ? { uid } : typeof src.uid === 'string' ? { uid: src.uid } : {}),
    ...(Object.keys(categoryAffinity).length > 0 ? { categoryAffinity } : {}),
    ...(pastOrderedProductIds.length > 0 ? { pastOrderedProductIds } : {}),
    ...(avgItemPrice !== undefined ? { avgItemPrice } : {}),
    ...(priceSampleCount !== undefined ? { priceSampleCount } : {}),
    ...(affinityUpdatedAt ? { affinityUpdatedAt } : {}),
  };
}

/**
 * Loads user ranking signals ONLY for authenticated users (`userId`).
 * Zero Firestore reads for guests (`userId` missing/empty).
 */
export async function loadUserRankingSignals(
  userId?: string | null,
  preloaded?: UserRankingSignals | Partial<UserProfile> | null
): Promise<UserRankingSignals | null> {
  if (preloaded !== undefined) {
    return normalizeUserRankingSignals(preloaded, userId || undefined);
  }
  const cleanUid = typeof userId === 'string' ? userId.trim() : '';
  if (!cleanUid || cleanUid.includes('/') || cleanUid.length > 128) {
    return null;
  }
  if (!isFirebaseAdminConfigured) {
    return null;
  }
  try {
    const snap = await adminDb.collection('users').doc(cleanUid).get();
    if (!snap.exists) return null;
    return normalizeUserRankingSignals(snap.data() || {}, cleanUid);
  } catch {
    return null;
  }
}

function isStoreEligible(
  store: PublicStoreSummary,
  cleanCityId: string,
  cleanPincode: string,
  nowMs: number
): boolean {
  if (sanitizeCityId(store.cityId) !== cleanCityId) return false;
  if (store.isApproved !== undefined && store.isApproved !== true) return false;
  if (store.isActive === false) return false;
  if (store.isPausedForDues === true) return false;
  if (store.isDeleted === true) return false;

  if (cleanPincode) {
    if (!Array.isArray(store.pincodes)) return false;
    const servesPincode = store.pincodes.some((p) => String(p).trim() === cleanPincode);
    if (!servesPincode) return false;
  }

  const availability = evaluateStoreAvailability(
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
  );
  return availability.isOpen === true;
}

function isItemEligible(item: CatalogSearchItem): boolean {
  if (item.isDeleted === true) return false;
  const status = typeof item.status === 'string' && item.status ? item.status : 'APPROVED';
  if (status !== 'APPROVED') return false;
  const isAvailable =
    item.isAvailable !== undefined ? item.isAvailable === true : item.inStock !== false;
  if (!isAvailable) return false;
  if (item.stockQty !== undefined && item.stockQty !== null && item.stockQty <= 0) {
    return false;
  }
  return true;
}

function toCandidateProduct(
  item: CatalogSearchItem,
  store: PublicStoreSummary
): CandidateProduct {
  const orderCount7d =
    typeof item.orderCount7d === 'number' && Number.isFinite(item.orderCount7d)
      ? Math.max(0, item.orderCount7d)
      : Math.max(0, Number(item.recentSalesCount ?? item.salesCount ?? 0));
  const lastOrderedAt =
    typeof item.lastOrderedAt === 'string' && item.lastOrderedAt
      ? item.lastOrderedAt
      : undefined;
  const stockQty =
    typeof item.stockQty === 'number' && Number.isFinite(item.stockQty)
      ? Math.max(0, Math.floor(item.stockQty))
      : undefined;

  return {
    id: item.id,
    storeId: item.storeId,
    ...(item.masterItemId ? { masterItemId: item.masterItemId } : {}),
    categoryId: String(item.categoryId || 'general').trim() || 'general',
    nameEn: item.nameEn || '',
    nameKn: item.nameKn || item.nameEn || '',
    unit: item.unit || '',
    imageUrl: item.imageUrl || '',
    sellingPrice: Number(item.sellingPrice ?? 0),
    mrp: Number(item.mrp ?? item.sellingPrice ?? 0),
    discountPercent: Number(item.discountPercent ?? 0),
    ...(stockQty !== undefined ? { stockQty } : {}),
    inStock: stockQty === undefined ? true : stockQty > 0,
    isAvailable: true,
    status: item.status || 'APPROVED',
    isDeleted: false,
    hasVerifiedImage: hasVerifiedProductImage(item),
    orderCount7d,
    ...(lastOrderedAt ? { lastOrderedAt } : {}),
    ...(item.createdAt ? { createdAt: item.createdAt } : {}),
    ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
    searchBoostWeight: Number(item.searchBoostWeight ?? store.searchBoostWeight ?? 1),
    storeAcceptanceRate: resolveStoreAcceptanceRate(store),
    storeIsOpen: true,
    cityId: sanitizeCityId(store.cityId),
    ...(item.variantGroupId ? { variantGroupId: item.variantGroupId } : {}),
    ...(item.brand ? { brand: item.brand } : {}),
    ...(item.isCombo !== undefined ? { isCombo: item.isCombo } : {}),
    sourceItem: item,
    sourceStore: store,
  };
}

function prePrioritizeCandidates(
  pool: CandidateProduct[],
  userSignals: UserRankingSignals | null,
  boundedLimit: number,
  nowMs: number,
  newItemDays = 7
): CandidateProduct[] {
  if (pool.length <= boundedLimit) return pool;

  const pastSet = new Set(userSignals?.pastOrderedProductIds || []);
  const affinityMap = userSignals?.categoryAffinity || {};

  const scored = pool.map((c) => {
    const isReorder =
      pastSet.has(c.id) || (c.masterItemId ? pastSet.has(c.masterItemId) : false);
    const catAffinity = affinityMap[c.categoryId] || 0;
    const createdTs = Date.parse(c.createdAt || c.updatedAt || '');
    const isEligibleNew =
      c.hasVerifiedImage &&
      !Number.isNaN(createdTs) &&
      createdTs <= nowMs &&
      nowMs - createdTs <= newItemDays * DAY_MS;

    const priority =
      (isReorder ? 1000 : 0) +
      Math.min(200, catAffinity * 4) +
      (isEligibleNew ? 120 : 0) +
      Math.log1p(c.orderCount7d) * 25 +
      c.searchBoostWeight * 5 +
      (c.hasVerifiedImage ? 10 : 0);

    return { c, priority, hash: stableIdHash(c.id) };
  });

  scored.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.c.searchBoostWeight !== a.c.searchBoostWeight) {
      return b.c.searchBoostWeight - a.c.searchBoostWeight;
    }
    if (b.c.orderCount7d !== a.c.orderCount7d) {
      return b.c.orderCount7d - a.c.orderCount7d;
    }
    if (a.hash !== b.hash) return a.hash - b.hash;
    return a.c.id.localeCompare(b.c.id);
  });

  return scored.slice(0, boundedLimit).map((entry) => entry.c);
}

/**
 * Stage 1: Bounded candidate retrieval reusing cached city catalog/store summaries.
 * Zero per-card or per-store Firestore .get() calls, zero user doc reads for guests.
 */
export async function getCandidateProducts(
  input: GetCandidateProductsInput
): Promise<CandidateProduct[]> {
  const cleanCityId = sanitizeCityId(input.cityId);
  if (!cleanCityId) return [];

  const boundedLimit = Math.min(
    MAX_CANDIDATE_POOL_LIMIT,
    Math.max(1, Math.floor(input.limit ?? MAX_CANDIDATE_POOL_LIMIT))
  );
  const nowMs = input.nowMs ?? Date.now();
  const cleanPincode = typeof input.pincode === 'string' ? input.pincode.trim() : '';
  const cleanStoreId = typeof input.storeId === 'string' ? input.storeId.trim() : '';
  const cleanCategoryId = typeof input.categoryId === 'string' ? input.categoryId.trim() : '';
  const cleanActiveCartStoreId =
    typeof input.activeCartStoreId === 'string' ? input.activeCartStoreId.trim() : '';

  const [bundle, userSignals] = await Promise.all([
    input.catalogBundle
      ? Promise.resolve(input.catalogBundle)
      : getCachedCityCatalog(cleanCityId).catch(() => null),
    input.userSignals !== undefined
      ? Promise.resolve(normalizeUserRankingSignals(input.userSignals, input.userId || undefined))
      : input.userId
        ? loadUserRankingSignals(input.userId)
        : Promise.resolve(null),
  ]);

  if (!bundle || !Array.isArray(bundle.stores) || !Array.isArray(bundle.items)) {
    return [];
  }

  const eligibleStoreMap = new Map<string, PublicStoreSummary>();
  for (const store of bundle.stores) {
    if (isStoreEligible(store, cleanCityId, cleanPincode, nowMs)) {
      eligibleStoreMap.set(store.id, store);
    }
  }
  if (eligibleStoreMap.size === 0) return [];

  const eligibleItems: CandidateProduct[] = [];
  for (const item of bundle.items) {
    const parentStore = eligibleStoreMap.get(item.storeId);
    if (!parentStore) continue;
    if (!isItemEligible(item)) continue;
    if (cleanStoreId && item.storeId !== cleanStoreId) continue;
    if (cleanCategoryId && item.categoryId !== cleanCategoryId) continue;
    eligibleItems.push(toCandidateProduct(item, parentStore));
  }

  if (eligibleItems.length === 0) return [];

  let scopedPool = eligibleItems;
  if (!cleanStoreId && cleanActiveCartStoreId) {
    const cartStoreItems = eligibleItems.filter(
      (item) => item.storeId === cleanActiveCartStoreId
    );
    if (cartStoreItems.length > 0) {
      scopedPool = cartStoreItems;
    }
  }

  return prePrioritizeCandidates(scopedPool, userSignals, boundedLimit, nowMs);
}

function evaluateTimeOfDayMatch(
  categoryId: string,
  localHour: number,
  timeSlots: RankingTimeSlot[]
): number | null {
  if (!Array.isArray(timeSlots) || timeSlots.length === 0) {
    return null;
  }

  let matchedAnyActiveSlot = false;
  let maxBoost = 0;

  for (const slot of timeSlots) {
    const start = slot.startHour;
    const end = slot.endHour;
    const inSlot =
      start === end
        ? true
        : start < end
          ? localHour >= start && localHour < end
          : localHour >= start || localHour < end;

    if (!inSlot) continue;
    matchedAnyActiveSlot = true;

    if (slot.categoryBoosts && Object.prototype.hasOwnProperty.call(slot.categoryBoosts, categoryId)) {
      maxBoost = Math.max(maxBoost, clamp01(slot.categoryBoosts[categoryId] ?? 0));
    } else if (Array.isArray(slot.boostedCategoryIds) && slot.boostedCategoryIds.includes(categoryId)) {
      maxBoost = Math.max(maxBoost, 1.0);
    }
  }

  if (!matchedAnyActiveSlot) return 0;
  return clamp01(maxBoost);
}

function extractRawOrderCount7d(
  item: CandidateProduct | EligibleCatalogItem,
  context: ListingScoreContext
): { count: number; lastOrderedAt?: string } {
  const metric = context.productMetricsByItemId?.[item.id];
  const itemAny = item as Partial<CandidateProduct> & Partial<CatalogSearchItem>;
  const count =
    typeof itemAny.orderCount7d === 'number' && Number.isFinite(itemAny.orderCount7d)
      ? Math.max(0, itemAny.orderCount7d)
      : typeof metric?.orderCount7d === 'number' && Number.isFinite(metric.orderCount7d)
        ? Math.max(0, metric.orderCount7d)
        : Math.max(0, Number(itemAny.recentSalesCount ?? itemAny.salesCount ?? 0));
  const lastOrderedAt =
    typeof itemAny.lastOrderedAt === 'string' && itemAny.lastOrderedAt
      ? itemAny.lastOrderedAt
      : typeof metric?.lastOrderedAt === 'string' && metric.lastOrderedAt
        ? metric.lastOrderedAt
        : undefined;
  return { count, lastOrderedAt };
}

export function computeTownMaxLogPopularity(
  candidates: Array<CandidateProduct | EligibleCatalogItem>,
  context: Pick<ListingScoreContext, 'nowMs' | 'productMetricsByItemId'>
): number {
  const nowMs = context.nowMs ?? Date.now();
  let maxLog = 0;
  for (const item of candidates) {
    const { count, lastOrderedAt } = extractRawOrderCount7d(
      item,
      context as ListingScoreContext
    );
    const decayed = count * computeLazyDecayFactor(lastOrderedAt, nowMs);
    const logVal = Math.log1p(Math.max(0, decayed));
    if (logVal > maxLog) maxLog = logVal;
  }
  return maxLog;
}

/**
 * Stage 2: Deterministic 0-100 clamped listing score with safe weight renormalization
 * for guests and missing signals.
 */
export function calculateListingScore(
  item: CandidateProduct | EligibleCatalogItem,
  context: ListingScoreContext
): ListingScoreResult {
  const nowMs = context.nowMs ?? Date.now();
  const weights = context.config.weights;
  const userSignals = normalizeUserRankingSignals(context.userSignals);
  const categoryId = String(item.categoryId || 'general').trim() || 'general';
  const sellingPrice = Number(item.sellingPrice ?? 0);

  // W1: Affinity (0.9^weeks lazy decay) + up to +0.25 price-band bonus
  let affinity: number | null = null;
  if (userSignals) {
    const hasCategoryMap = Boolean(
      userSignals.categoryAffinity && Object.keys(userSignals.categoryAffinity).length > 0
    );
    const hasPriceSignal = Boolean(
      userSignals.avgItemPrice &&
        userSignals.avgItemPrice > 0 &&
        (userSignals.priceSampleCount === undefined || userSignals.priceSampleCount > 0)
    );
    if (hasCategoryMap || hasPriceSignal) {
      const rawCatAffinity = userSignals.categoryAffinity?.[categoryId] ?? 0;
      const decay = computeLazyDecayFactor(userSignals.affinityUpdatedAt, nowMs);
      const decayedAffinity = Math.max(0, rawCatAffinity) * decay;
      const baseAffinity = Math.min(decayedAffinity, 50) / 50;

      let priceBonus = 0;
      if (hasPriceSignal && userSignals.avgItemPrice && sellingPrice > 0) {
        const relDiff = Math.abs(sellingPrice - userSignals.avgItemPrice) / userSignals.avgItemPrice;
        if (relDiff <= 0.25) {
          priceBonus = 0.25 * (1 - relDiff / 0.25);
        }
      }
      affinity = clamp01(baseAffinity + priceBonus);
    }
  }

  // W2: Reorder (1.0 if masterItemId fallback id in pastOrderedProductIds)
  let reorder: number | null = null;
  if (userSignals?.pastOrderedProductIds && userSignals.pastOrderedProductIds.length > 0) {
    const pastSet = new Set(userSignals.pastOrderedProductIds.slice(0, MAX_PAST_ORDERED_PRODUCT_IDS));
    const primaryKey =
      typeof item.masterItemId === 'string' && item.masterItemId.trim()
        ? item.masterItemId.trim()
        : item.id;
    reorder = pastSet.has(primaryKey) || pastSet.has(item.id) ? 1.0 : 0.0;
  }

  // W3: Popularity (log1p(decayedOrderCount7d) normalized per town)
  const { count: rawOrderCount7d, lastOrderedAt } = extractRawOrderCount7d(item, context);
  const decayedOrderCount7d =
    Math.max(0, rawOrderCount7d) * computeLazyDecayFactor(lastOrderedAt, nowMs);
  const rawLogPop = Math.log1p(Math.max(0, decayedOrderCount7d));

  let popularity: number | null = null;
  if (context.townMaxLogPopularity !== undefined) {
    popularity =
      context.townMaxLogPopularity > 0
        ? clamp01(rawLogPop / context.townMaxLogPopularity)
        : null;
  } else {
    popularity = clamp01(rawLogPop / FALLBACK_STANDALONE_MAX_LOG_POP);
  }

  // W4: Quality & Trust (+0.6 verified image combined with storeAcceptanceRate default 1.0)
  const imageVerified = hasVerifiedProductImage(item);
  const candidateStoreRate = (item as Partial<CandidateProduct>).storeAcceptanceRate;
  const storeMeta = context.storeAcceptanceByStoreId?.[item.storeId];
  const acceptanceRate =
    typeof candidateStoreRate === 'number' && Number.isFinite(candidateStoreRate)
      ? clamp01(candidateStoreRate)
      : resolveStoreAcceptanceRate(storeMeta);
  const qualityTrust = clamp01((0.4 + (imageVerified ? 0.6 : 0)) * acceptanceRate);

  // W5: TimeOfDay against cities/{cityId}.timezone & configurable timeSlots
  const localHour = getLocalHourInTimezone(nowMs, context.timezone);
  const timeOfDay = evaluateTimeOfDayMatch(categoryId, localHour, context.config.timeSlots);

  const breakdown: ListingScoreBreakdown = {
    affinity,
    reorder,
    popularity,
    qualityTrust,
    timeOfDay,
  };

  const signalEntries: Array<[keyof ListingScoreBreakdown, number | null]> = [
    ['affinity', affinity],
    ['reorder', reorder],
    ['popularity', popularity],
    ['qualityTrust', qualityTrust],
    ['timeOfDay', timeOfDay],
  ];

  let activeWeightSum = 0;
  let weightedSum = 0;
  for (const [key, val] of signalEntries) {
    if (val === null) continue;
    const w = Math.max(0, Number(weights[key] ?? 0));
    if (w <= 0) continue;
    activeWeightSum += w;
    weightedSum += w * clamp01(val);
  }

  const rawScore = activeWeightSum > 0 ? (weightedSum / activeWeightSum) * 100 : 0;
  const score = Math.round(Math.min(100, Math.max(0, rawScore)) * 10_000) / 10_000;

  return {
    score,
    breakdown,
    activeWeightSum,
    decayedOrderCount7d,
    searchBoostWeight: Number(item.searchBoostWeight ?? 1),
    stableHash: stableIdHash(item.id),
  };
}

interface ScoredCandidateEntry {
  candidate: CandidateProduct;
  result: ListingScoreResult;
}

function compareScoredEntries(a: ScoredCandidateEntry, b: ScoredCandidateEntry): number {
  const scoreDiff = b.result.score - a.result.score;
  if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
  const boostDiff = b.result.searchBoostWeight - a.result.searchBoostWeight;
  if (Math.abs(boostDiff) > 1e-6) return boostDiff;
  const orderDiff = b.candidate.orderCount7d - a.candidate.orderCount7d;
  if (Math.abs(orderDiff) > 1e-6) return orderDiff;
  if (a.result.stableHash !== b.result.stableHash) {
    return a.result.stableHash - b.result.stableHash;
  }
  return a.candidate.id.localeCompare(b.candidate.id);
}

function toRankedListingItem(
  entry: ScoredCandidateEntry,
  isExplorationInjection = false
): RankedListingItem {
  return {
    ...entry.candidate,
    score: entry.result.score,
    scoreBreakdown: entry.result.breakdown,
    ...(isExplorationInjection ? { isExplorationInjection: true } : {}),
  };
}

function dedupeBeforeSlice(
  items: RankedListingItem[],
  mode: 'by_id' | 'by_master_or_id'
): RankedListingItem[] {
  const seenIds = new Set<string>();
  const seenMasterUnits = new Set<string>();
  const output: RankedListingItem[] = [];

  for (const item of items) {
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);

    if (mode === 'by_master_or_id' && item.masterItemId) {
      const key = `${item.masterItemId}::${item.unit || ''}`;
      if (seenMasterUnits.has(key)) continue;
      seenMasterUnits.add(key);
    }

    output.push(item);
  }
  return output;
}

export function isEligibleNewItem(
  item: Pick<CandidateProduct, 'hasVerifiedImage' | 'imageUrl' | 'createdAt' | 'updatedAt'>,
  newItemDays: number,
  nowMs = Date.now()
): boolean {
  if (!hasVerifiedProductImage(item)) return false;
  const ts = Date.parse(item.createdAt || item.updatedAt || '');
  if (Number.isNaN(ts)) return false;
  if (ts > nowMs) return false;
  return nowMs - ts <= Math.max(1, newItemDays) * DAY_MS;
}

/**
 * Stage 3a: Epsilon-greedy exploration (~15%, 1 per 6-7 items) injecting eligible new items
 * (<= newItemDays + verified image) from the bounded candidate pool without duplication.
 */
export function applyEpsilonGreedyExploration(
  rankedItems: RankedListingItem[],
  options: {
    epsilon: number;
    newItemDays: number;
    nowMs?: number;
    targetLimit?: number;
  }
): RankedListingItem[] {
  if (rankedItems.length <= 5 || options.epsilon <= 0) {
    return rankedItems;
  }

  const nowMs = options.nowMs ?? Date.now();
  const clampedEpsilon = Math.min(0.5, Math.max(0, options.epsilon));
  if (clampedEpsilon <= 0) return rankedItems;

  const stride = Math.max(2, Math.round(1 / clampedEpsilon)); // 0.15 -> 7 (slots 5, 12, 19...)
  const firstSlot = Math.max(1, stride - 2); // 5 for stride 7 -> 1 per 6-7 items

  const eligibleNewPool = rankedItems.filter((item) =>
    isEligibleNewItem(item, options.newItemDays, nowMs)
  );
  if (eligibleNewPool.length === 0) return rankedItems;

  const maxTarget = Math.min(
    rankedItems.length,
    options.targetLimit ?? rankedItems.length
  );

  // Identify injection indices within target window
  const injectionPositions = new Set<number>();
  for (let idx = firstSlot; idx < maxTarget; idx += stride) {
    injectionPositions.add(idx);
  }
  if (injectionPositions.size === 0) return rankedItems;

  const result: RankedListingItem[] = [];
  const usedIds = new Set<string>();

  // Reserve eligible new items not yet placed earlier in the feed
  let remainingBaseIdx = 0;
  let remainingNewIdx = 0;

  const takeNextBase = (): RankedListingItem | undefined => {
    while (remainingBaseIdx < rankedItems.length) {
      const candidate = rankedItems[remainingBaseIdx++];
      if (!usedIds.has(candidate.id)) return candidate;
    }
    return undefined;
  };

  const takeNextEligibleNew = (): RankedListingItem | undefined => {
    // Prefer an eligible new item not already placed in the feed
    while (remainingNewIdx < eligibleNewPool.length) {
      const candidate = eligibleNewPool[remainingNewIdx++];
      if (!usedIds.has(candidate.id)) return candidate;
    }
    return undefined;
  };

  for (let pos = 0; pos < rankedItems.length; pos++) {
    if (injectionPositions.has(pos)) {
      const nextNew = takeNextEligibleNew();
      if (nextNew) {
        usedIds.add(nextNew.id);
        result.push({ ...nextNew, isExplorationInjection: true });
        continue;
      }
    }
    const nextBase = takeNextBase();
    if (nextBase) {
      usedIds.add(nextBase.id);
      result.push(nextBase);
    }
  }

  // Drain any remaining items (preserve total candidate pool if needed)
  while (result.length < rankedItems.length) {
    const extra = takeNextBase();
    if (!extra) break;
    usedIds.add(extra.id);
    result.push(extra);
  }

  return result;
}

/**
 * Stage 3b: Diversity cap (<= maxConsecutiveCategory consecutive same category)
 * on the main home discovery feed. Skipped on category/store/search views.
 */
export function applyCategoryDiversityCap(
  items: RankedListingItem[],
  maxConsecutiveCategory: number
): RankedListingItem[] {
  const cap = Math.max(1, Math.floor(maxConsecutiveCategory));
  if (items.length <= cap) return items;

  const remaining = [...items];
  const output: RankedListingItem[] = [];
  let lastCategory = '';
  let streak = 0;

  while (remaining.length > 0) {
    let pickIndex = -1;
    for (let i = 0; i < remaining.length; i++) {
      const cat = remaining[i].categoryId;
      if (cat !== lastCategory || streak < cap) {
        pickIndex = i;
        break;
      }
    }
    if (pickIndex === -1) {
      // No other category remains; stop emitting to strictly uphold consecutive cap
      break;
    }
    const [picked] = remaining.splice(pickIndex, 1);
    if (picked.categoryId === lastCategory) {
      streak += 1;
    } else {
      lastCategory = picked.categoryId;
      streak = 1;
    }
    output.push(picked);
  }

  return output;
}

async function resolveRankingContext(input: ShelfQueryInput): Promise<{
  cityId: string;
  config: ResolvedRankingConfig;
  userSignals: UserRankingSignals | null;
  candidates: CandidateProduct[];
  nowMs: number;
}> {
  const cleanCityId = sanitizeCityId(input.cityId);
  const nowMs = input.nowMs ?? Date.now();
  if (!cleanCityId) {
    const fallbackConfig = await getRankingConfig('', {
      timezone: input.timezone,
      citiesList: input.citiesList,
    });
    return {
      cityId: '',
      config: fallbackConfig,
      userSignals: null,
      candidates: [],
      nowMs,
    };
  }

  const configPromise = input.rankingConfig
    ? Promise.resolve(
        input.timezone
          ? { ...input.rankingConfig, timezone: normalizeTimezone(input.timezone) }
          : input.rankingConfig
      )
    : getRankingConfig(cleanCityId, {
        configVersion: input.catalogBundle?.configVersion,
        citiesList: input.citiesList,
        timezone: input.timezone,
      });

  const userSignalsPromise =
    input.userSignals !== undefined
      ? Promise.resolve(normalizeUserRankingSignals(input.userSignals, input.userId || undefined))
      : input.userId
        ? loadUserRankingSignals(input.userId)
        : Promise.resolve(null);

  const [config, userSignals] = await Promise.all([configPromise, userSignalsPromise]);

  const candidates = await getCandidateProducts({
    userId: input.userId,
    cityId: cleanCityId,
    pincode: input.pincode,
    storeId: input.storeId,
    categoryId: input.categoryId,
    activeCartStoreId: input.activeCartStoreId,
    limit: MAX_CANDIDATE_POOL_LIMIT,
    catalogBundle: input.catalogBundle,
    userSignals,
    nowMs,
    timezone: config.timezone,
  });

  return { cityId: cleanCityId, config, userSignals, candidates, nowMs };
}

function scoreAndSortCandidates(
  candidates: CandidateProduct[],
  context: ListingScoreContext
): RankedListingItem[] {
  if (candidates.length === 0) return [];
  const townMaxLogPopularity = computeTownMaxLogPopularity(candidates, context);
  const fullContext: ListingScoreContext = {
    ...context,
    townMaxLogPopularity,
  };

  const scored: ScoredCandidateEntry[] = candidates.map((candidate) => ({
    candidate,
    result: calculateListingScore(candidate, fullContext),
  }));

  scored.sort(compareScoredEntries);
  return scored.map((entry) => toRankedListingItem(entry));
}

function filterOutExcludedIds(
  items: RankedListingItem[],
  excludeItemIds?: string[]
): RankedListingItem[] {
  if (!excludeItemIds || excludeItemIds.length === 0) return items;
  const excludeSet = new Set(excludeItemIds.map((id) => id.trim()).filter(Boolean));
  if (excludeSet.size === 0) return items;
  return items.filter((item) => !excludeSet.has(item.id));
}

/**
 * Shelf 1: Buy Again shelf from the user's pastOrderedProductIds (empty for guests, zero user doc reads).
 */
export async function getBuyAgainShelf(input: ShelfQueryInput): Promise<RankedListingItem[]> {
  if (!input.userId && input.userSignals === undefined) {
    return [];
  }

  const { cityId, config, userSignals, candidates, nowMs } = await resolveRankingContext(input);
  if (!cityId || !userSignals?.pastOrderedProductIds?.length || candidates.length === 0) {
    return [];
  }

  const pastIds = userSignals.pastOrderedProductIds.slice(0, MAX_PAST_ORDERED_PRODUCT_IDS);
  const pastIndex = new Map<string, number>();
  pastIds.forEach((pid, idx) => {
    if (!pastIndex.has(pid)) pastIndex.set(pid, idx);
  });

  const matching = candidates.filter((c) => {
    const primary = c.masterItemId?.trim() || c.id;
    return pastIndex.has(primary) || pastIndex.has(c.id);
  });
  if (matching.length === 0) return [];

  const scored = scoreAndSortCandidates(matching, {
    cityId,
    timezone: config.timezone,
    config,
    userSignals,
    nowMs,
  });

  const filtered = filterOutExcludedIds(scored, input.excludeItemIds);
  const deduped = dedupeBeforeSlice(
    filtered,
    input.storeId || input.activeCartStoreId ? 'by_id' : 'by_master_or_id'
  );
  const shelfLimit = Math.min(
    config.maxShelfItems,
    Math.max(1, Math.floor(input.limit ?? config.maxShelfItems))
  );
  return deduped.slice(0, shelfLimit);
}

/**
 * Shelf 2: Popular In Town shelf (town-scoped popularity + quality/trust + time of day).
 */
export async function getPopularInTownShelf(input: ShelfQueryInput): Promise<RankedListingItem[]> {
  const cleanCityId = sanitizeCityId(input.cityId);
  if (!cleanCityId) return [];

  // Guest-safe town popularity: do not fetch user doc
  const { config, candidates, nowMs } = await resolveRankingContext({
    ...input,
    userId: null,
    userSignals: null,
  });
  if (candidates.length === 0) return [];

  const townMaxLogPopularity = computeTownMaxLogPopularity(candidates, { nowMs });
  const popularWeights = {
    affinity: 0,
    reorder: 0,
    popularity: 0.65,
    qualityTrust: 0.25,
    timeOfDay: 0.1,
  };

  const scored = scoreAndSortCandidates(candidates, {
    cityId: cleanCityId,
    timezone: config.timezone,
    config: { ...config, weights: popularWeights },
    userSignals: null,
    townMaxLogPopularity,
    nowMs,
  });

  const filtered = filterOutExcludedIds(scored, input.excludeItemIds);
  const deduped = dedupeBeforeSlice(
    filtered,
    input.storeId || input.activeCartStoreId ? 'by_id' : 'by_master_or_id'
  );
  const shelfLimit = Math.min(
    config.maxShelfItems,
    Math.max(1, Math.floor(input.limit ?? config.maxShelfItems))
  );
  return deduped.slice(0, shelfLimit);
}

/**
 * Main Feed: Personalized (or guest-renormalized) discovery feed with Stage 3 epsilon-greedy
 * new-item exploration (~15%) and category diversity cap (skipped on category/store/search views).
 */
export async function getRecommendedForYouFeed(
  input: ShelfQueryInput
): Promise<RankedListingItem[]> {
  const { cityId, config, userSignals, candidates, nowMs } = await resolveRankingContext(input);
  if (!cityId || candidates.length === 0) return [];

  let ranked = scoreAndSortCandidates(candidates, {
    cityId,
    timezone: config.timezone,
    config,
    userSignals,
    nowMs,
  });

  ranked = filterOutExcludedIds(ranked, input.excludeItemIds);
  ranked = dedupeBeforeSlice(
    ranked,
    input.storeId || input.activeCartStoreId ? 'by_id' : 'by_master_or_id'
  );

  const feedLimit = Math.min(
    MAX_CANDIDATE_POOL_LIMIT,
    Math.max(1, Math.floor(input.limit ?? config.maxShelfItems))
  );

  const isFilteredView = Boolean(
    (input.categoryId && input.categoryId.trim()) ||
      (input.storeId && input.storeId.trim()) ||
      (input.searchQuery && input.searchQuery.trim())
  );

  if (!isFilteredView) {
    ranked = applyEpsilonGreedyExploration(ranked, {
      epsilon: config.epsilon,
      newItemDays: config.newItemDays,
      nowMs,
      targetLimit: feedLimit,
    });
    ranked = applyCategoryDiversityCap(ranked, config.maxConsecutiveCategory);
  }

  return ranked.slice(0, feedLimit);
}

/**
 * Shelf 4: Store Related shelf for a specific store & current PDP item
 * (excludes current item, dedupes before slice, skips diversity cap).
 */
export async function getStoreRelatedShelf(
  input: StoreRelatedShelfInput
): Promise<RankedListingItem[]> {
  const cleanStoreId = typeof input.storeId === 'string' ? input.storeId.trim() : '';
  const cleanCurrentItemId =
    typeof input.currentItemId === 'string' ? input.currentItemId.trim() : '';
  if (!cleanStoreId || !cleanCurrentItemId) return [];

  const { cityId, config, userSignals, candidates, nowMs } = await resolveRankingContext({
    ...input,
    storeId: cleanStoreId,
    categoryId: null, // Fetch store-wide pool so related shelf backfills across store if same category is small
  });
  if (!cityId || candidates.length === 0) return [];

  const nonCurrent = candidates.filter((c) => c.id !== cleanCurrentItemId);
  if (nonCurrent.length === 0) return [];

  const currentItem = candidates.find((c) => c.id === cleanCurrentItemId);
  const targetCategoryId =
    (typeof input.categoryId === 'string' && input.categoryId.trim()) ||
    currentItem?.categoryId ||
    '';

  const townMaxLogPopularity = computeTownMaxLogPopularity(nonCurrent, { nowMs });
  const scored: ScoredCandidateEntry[] = nonCurrent.map((candidate) => {
    const base = calculateListingScore(candidate, {
      cityId,
      timezone: config.timezone,
      config,
      userSignals,
      townMaxLogPopularity,
      nowMs,
    });
    // Boost same-category or same-variantGroup items within the store while keeping score 0-100 clamped
    const sameCategoryBoost =
      targetCategoryId && candidate.categoryId === targetCategoryId ? 15 : 0;
    const sameVariantBoost =
      currentItem?.variantGroupId &&
      candidate.variantGroupId &&
      candidate.variantGroupId === currentItem.variantGroupId
        ? 10
        : 0;
    const boostedScore =
      Math.round(Math.min(100, Math.max(0, base.score + sameCategoryBoost + sameVariantBoost)) * 10_000) /
      10_000;
    return {
      candidate,
      result: {
        ...base,
        score: boostedScore,
      },
    };
  });

  scored.sort(compareScoredEntries);
  const ranked = filterOutExcludedIds(
    scored.map((e) => toRankedListingItem(e)),
    [cleanCurrentItemId, ...(input.excludeItemIds || [])]
  );

  const deduped = dedupeBeforeSlice(ranked, 'by_id');
  const shelfLimit = Math.min(
    config.maxShelfItems,
    Math.max(1, Math.floor(input.limit ?? config.maxShelfItems))
  );
  return deduped.slice(0, shelfLimit);
}

/**
 * Shelf 5: Fast Acceptance shelf prioritizing reliable stores (high storeAcceptanceRate)
 * and faster pickup/turnaround times within the active town.
 */
export async function getFastAcceptanceShelf(input: ShelfQueryInput): Promise<RankedListingItem[]> {
  const cleanCityId = sanitizeCityId(input.cityId);
  if (!cleanCityId) return [];

  const { config, candidates, nowMs } = await resolveRankingContext({
    ...input,
    userId: null,
    userSignals: null,
  });
  if (candidates.length === 0) return [];

  const highReliability = candidates.filter((c) => c.storeAcceptanceRate >= 0.7);
  const pool = highReliability.length > 0 ? highReliability : candidates;

  const townMaxLogPopularity = computeTownMaxLogPopularity(pool, { nowMs });
  const scored: ScoredCandidateEntry[] = pool.map((candidate) => ({
    candidate,
    result: calculateListingScore(candidate, {
      cityId: cleanCityId,
      timezone: config.timezone,
      config,
      userSignals: null,
      townMaxLogPopularity,
      nowMs,
    }),
  }));

  scored.sort((a, b) => {
    const rateDiff = b.candidate.storeAcceptanceRate - a.candidate.storeAcceptanceRate;
    if (Math.abs(rateDiff) > 0.02) return rateDiff;
    const prepA = Number(a.candidate.sourceStore.pickupPrepMinutes ?? 15);
    const prepB = Number(b.candidate.sourceStore.pickupPrepMinutes ?? 15);
    if (prepA !== prepB) return prepA - prepB;
    return compareScoredEntries(a, b);
  });

  const ranked = filterOutExcludedIds(
    scored.map((e) => toRankedListingItem(e)),
    input.excludeItemIds
  );
  const deduped = dedupeBeforeSlice(
    ranked,
    input.storeId || input.activeCartStoreId ? 'by_id' : 'by_master_or_id'
  );
  const shelfLimit = Math.min(
    config.maxShelfItems,
    Math.max(1, Math.floor(input.limit ?? config.maxShelfItems))
  );
  return deduped.slice(0, shelfLimit);
}

/**
 * Shelf 6: New in Town shelf showing newly listed eligible items (<= newItemDays with verified images).
 */
export async function getNewInTownShelf(input: ShelfQueryInput): Promise<RankedListingItem[]> {
  const cleanCityId = sanitizeCityId(input.cityId);
  if (!cleanCityId) return [];

  const { config, candidates, nowMs } = await resolveRankingContext({
    ...input,
    userId: null,
    userSignals: null,
  });
  if (candidates.length === 0) return [];

  const eligibleNew = candidates.filter((c) =>
    isEligibleNewItem(c, config.newItemDays, nowMs)
  );
  if (eligibleNew.length === 0) return [];

  const townMaxLogPopularity = computeTownMaxLogPopularity(eligibleNew, { nowMs });
  const scored: ScoredCandidateEntry[] = eligibleNew.map((candidate) => ({
    candidate,
    result: calculateListingScore(candidate, {
      cityId: cleanCityId,
      timezone: config.timezone,
      config,
      userSignals: null,
      townMaxLogPopularity,
      nowMs,
    }),
  }));

  scored.sort((a, b) => {
    const tsA = Date.parse(a.candidate.createdAt || a.candidate.updatedAt || '') || 0;
    const tsB = Date.parse(b.candidate.createdAt || b.candidate.updatedAt || '') || 0;
    const dayDiff = Math.floor(tsB / DAY_MS) - Math.floor(tsA / DAY_MS);
    if (dayDiff !== 0) return dayDiff;
    return compareScoredEntries(a, b);
  });

  const ranked = filterOutExcludedIds(
    scored.map((e) => toRankedListingItem(e)),
    input.excludeItemIds
  );
  const deduped = dedupeBeforeSlice(
    ranked,
    input.storeId || input.activeCartStoreId ? 'by_id' : 'by_master_or_id'
  );
  const shelfLimit = Math.min(
    config.maxShelfItems,
    Math.max(1, Math.floor(input.limit ?? config.maxShelfItems))
  );
  return deduped.slice(0, shelfLimit);
}

export {
  rankStoresForUser,
  evaluateStoreScoreForUser,
  type RankStoresForUserOptions,
  type StoreRankingScoreDetails,
  type StoreRankingUserProfile,
} from './storeRanking';


