import { resolveEffectivePlan } from '@/lib/plans/entitlements';
import type { BilingualText } from '@/types/admin';
import type { OrderLineItem, SubstituteProposal } from '@/types/order';

export type CanonicalSubstitutePlanId = 'starter' | 'growth' | 'power';

export interface SubstituteCandidateInput {
  id: string;
  storeId: string;
  masterItemId?: string;
  categoryId?: string;
  brand?: string;
  variantGroupId?: string;
  name: BilingualText;
  unit: string;
  imageUrl?: string;
  hasVerifiedImage?: boolean;
  mrp?: number;
  sellingPrice: number;
  stockQty?: number;
  isAvailable?: boolean;
  isDeleted?: boolean;
  status?: string;
}

export interface RankedSubstituteSuggestion {
  storeItemId: string;
  masterItemId: string;
  categoryId: string;
  name: BilingualText;
  unit: string;
  brand?: string;
  imageUrl: string;
  hasVerifiedImage: boolean;
  unitPrice: number;
  mrp: number;
  priceDeltaPerUnit: number;
  priceDeltaInr: number;
  matchReason: 'preferred' | 'brand_variant' | 'category_price';
  score: number;
}

export const SUBSTITUTE_HOLD_WINDOW_MS = 5 * 60_000;
const MIN_MATCH_SCORE = 200;
const MAX_SUGGESTIONS = 3;

export function getCanonicalSubstitutePlan(
  store: Parameters<typeof resolveEffectivePlan>[0]
): CanonicalSubstitutePlanId {
  const tier = resolveEffectivePlan(store);
  if (tier === 'POWER') return 'power';
  if (tier === 'GROWTH') return 'growth';
  return 'starter';
}

function normalizeToken(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Deterministic, zero-AI ranking for in-stock substitute candidates:
 *  (a) Same brand & size/pack variant
 *  (b) Same category within ±15% price
 *  (c) Previously accepted substitute preference (when supplied from store metadata)
 * Strongly prefers `hasVerifiedImage === true`.
 */
export function rankSubstituteCandidates(params: {
  original: Pick<
    OrderLineItem,
    'storeItemId' | 'categoryId' | 'unit' | 'unitPrice' | 'qty'
  > & { brand?: string; variantGroupId?: string };
  candidates: SubstituteCandidateInput[];
  preferredSubstituteId?: string | null;
}): RankedSubstituteSuggestion[] {
  const { original, candidates, preferredSubstituteId } = params;
  const origQty = Math.max(1, Math.floor(Number(original.qty || 1)));
  const origPrice = Number(original.unitPrice || 0);
  const origCategory = normalizeToken(original.categoryId);
  const origBrand = normalizeToken(original.brand);
  const origUnit = normalizeToken(original.unit);
  const origVariant = normalizeToken(original.variantGroupId);
  const preferredId = String(preferredSubstituteId || '').trim();

  const ranked: RankedSubstituteSuggestion[] = [];

  for (const cand of candidates) {
    if (!cand?.id || cand.id === original.storeItemId) continue;
    if (cand.isDeleted === true || cand.isAvailable === false) continue;
    if (cand.status && cand.status !== 'APPROVED') continue;
    if (typeof cand.stockQty === 'number' && cand.stockQty < origQty) continue;

    const unitPrice = Number(cand.sellingPrice ?? 0);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) continue;

    const candCategory = normalizeToken(cand.categoryId);
    const candBrand = normalizeToken(cand.brand);
    const candUnit = normalizeToken(cand.unit);
    const candVariant = normalizeToken(cand.variantGroupId);

    const isPreferred = Boolean(preferredId && cand.id === preferredId);
    const sameBrand = Boolean(origBrand && candBrand && origBrand === candBrand);
    const sameUnit = Boolean(origUnit && candUnit && origUnit === candUnit);
    const sameVariant = Boolean(origVariant && candVariant && origVariant === candVariant);
    const sameCategory = Boolean(origCategory && candCategory && origCategory === candCategory);

    const absDiff = Math.abs(unitPrice - origPrice);
    const relDiff = origPrice > 0 ? absDiff / origPrice : 1;
    const within15Pct = relDiff <= 0.15;
    const within30Pct = relDiff <= 0.3;

    let score = 0;
    let matchReason: RankedSubstituteSuggestion['matchReason'] = 'category_price';

    if (isPreferred) {
      score += 1000;
      matchReason = 'preferred';
    }
    if (sameBrand) {
      score += 300;
      if (!isPreferred) matchReason = 'brand_variant';
    }
    if (sameVariant) {
      score += 150;
      if (!isPreferred) matchReason = 'brand_variant';
    }
    if (sameUnit && (sameBrand || sameCategory || sameVariant)) {
      score += 200;
    }
    if (sameCategory) {
      score += 250;
    }
    if (within15Pct && (sameCategory || sameBrand || sameVariant)) {
      score += 200;
    } else if (within30Pct && (sameCategory || sameBrand || sameVariant)) {
      score += 80;
    }
    if (cand.hasVerifiedImage === true) {
      score += 120;
    }

    if (score < MIN_MATCH_SCORE) continue;

    const priceDeltaPerUnit = Math.round(unitPrice - origPrice);
    const priceDeltaInr = Math.round((unitPrice - origPrice) * origQty);

    ranked.push({
      storeItemId: cand.id,
      masterItemId: cand.masterItemId || cand.id,
      categoryId: cand.categoryId || original.categoryId || '',
      name: cand.name || { en: 'Item', kn: 'ವಸ್ತು' },
      unit: cand.unit || '',
      brand: cand.brand,
      imageUrl: cand.imageUrl || '',
      hasVerifiedImage: cand.hasVerifiedImage === true,
      unitPrice,
      mrp: Number(cand.mrp ?? unitPrice),
      priceDeltaPerUnit,
      priceDeltaInr,
      matchReason,
      score,
    });
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const diffA = Math.abs(a.priceDeltaInr);
    const diffB = Math.abs(b.priceDeltaInr);
    if (diffA !== diffB) return diffA - diffB;
    return String(a.name?.en || '').localeCompare(String(b.name?.en || ''));
  });

  return ranked.slice(0, MAX_SUGGESTIONS);
}

export function isSubstituteExpired(
  proposal: Pick<SubstituteProposal, 'status' | 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  if (proposal.status !== 'PENDING') return false;
  const expMs = Date.parse(proposal.expiresAt);
  return Number.isFinite(expMs) && expMs <= nowMs;
}

export function getSubstituteRemainingSeconds(
  expiresAt: string,
  nowMs = Date.now()
): number {
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return 0;
  return Math.max(0, Math.ceil((expMs - nowMs) / 1000));
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
