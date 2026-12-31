import { z } from 'zod';
import rawDefaults from '@/config/global-config.defaults.json';

export const GLOBAL_FEATURE_KEYS = [
  'parchi',
  'voiceInventory',
  'studioPhotoPolish',
  'whatsappInbox',
  'stampCards',
  'offerPosters',
  'usualBaskets',
  'smartSubstitutes',
  'rushMode',
  'pickupCounterMode',
  'townHub',
  'gymsDirectory',
  'functionHalls',
  'priceCompare',
  'billCsvImport',
] as const;

export type GlobalFeatureKey = (typeof GLOBAL_FEATURE_KEYS)[number];

export const CANONICAL_PLAN_KEYS = ['starter', 'growth', 'power'] as const;
export type CanonicalConfigPlanKey = (typeof CANONICAL_PLAN_KEYS)[number];

export const STAMP_CARD_MODES = ['preset', 'custom', 'custom_plus'] as const;
export type StampCardMode = (typeof STAMP_CARD_MODES)[number];

const marketplaceSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9_-]+$/);

const isoTimestampSchema = z
  .string()
  .trim()
  .refine((val) => Number.isFinite(Date.parse(val)), {
    message: 'Must be a valid ISO timestamp string',
  });

export const globalFeaturesSchema = z
  .object({
    parchi: z.boolean(),
    voiceInventory: z.boolean(),
    studioPhotoPolish: z.boolean(),
    whatsappInbox: z.boolean(),
    stampCards: z.boolean(),
    offerPosters: z.boolean(),
    usualBaskets: z.boolean(),
    smartSubstitutes: z.boolean(),
    rushMode: z.boolean(),
    pickupCounterMode: z.boolean(),
    townHub: z.boolean(),
    gymsDirectory: z.boolean(),
    functionHalls: z.boolean(),
    priceCompare: z.boolean(),
    billCsvImport: z.boolean(),
  })
  .strict();

export const globalPlanConfigSchema = z
  .object({
    visible: z.boolean(),
    purchasable: z.boolean(),
    isPopular: z.boolean(),
    priceInr: z.number().finite().min(0).max(50000),
    durationDays: z.number().int().finite().min(1).max(730),
    freeOnLaunch: z.boolean(),
    launchFreeDays: z.number().int().finite().min(0).max(365),
    maxItems: z.number().int().finite().min(1).max(100000),
    monthlyAiPhotoPolish: z.number().int().finite().min(0).max(10000),
    monthlyAiTitleCleanup: z.number().int().finite().min(0).max(50000),
    monthlyParchiScans: z.number().int().finite().min(0).max(50000),
    voiceMutationsAllowed: z.boolean(),
    stampCardMode: z.enum(STAMP_CARD_MODES),
  })
  .strict();

export const townPromoConfigSchema = z
  .object({
    enabled: z.boolean(),
    promoPlan: z.enum(['growth', 'power']),
    mode: z.enum(['first_n_sellers', 'days_from_town_launch', 'both']),
    firstNSellers: z.number().int().finite().min(1).max(500),
    launchWindowDays: z.number().int().finite().min(1).max(365),
    grantDurationType: z.enum(['fixed_town_end', 'rolling_from_approval']),
    rollingFreeDays: z.number().int().finite().min(1).max(365),
  })
  .strict();

export const emptyTownBuyerActionsSchema = z
  .object({
    notifyMeEnabled: z.boolean(),
    inviteShopWhatsappEnabled: z.boolean(),
  })
  .strict();

export const globalConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    features: globalFeaturesSchema,
    businessRules: z
      .object({
        commissionRate: z.number().finite().min(0).max(0.2),
        gracePeriodDays: z.number().int().finite().min(1).max(30),
        priceCompareMarketplaces: z.array(marketplaceSlugSchema).max(20),
        paidPlanBoostEnabled: z.boolean(),
      })
      .strict(),
    plans: z
      .object({
        starter: globalPlanConfigSchema,
        growth: globalPlanConfigSchema,
        power: globalPlanConfigSchema,
      })
      .strict(),
    launch: z
      .object({
        defaultSignupPlan: z.enum(CANONICAL_PLAN_KEYS),
        pilotFreeFeatures: z.array(z.enum(GLOBAL_FEATURE_KEYS)).max(GLOBAL_FEATURE_KEYS.length),
        promoEndsAt: isoTimestampSchema.nullable(),
        showPilotBadge: z.boolean(),
        openStatewideRegistration: z.boolean(),
        minSellersToStartTownClock: z.number().int().finite().min(1).max(20),
        townPromoDefault: townPromoConfigSchema,
        emptyTownBuyerActions: emptyTownBuyerActionsSchema,
      })
      .strict(),
    portalUi: z
      .object({
        defaultLocale: z.enum(['en', 'kn']),
        maintenanceBannerEnabled: z.boolean(),
        maintenanceBannerEn: z.string().max(240),
        maintenanceBannerKn: z.string().max(240),
      })
      .strict(),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    const anyVisible = CANONICAL_PLAN_KEYS.some((key) => cfg.plans[key].visible);
    if (!anyVisible) {
      ctx.addIssue({
        code: 'custom',
        path: ['plans'],
        message: 'At least one canonical plan (starter, growth, or power) must remain visible.',
      });
    }
    if (!cfg.plans[cfg.launch.defaultSignupPlan].visible) {
      ctx.addIssue({
        code: 'custom',
        path: ['launch', 'defaultSignupPlan'],
        message: 'defaultSignupPlan must point to a visible plan.',
      });
    }
  });

export type GlobalConfig = z.infer<typeof globalConfigSchema>;
export type GlobalPlanConfig = z.infer<typeof globalPlanConfigSchema>;

export interface PublicGlobalConfig {
  schemaVersion: 1;
  features: GlobalConfig['features'];
  businessRules: GlobalConfig['businessRules'];
  plans: GlobalConfig['plans'];
  launch: GlobalConfig['launch'];
  portalUi: GlobalConfig['portalUi'];
}

export interface GlobalConfigSnapshot {
  version: number;
  config: GlobalConfig;
  savedAt: string;
  savedByEmail: string;
  note?: string;
}

export interface GlobalConfigDiffEntry {
  path: string;
  before: unknown;
  after: unknown;
}

export const GLOBAL_CONFIG_DEFAULTS: GlobalConfig = globalConfigSchema.parse(rawDefaults);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Recursively merges partial stored overrides onto checked-in defaults so newly
 * introduced config keys always populate cleanly without breaking older docs.
 */
function deepMergeRecords(
  base: Record<string, unknown>,
  override: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const [key, baseValue] of Object.entries(base)) {
    if (!Object.prototype.hasOwnProperty.call(override, key)) continue;
    const overrideValue = override[key];
    if (overrideValue === undefined) continue;
    if (isPlainObject(baseValue) && isPlainObject(overrideValue)) {
      result[key] = deepMergeRecords(baseValue, overrideValue);
    } else if (Array.isArray(baseValue) && Array.isArray(overrideValue)) {
      result[key] = [...overrideValue];
    } else {
      result[key] = overrideValue;
    }
  }
  return result;
}

export function deepMergeGlobalConfig(
  defaults: GlobalConfig,
  overrides: unknown
): GlobalConfig {
  if (!isPlainObject(overrides)) {
    return structuredClone(defaults);
  }
  const merged = deepMergeRecords(
    defaults as unknown as Record<string, unknown>,
    overrides
  );
  const parsed = globalConfigSchema.safeParse(merged);
  if (parsed.success) return parsed.data;
  return structuredClone(defaults);
}

/**
 * Strips any admin-only or internal fields when exposing Global Config to clients.
 */
export function pickPublicGlobalConfig(
  config: GlobalConfig & Record<string, unknown>
): PublicGlobalConfig {
  const safe = globalConfigSchema.safeParse({
    schemaVersion: config.schemaVersion,
    features: config.features,
    businessRules: config.businessRules,
    plans: config.plans,
    launch: config.launch,
    portalUi: config.portalUi,
  });
  const src = safe.success ? safe.data : GLOBAL_CONFIG_DEFAULTS;
  return {
    schemaVersion: src.schemaVersion,
    features: { ...src.features },
    businessRules: {
      ...src.businessRules,
      priceCompareMarketplaces: [...src.businessRules.priceCompareMarketplaces],
    },
    plans: {
      starter: { ...src.plans.starter },
      growth: { ...src.plans.growth },
      power: { ...src.plans.power },
    },
    launch: {
      ...src.launch,
      pilotFreeFeatures: [...src.launch.pilotFreeFeatures],
      townPromoDefault: { ...src.launch.townPromoDefault },
      emptyTownBuyerActions: { ...src.launch.emptyTownBuyerActions },
    },
    portalUi: { ...src.portalUi },
  };
}

/**
 * Returns flat dot-path diffs between two Global Config objects.
 */
export function diffGlobalConfig(
  before: unknown,
  after: unknown,
  prefix = ''
): GlobalConfigDiffEntry[] {
  if (Object.is(before, after)) return [];
  if (Array.isArray(before) && Array.isArray(after)) {
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return [{ path: prefix || 'root', before, after }];
  }
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const diffs: GlobalConfigDiffEntry[] = [];
    for (const key of Array.from(keys).sort()) {
      const nextPath = prefix ? `${prefix}.${key}` : key;
      diffs.push(...diffGlobalConfig(before[key], after[key], nextPath));
    }
    return diffs;
  }
  return [{ path: prefix || 'root', before, after }];
}

/**
 * Checks whether a launch promo window is still active (null promoEndsAt means ongoing).
 */
export function isLaunchPromoActive(
  config: Pick<GlobalConfig, 'launch'>,
  now: Date | number = Date.now()
): boolean {
  const promoEndsAt = config.launch.promoEndsAt;
  if (!promoEndsAt) return true;
  const endMs = Date.parse(promoEndsAt);
  if (!Number.isFinite(endMs)) return false;
  const nowMs = now instanceof Date ? now.getTime() : now;
  return nowMs <= endMs;
}

/**
 * Returns true if the given feature is unlocked free for all plans during the active launch window.
 */
export function isPilotFreeActive(
  config: Pick<GlobalConfig, 'launch'>,
  featureKey: GlobalFeatureKey,
  now: Date | number = Date.now()
): boolean {
  if (!config.launch.pilotFreeFeatures.includes(featureKey)) return false;
  return isLaunchPromoActive(config, now);
}
