import type { SellerPlan } from '@/lib/plans/entitlements';

export type LoyaltyRewardType = 'flat' | 'percent';

export interface StoreLoyaltyConfig {
  enabled: boolean;
  stampsRequired: number;
  minOrderAmount: number;
  rewardType: LoyaltyRewardType;
  rewardValue: number;
  maxDiscountAmount?: number;
  expiryDays: number;
}

export interface LoyaltyCardRecord {
  id: string;
  storeId: string;
  buyerUid: string;
  stamps: number;
  stampsRequired: number;
  rewardReady: boolean;
  lastStampDateIst: string;
  expiresAt: string;
  updatedAt: string;
  storeName?: { en?: string; kn?: string };
  buyerName?: string;
  buyerPhone?: string;
}

export const STARTER_PRESET_REWARDS = [25, 50] as const;

export const DEFAULT_LOYALTY_CONFIG: StoreLoyaltyConfig = {
  enabled: false,
  stampsRequired: 5,
  minOrderAmount: 200,
  rewardType: 'flat',
  rewardValue: 25,
  expiryDays: 60,
};

export function getIstDateKey(now: Date = new Date()): string {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + istOffsetMs).toISOString().slice(0, 10);
}

export function buildLoyaltyCardDocId(storeId: string, buyerUid: string): string {
  const safeStore = storeId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const safeBuyer = buyerUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return `${safeStore}_${safeBuyer}`;
}

export function normalizeLoyaltyConfigForPlan(
  raw: unknown,
  plan: SellerPlan
): StoreLoyaltyConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const enabled = src.enabled === true;

  if (plan === 'STARTER') {
    const rawVal = Number(src.rewardValue);
    const rewardValue = STARTER_PRESET_REWARDS.includes(rawVal as 25 | 50) ? rawVal : 25;
    return {
      enabled,
      stampsRequired: 5,
      minOrderAmount: 200,
      rewardType: 'flat',
      rewardValue,
      expiryDays: 60,
    };
  }

  const rawStamps = Number(src.stampsRequired);
  const stampsRequired = Number.isFinite(rawStamps)
    ? Math.max(3, Math.min(10, Math.round(rawStamps)))
    : 5;

  const rawMin = Number(src.minOrderAmount);
  const minOrderAmount = Number.isFinite(rawMin)
    ? Math.max(0, Math.min(5000, Math.round(rawMin)))
    : 200;

  const rewardType: LoyaltyRewardType = src.rewardType === 'percent' ? 'percent' : 'flat';
  const rawReward = Number(src.rewardValue);
  const rewardValue =
    rewardType === 'percent'
      ? Number.isFinite(rawReward)
        ? Math.max(5, Math.min(25, Math.round(rawReward)))
        : 10
      : Number.isFinite(rawReward)
        ? Math.max(20, Math.min(100, Math.round(rawReward)))
        : 50;

  const rawMax = Number(src.maxDiscountAmount);
  const maxDiscountAmount =
    rewardType === 'percent'
      ? Number.isFinite(rawMax)
        ? Math.max(20, Math.min(200, Math.round(rawMax)))
        : 100
      : undefined;

  const rawExpiry = Number(src.expiryDays);
  const expiryDays = Number.isFinite(rawExpiry)
    ? Math.max(14, Math.min(180, Math.round(rawExpiry)))
    : 60;

  return {
    enabled,
    stampsRequired,
    minOrderAmount,
    rewardType,
    rewardValue,
    ...(maxDiscountAmount !== undefined ? { maxDiscountAmount } : {}),
    expiryDays,
  };
}

export function isLoyaltyCardExpired(expiresAt: string | undefined, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  return Number.isFinite(parsed) && parsed <= nowMs;
}

/**
 * Pure closed-loop seller-funded discount calculator (zero cash-out / wallet value).
 */
export function computeClosedLoopLoyaltyDiscount(params: {
  config: StoreLoyaltyConfig | null | undefined;
  card: Pick<LoyaltyCardRecord, 'rewardReady' | 'expiresAt'> | null | undefined;
  orderSubtotal: number;
  nowMs?: number;
}): { eligible: boolean; discountAmount: number } {
  const { config, card, orderSubtotal } = params;
  const nowMs = params.nowMs ?? Date.now();
  if (!config || !config.enabled || !card || !card.rewardReady) {
    return { eligible: false, discountAmount: 0 };
  }
  if (isLoyaltyCardExpired(card.expiresAt, nowMs)) {
    return { eligible: false, discountAmount: 0 };
  }
  if (!Number.isFinite(orderSubtotal) || orderSubtotal < config.minOrderAmount) {
    return { eligible: false, discountAmount: 0 };
  }

  let rawDiscount = 0;
  if (config.rewardType === 'percent') {
    rawDiscount = Math.round((orderSubtotal * config.rewardValue) / 100);
    const cap = Math.max(20, Number(config.maxDiscountAmount || 100));
    rawDiscount = Math.min(rawDiscount, cap);
  } else {
    rawDiscount = Math.round(config.rewardValue);
  }

  const discountAmount = Math.max(0, Math.min(Math.round(orderSubtotal), rawDiscount));
  return { eligible: discountAmount > 0, discountAmount };
}

export function formatLoyaltyRewardLabel(
  config: Pick<StoreLoyaltyConfig, 'rewardType' | 'rewardValue' | 'maxDiscountAmount'>,
  locale: 'en' | 'kn' = 'en'
): string {
  if (config.rewardType === 'percent') {
    const cap = config.maxDiscountAmount || 100;
    return locale === 'kn'
      ? `${config.rewardValue}% ರಿಯಾಯಿತಿ (ಗರಿಷ್ಠ ₹${cap})`
      : `${config.rewardValue}% off (up to ₹${cap})`;
  }
  return locale === 'kn' ? `₹${config.rewardValue} ರಿಯಾಯಿತಿ` : `₹${config.rewardValue} off`;
}
