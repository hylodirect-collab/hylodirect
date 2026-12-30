export type SellerPlan = 'STARTER' | 'GROWTH' | 'POWER';

export const SELLER_PLANS: readonly SellerPlan[] = ['STARTER', 'GROWTH', 'POWER'] as const;

export const PLAN_RANK: Record<SellerPlan, number> = {
  STARTER: 0,
  GROWTH: 1,
  POWER: 2,
};

export interface FeatureRule {
  enabled: boolean; // global kill-switch
  minPlan: SellerPlan; // minimum tier required
  quotas?: Partial<Record<SellerPlan, number>>; // optional monthly quota (-1 = unlimited)
  labelEn: string;
  labelKn: string;
}

export type FeatureKey =
  | 'storefront'
  | 'barcode_scanner'
  | 'direct_upi'
  | 'normal_studio_shot'
  | 'store_theme'
  | 'whatsapp_poster'
  | 'store_coupons'
  | 'ai_studio_shot'
  | 'plan_boost'
  | 'bulk_csv_update'
  | 'combo_bundles'
  | 'thermal_receipt'
  | 'staff_logins'
  | 'advanced_analytics'
  | 'scheduled_preorders';

export type PlanFeaturesMap = Record<FeatureKey, FeatureRule>;

export interface PlanFeaturesConfig {
  features: PlanFeaturesMap;
  updatedAt?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
}

export const PLAN_CONFIG_COLLECTION = 'plan_config';
export const PLAN_FEATURES_DOC_ID = 'features';

/**
 * Default HyloDirect 3-tier feature-gating matrix.
 * - All currently shipped core selling flows default to `minPlan: 'STARTER'` & `enabled: true`
 *   so active pilot shops are never disrupted.
 * - Planned Growth/Power scale features default to `enabled: false` until built.
 */
export const DEFAULT_FEATURE_RULES: PlanFeaturesMap = {
  // Core selling (shipped pilot flows — STARTER, enabled)
  storefront: {
    enabled: true,
    minPlan: 'STARTER',
    labelEn: 'Online Storefront & Catalogue',
    labelKn: 'ಆನ್‌ಲೈನ್ ಅಂಗಡಿ & ಕ್ಯಾಟಲಾಗ್',
  },
  barcode_scanner: {
    enabled: true,
    minPlan: 'STARTER',
    labelEn: 'Barcode Scanner & Lookup',
    labelKn: 'ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನರ್ & ಹುಡುಕಾಟ',
  },
  direct_upi: {
    enabled: true,
    minPlan: 'STARTER',
    labelEn: 'Direct UPI & Shop QR Payments',
    labelKn: 'ನೇರ UPI & ಅಂಗಡಿ QR ಪಾವತಿ',
  },
  normal_studio_shot: {
    enabled: true,
    minPlan: 'STARTER',
    labelEn: 'Normal Studio Shot (Free Cutout)',
    labelKn: 'ಸಾಮಾನ್ಯ ಸ್ಟುಡಿಯೋ ಶಾಟ್ (ಉಚಿತ)',
  },

  // Growth & media (currently live features stay STARTER by default; quotas configurable)
  store_theme: {
    enabled: true,
    minPlan: 'STARTER',
    labelEn: 'Custom Store Theme & Accent',
    labelKn: 'ಅಂಗಡಿ ಥೀಮ್ & ಬಣ್ಣ',
  },
  whatsapp_poster: {
    enabled: true,
    minPlan: 'STARTER',
    quotas: { STARTER: 5, GROWTH: 30, POWER: -1 },
    labelEn: 'WhatsApp Offer Posters',
    labelKn: 'WhatsApp ಆಫರ್ ಪೋಸ್ಟರ್‌ಗಳು',
  },
  store_coupons: {
    enabled: true,
    minPlan: 'STARTER',
    quotas: { STARTER: 1, GROWTH: 10, POWER: -1 },
    labelEn: 'Store-Specific Coupons',
    labelKn: 'ಅಂಗಡಿ ಕೂಪನ್‌ಗಳು',
  },
  ai_studio_shot: {
    enabled: true,
    minPlan: 'STARTER',
    quotas: { STARTER: 5, GROWTH: 25, POWER: 100 },
    labelEn: 'AI Studio Shot Enhancement',
    labelKn: 'AI ಸ್ಟುಡಿಯೋ ಶಾಟ್ ಸುಧಾರಣೆ',
  },
  plan_boost: {
    enabled: false,
    minPlan: 'GROWTH',
    labelEn: 'Ranking Search Boost',
    labelKn: 'ಹುಡುಕಾಟ ರ‍್ಯಾಂಕಿಂಗ್ ಬೂಸ್ಟ್',
  },

  // Scale ops (planned — disabled by default until built)
  bulk_csv_update: {
    enabled: false,
    minPlan: 'GROWTH',
    labelEn: 'Bulk CSV Stock & Price Update',
    labelKn: 'ಬಲ್ಕ್ CSV ಸ್ಟಾಕ್ & ಬೆಲೆ ನವೀಕರಣ',
  },
  combo_bundles: {
    enabled: false,
    minPlan: 'GROWTH',
    quotas: { STARTER: 0, GROWTH: 10, POWER: -1 },
    labelEn: 'Combo Bundles & Kits',
    labelKn: 'ಕಾಂಬೊ ಬಂಡಲ್‌ಗಳು & ಕಿಟ್‌ಗಳು',
  },
  thermal_receipt: {
    enabled: false,
    minPlan: 'GROWTH',
    labelEn: 'Thermal Printer Receipt',
    labelKn: 'ಥರ್ಮಲ್ ಪ್ರಿಂಟರ್ ರಸೀದಿ',
  },
  staff_logins: {
    enabled: false,
    minPlan: 'POWER',
    quotas: { STARTER: 1, GROWTH: 2, POWER: 10 },
    labelEn: 'Multi-Staff Counter Logins',
    labelKn: 'ಸಿಬ್ಬಂದಿ ಕೌಂಟರ್ ಲಾಗಿನ್‌ಗಳು',
  },
  advanced_analytics: {
    enabled: false,
    minPlan: 'POWER',
    labelEn: 'Advanced Sales Analytics',
    labelKn: 'ಮುಂದುವರಿದ ಮಾರಾಟ ವಿಶ್ಲೇಷಣೆ',
  },
  scheduled_preorders: {
    enabled: false,
    minPlan: 'POWER',
    labelEn: 'Scheduled Pre-Orders',
    labelKn: 'ನಿಗದಿತ ಪೂರ್ವ-ಆರ್ಡರ್‌ಗಳು',
  },
};

export const FEATURE_KEYS = Object.keys(DEFAULT_FEATURE_RULES) as FeatureKey[];

export function isSellerPlan(value: unknown): value is SellerPlan {
  return value === 'STARTER' || value === 'GROWTH' || value === 'POWER';
}

export function isValidQuotaValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= -1 && value <= 100000;
}

export function normalizeFeatureRule(
  key: FeatureKey,
  raw: unknown
): FeatureRule {
  const def = DEFAULT_FEATURE_RULES[key];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...def,
      ...(def.quotas ? { quotas: { ...def.quotas } } : {}),
    };
  }
  const src = raw as Record<string, unknown>;
  const enabled = typeof src.enabled === 'boolean' ? src.enabled : def.enabled;
  const minPlan: SellerPlan = isSellerPlan(src.minPlan) ? src.minPlan : def.minPlan;
  const labelEn =
    typeof src.labelEn === 'string' && src.labelEn.trim()
      ? src.labelEn.trim().slice(0, 80)
      : def.labelEn;
  const labelKn =
    typeof src.labelKn === 'string' && src.labelKn.trim()
      ? src.labelKn.trim().slice(0, 80)
      : def.labelKn;

  let quotas: Partial<Record<SellerPlan, number>> | undefined;
  if (src.quotas && typeof src.quotas === 'object' && !Array.isArray(src.quotas)) {
    const qSrc = src.quotas as Record<string, unknown>;
    const next: Partial<Record<SellerPlan, number>> = {};
    for (const plan of SELLER_PLANS) {
      if (qSrc[plan] !== undefined && qSrc[plan] !== null && qSrc[plan] !== '') {
        const num = Number(qSrc[plan]);
        if (isValidQuotaValue(num)) {
          next[plan] = num;
        }
      } else if (def.quotas && def.quotas[plan] !== undefined) {
        next[plan] = def.quotas[plan];
      }
    }
    if (Object.keys(next).length > 0) quotas = next;
  } else if (def.quotas) {
    quotas = { ...def.quotas };
  }

  return {
    enabled,
    minPlan,
    ...(quotas ? { quotas } : {}),
    labelEn,
    labelKn,
  };
}

export function normalizePlanFeaturesConfig(raw: unknown): PlanFeaturesConfig {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  const rawFeatures =
    src.features && typeof src.features === 'object' && !Array.isArray(src.features)
      ? (src.features as Record<string, unknown>)
      : src;

  const features = {} as PlanFeaturesMap;
  for (const key of FEATURE_KEYS) {
    features[key] = normalizeFeatureRule(key, rawFeatures[key]);
  }

  return {
    features,
    ...(typeof src.updatedAt === 'string' ? { updatedAt: src.updatedAt } : {}),
    ...(typeof src.updatedByUid === 'string' ? { updatedByUid: src.updatedByUid } : {}),
    ...(typeof src.updatedByEmail === 'string' ? { updatedByEmail: src.updatedByEmail } : {}),
  };
}

export interface StorePlanLike {
  subscriptionPlanId?: string | null;
  planTier?: string | null;
  planOverride?: string | null;
  planOverrideUntil?: string | number | { toDate?: () => Date; seconds?: number; _seconds?: number } | null;
  foundingSeller?: boolean | null;
  snapshotLimits?: { planId?: string | null } | null;
}

function parseExpiryMs(raw: StorePlanLike['planOverrideUntil']): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'object') {
    if (typeof raw.toDate === 'function') {
      const ms = raw.toDate().getTime();
      return Number.isFinite(ms) ? ms : null;
    }
    const sec = raw.seconds ?? raw._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) return sec * 1000;
  }
  return null;
}

function mapPlanIdToTier(raw: string | null | undefined): SellerPlan | null {
  if (!raw) return null;
  const clean = raw.trim().toUpperCase();
  if (clean === 'POWER' || clean.includes('POWER')) return 'POWER';
  if (clean === 'GROWTH' || clean.includes('GROWTH')) return 'GROWTH';
  if (clean === 'STARTER' || clean.includes('STARTER')) return 'STARTER';
  return null;
}

/**
 * Resolves a store's effective SellerPlan tier:
 * 1. Respects active `store.planOverride` (until `planOverrideUntil`, if set).
 * 2. Protects `store.foundingSeller` pilot shops at minimum `GROWTH` grace tier.
 * 3. Falls back to `store.planTier`, `store.subscriptionPlanId`, `snapshotLimits.planId`, or `'STARTER'`.
 */
export function resolveEffectivePlan(
  store: StorePlanLike | null | undefined,
  now: Date | number = Date.now()
): SellerPlan {
  if (!store) return 'STARTER';
  const nowMs = now instanceof Date ? now.getTime() : now;

  // 1. Active explicit Admin override
  const overrideTier = isSellerPlan(store.planOverride?.trim().toUpperCase())
    ? (store.planOverride!.trim().toUpperCase() as SellerPlan)
    : mapPlanIdToTier(store.planOverride);
  if (overrideTier) {
    const expiryMs = parseExpiryMs(store.planOverrideUntil);
    if (expiryMs === null || nowMs <= expiryMs) {
      return overrideTier;
    }
  }

  // 2. Base subscribed tier
  let resolved: SellerPlan =
    mapPlanIdToTier(store.planTier) ||
    mapPlanIdToTier(store.subscriptionPlanId) ||
    mapPlanIdToTier(store.snapshotLimits?.planId) ||
    'STARTER';

  // 3. Founding pilot seller grace floor (never rug-pull early shops)
  if (store.foundingSeller === true && PLAN_RANK[resolved] < PLAN_RANK.GROWTH) {
    resolved = 'GROWTH';
  }

  return resolved;
}

import {
  isPilotFreeActive,
  type GlobalConfig,
  type GlobalFeatureKey,
} from '@/lib/config/globalConfigSchema';

export interface FeatureAccessResult {
  allowed: boolean;
  reason?: 'disabled' | 'plan_required';
  requiredPlan: SellerPlan;
  effectivePlan: SellerPlan;
  quota?: number;
  pilotUnlocked?: boolean;
}

const FEATURE_TO_GLOBAL_KEY: Partial<Record<FeatureKey, GlobalFeatureKey>> = {
  whatsapp_poster: 'offerPosters',
  ai_studio_shot: 'studioPhotoPolish',
  normal_studio_shot: 'studioPhotoPolish',
};

/**
 * Pure helper evaluating whether a US-50 Global Config feature is unlocked for all plans
 * via an active `launch.pilotFreeFeatures` entry (before `promoEndsAt`).
 */
export function isGlobalFeatureUnlocked(
  globalConfig: Pick<GlobalConfig, 'features' | 'launch'> | null | undefined,
  featureKey: GlobalFeatureKey,
  now: Date | number = Date.now()
): { enabled: boolean; pilotFree: boolean } {
  if (!globalConfig) return { enabled: true, pilotFree: false };
  const enabled = globalConfig.features[featureKey] !== false;
  if (!enabled) return { enabled: false, pilotFree: false };
  return {
    enabled: true,
    pilotFree: isPilotFreeActive(globalConfig, featureKey, now),
  };
}

/**
 * Pure entitlement check returning whether a store can use a feature key under the current matrix.
 * When `globalConfig` is provided, features listed in active `launch.pilotFreeFeatures`
 * automatically unlock for all canonical plans until `promoEndsAt`.
 */
export function canUseFeature(
  store: StorePlanLike | null | undefined,
  featureKey: FeatureKey,
  config?: PlanFeaturesConfig | null,
  now: Date | number = Date.now(),
  globalConfig?: Pick<GlobalConfig, 'features' | 'launch'> | null
): FeatureAccessResult {
  const effectivePlan = resolveEffectivePlan(store, now);
  const rule = config?.features?.[featureKey] ?? DEFAULT_FEATURE_RULES[featureKey];
  const requiredPlan: SellerPlan = isSellerPlan(rule?.minPlan) ? rule.minPlan : 'STARTER';
  const quota = rule?.quotas?.[effectivePlan];

  const mappedGlobalKey = FEATURE_TO_GLOBAL_KEY[featureKey];
  if (globalConfig && mappedGlobalKey) {
    const globalState = isGlobalFeatureUnlocked(globalConfig, mappedGlobalKey, now);
    if (!globalState.enabled) {
      return {
        allowed: false,
        reason: 'disabled',
        requiredPlan,
        effectivePlan,
        ...(quota !== undefined ? { quota } : {}),
      };
    }
    if (globalState.pilotFree) {
      return {
        allowed: true,
        requiredPlan,
        effectivePlan,
        pilotUnlocked: true,
        ...(quota !== undefined ? { quota } : {}),
      };
    }
  }

  if (!rule || rule.enabled !== true) {
    return {
      allowed: false,
      reason: 'disabled',
      requiredPlan,
      effectivePlan,
      ...(quota !== undefined ? { quota } : {}),
    };
  }

  if (PLAN_RANK[effectivePlan] < PLAN_RANK[requiredPlan]) {
    return {
      allowed: false,
      reason: 'plan_required',
      requiredPlan,
      effectivePlan,
      ...(quota !== undefined ? { quota } : {}),
    };
  }

  return {
    allowed: true,
    requiredPlan,
    effectivePlan,
    ...(quota !== undefined ? { quota } : {}),
  };
}
