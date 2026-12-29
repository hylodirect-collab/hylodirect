import type { SubscriptionPlan } from '@/types/growth';

export type CanonicalPlanId = 'starter' | 'growth' | 'power';

export const CANONICAL_PLAN_IDS: readonly CanonicalPlanId[] = [
  'starter',
  'growth',
  'power',
] as const;

export const GROWTH_PROMO_COPY = {
  en: 'Reach more customers in town, run offers, and grow daily repeat orders.',
  kn: 'ಪಟ್ಟಣದ ಹೆಚ್ಚು ಗ್ರಾಹಕರನ್ನು ತಲುಪಿ, ಆಫರ್‌ಗಳನ್ನು ನಡೆಸಿ, ದೈನಂದಿನ ಮರು-ಆರ್ಡರ್‌ಗಳನ್ನು ಹೆಚ್ಚಿಸಿ.',
} as const;

export interface PlanDisplayMeta {
  id: CanonicalPlanId;
  tier: 'STARTER' | 'GROWTH' | 'POWER';
  nameEn: string;
  nameKn: string;
  subtitleEn: string;
  subtitleKn: string;
  priceInr: number;
  durationDays: number;
  maxItems: number;
  searchBoostWeight: number;
}

export const PLAN_DISPLAY_META: Record<CanonicalPlanId, PlanDisplayMeta> = {
  starter: {
    id: 'starter',
    tier: 'STARTER',
    nameEn: 'Starter',
    nameKn: 'ಸ್ಟಾರ್ಟರ್',
    subtitleEn: 'Get Your Shop Online',
    subtitleKn: 'ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತನ್ನಿ',
    priceInr: 0,
    durationDays: 365,
    maxItems: 50,
    searchBoostWeight: 1,
  },
  growth: {
    id: 'growth',
    tier: 'GROWTH',
    nameEn: 'Growth',
    nameKn: 'ಗ್ರೋತ್',
    subtitleEn: 'Most Popular for Local Shops',
    subtitleKn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಗೆ ಹೆಚ್ಚು ಜನಪ್ರಿಯ',
    priceInr: 399,
    durationDays: 30,
    maxItems: 350,
    searchBoostWeight: 2,
  },
  power: {
    id: 'power',
    tier: 'POWER',
    nameEn: 'Power',
    nameKn: 'ಪವರ್',
    subtitleEn: 'For Top-Rated & Busy Stores',
    subtitleKn: 'ಹೆಚ್ಚು ರೇಟಿಂಗ್ & ಬ್ಯುಸಿ ಅಂಗಡಿಗಳಿಗೆ',
    priceInr: 599,
    durationDays: 30,
    maxItems: 1000,
    searchBoostWeight: 3,
  },
};

export function normalizeCanonicalPlanId(
  raw: string | null | undefined
): CanonicalPlanId | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (clean === 'starter' || clean.includes('starter')) return 'starter';
  if (clean === 'growth' || clean.includes('growth')) return 'growth';
  if (clean === 'power' || clean.includes('power')) return 'power';
  return null;
}

export function getPlanDisplayName(
  planIdOrTier: string | null | undefined,
  locale: string = 'en'
): string {
  const key = normalizeCanonicalPlanId(planIdOrTier);
  const isKn = locale === 'kn';
  if (!key) return planIdOrTier ? String(planIdOrTier) : isKn ? PLAN_DISPLAY_META.starter.nameKn : PLAN_DISPLAY_META.starter.nameEn;
  return isKn ? PLAN_DISPLAY_META[key].nameKn : PLAN_DISPLAY_META[key].nameEn;
}

export function getPlanSubtitle(
  planIdOrTier: string | null | undefined,
  locale: string = 'en'
): string {
  const key = normalizeCanonicalPlanId(planIdOrTier);
  if (!key) return '';
  return locale === 'kn' ? PLAN_DISPLAY_META[key].subtitleKn : PLAN_DISPLAY_META[key].subtitleEn;
}

export function buildCanonicalDefaultPlans(
  updatedAt: string = new Date().toISOString()
): SubscriptionPlan[] {
  return [
    {
      id: 'starter',
      nameEn: PLAN_DISPLAY_META.starter.nameEn,
      nameKn: PLAN_DISPLAY_META.starter.nameKn,
      priceInr: PLAN_DISPLAY_META.starter.priceInr,
      durationDays: PLAN_DISPLAY_META.starter.durationDays,
      maxItems: PLAN_DISPLAY_META.starter.maxItems,
      searchBoostWeight: PLAN_DISPLAY_META.starter.searchBoostWeight,
      descriptionEn: PLAN_DISPLAY_META.starter.subtitleEn,
      features: [
        'Up to 50 shelf SKUs',
        '1x standard directory visibility',
        '0% commission & direct UPI checkout',
      ],
      displayOrder: 1,
      isDefault: true,
      isActive: true,
      updatedAt,
    },
    {
      id: 'growth',
      nameEn: PLAN_DISPLAY_META.growth.nameEn,
      nameKn: PLAN_DISPLAY_META.growth.nameKn,
      priceInr: PLAN_DISPLAY_META.growth.priceInr,
      durationDays: PLAN_DISPLAY_META.growth.durationDays,
      maxItems: PLAN_DISPLAY_META.growth.maxItems,
      searchBoostWeight: PLAN_DISPLAY_META.growth.searchBoostWeight,
      descriptionEn: `${PLAN_DISPLAY_META.growth.subtitleEn} — ${GROWTH_PROMO_COPY.en}`,
      features: [
        'Up to 350 shelf SKUs',
        '2x customer search & directory boost',
        '3 Months Growth FREE launch offer',
      ],
      displayOrder: 2,
      isDefault: false,
      isActive: true,
      updatedAt,
    },
    {
      id: 'power',
      nameEn: PLAN_DISPLAY_META.power.nameEn,
      nameKn: PLAN_DISPLAY_META.power.nameKn,
      priceInr: PLAN_DISPLAY_META.power.priceInr,
      durationDays: PLAN_DISPLAY_META.power.durationDays,
      maxItems: PLAN_DISPLAY_META.power.maxItems,
      searchBoostWeight: PLAN_DISPLAY_META.power.searchBoostWeight,
      descriptionEn: PLAN_DISPLAY_META.power.subtitleEn,
      features: [
        'Up to 1000 shelf SKUs',
        '3x top spotlight placement slots',
        'Priority onboarding support',
      ],
      displayOrder: 3,
      isDefault: false,
      isActive: true,
      updatedAt,
    },
  ];
}
