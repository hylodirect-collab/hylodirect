import type { PublicStoreSummary } from '@/types/inventory';
import { THEME_PRESETS } from '@/lib/store/theme-guardrails';
import { resolveStoreVertical, type StoreVerticalId } from '@/lib/store/verticals';

export type StorefrontDisplayTemplate =
  | 'rack_spotlight'
  | 'bazaar_grid'
  | 'editorial_hero'
  | 'ledger_list'
  | 'combo_shelf'
  | 'classic_card';

export type TemplateAccentToken = 'navy' | 'gold' | 'emerald' | 'slate';

export type VerticalTemplateMapping = Partial<
  Record<Exclude<StoreVerticalId, 'all'>, StorefrontDisplayTemplate>
>;

export interface DisplayTemplateMeta {
  id: StorefrontDisplayTemplate;
  labelEn: string;
  labelKn: string;
  descriptionEn: string;
  descriptionKn: string;
  bestForEn: string;
}

export const DISPLAY_TEMPLATES_META: ReadonlyArray<DisplayTemplateMeta> = [
  {
    id: 'rack_spotlight',
    labelEn: 'Rack Spotlight',
    labelKn: 'ರ್ಯಾಕ್ ಸ್ಪಾಟ್‌ಲೈಟ್',
    descriptionEn: 'Scroll-snap horizontal rack + active stage card with instant bag add.',
    descriptionKn: 'ಹೊರಿಜಾಂಟಲ್ ರ್ಯಾಕ್ ರೈಲ್ + ತ್ವರಿತ ಬ್ಯಾಗ್ ಸೇರ್ಪಡೆ ಕಾರ್ಡ್.',
    bestForEn: 'Featured picks, snacks & impulse browsing',
  },
  {
    id: 'bazaar_grid',
    labelEn: 'Bazaar Grid',
    labelKn: 'ಬಜಾರ್ ಗ್ರಿಡ್',
    descriptionEn: 'Crisp 2-column mobile grid with savings pill, unit size & stepper.',
    descriptionKn: '2-ಕಾಲಂ ಗ್ರಿಡ್, ಉಳಿತಾಯ ಪಿಲ್, ಗಾತ್ರ ಮತ್ತು ವೇಗದ ಸ್ಟೆಪ್ಪರ್.',
    bestForEn: 'Kirana, dairy & farm fresh produce',
  },
  {
    id: 'editorial_hero',
    labelEn: 'Editorial Hero',
    labelKn: 'ಎಡಿಟೋರಿಯಲ್ ಹೀರೋ',
    descriptionEn: 'Story-led spotlight cards with bilingual intro & full-width CTA.',
    descriptionKn: 'ಕಥೆ ಆಧಾರಿತ ಸ್ಪಾಟ್‌ಲೈಟ್ ಕಾರ್ಡ್ ಮತ್ತು ಪೂರ್ಣ CTA.',
    bestForEn: 'Specialty bakery, artisan & gift shops',
  },
  {
    id: 'ledger_list',
    labelEn: 'Ledger List',
    labelKn: 'ಲೆಡ್ಜರ್ ಪಟ್ಟಿ',
    descriptionEn: 'High-density scannable rows built for fast menus & repeat refills.',
    descriptionKn: 'ಮೆನು ಮತ್ತು ವೇಗದ ಮರು-ಆರ್ಡರ್‌ಗಾಗಿ ಸಾಂದ್ರ ಪಟ್ಟಿ ಸಾಲುಗಳು.',
    bestForEn: 'Hotels & tiffins, pharmacy & hardware',
  },
  {
    id: 'combo_shelf',
    labelEn: 'Combo Shelf',
    labelKn: 'ಕಾಂಬೊ ಶೆಲ್ಫ್',
    descriptionEn: 'Highlights value combos, multi-pack savings & free-delivery meter.',
    descriptionKn: 'ಬಂಡಲ್ ಉಳಿತಾಯ ಮತ್ತು ಉಚಿತ ವಿತರಣಾ ಮಿತಿಯನ್ನು ಎತ್ತಿ ತೋರಿಸುತ್ತದೆ.',
    bestForEn: 'Value packs & family bundles',
  },
  {
    id: 'classic_card',
    labelEn: 'Classic Card',
    labelKn: 'ಕ್ಲಾಸಿಕ್ ಕಾರ್ಡ್',
    descriptionEn: 'Balanced HyloDirect default rows with clean thumbnails and variants.',
    descriptionKn: 'ಸಮತೋಲಿತ ಡೀಫಾಲ್ಟ್ ಕಾರ್ಡ್ ಸಾಲುಗಳು.',
    bestForEn: 'General & multi-vertical stores',
  },
];

const CANONICAL_ACCENT_PRESET_IDS: Record<TemplateAccentToken, string> = {
  navy: 'hylo_navy',
  gold: 'marigold_gold',
  emerald: 'emerald_fresh',
  slate: 'merchant_slate',
};

export const TEMPLATE_ACCENT_META: ReadonlyArray<{
  id: TemplateAccentToken;
  labelEn: string;
  labelKn: string;
  hex: string;
  fgHex: string;
  softHex: string;
}> = (['navy', 'gold', 'emerald', 'slate'] as const).map((token) => {
  const preset =
    THEME_PRESETS.find((p) => p.id === CANONICAL_ACCENT_PRESET_IDS[token]) || THEME_PRESETS[0];
  return {
    id: token,
    labelEn: preset.label,
    labelKn: preset.labelKn,
    hex: preset.accentHex,
    fgHex: preset.accentForegroundHex,
    softHex: preset.softSurfaceHex,
  };
});

export const DEFAULT_VERTICAL_TEMPLATE_MAP: Record<
  Exclude<StoreVerticalId, 'all'>,
  StorefrontDisplayTemplate
> = {
  hotels_tiffins: 'ledger_list',
  kirana_groceries: 'bazaar_grid',
  dairy_bakery: 'bazaar_grid',
  farm_fresh: 'bazaar_grid',
  gifts_novelty: 'classic_card',
  pharmacy_health: 'ledger_list',
  hardware_electricals: 'ledger_list',
  electronics_accessories: 'classic_card',
  stationery_books: 'ledger_list',
  home_general: 'classic_card',
};

const VALID_DISPLAY_TEMPLATES = new Set<StorefrontDisplayTemplate>([
  'rack_spotlight',
  'bazaar_grid',
  'editorial_hero',
  'ledger_list',
  'combo_shelf',
  'classic_card',
]);

const VALID_TEMPLATE_ACCENTS = new Set<TemplateAccentToken>(['navy', 'gold', 'emerald', 'slate']);

export function tryNormalizeDisplayTemplate(val: unknown): StorefrontDisplayTemplate | undefined {
  if (typeof val !== 'string') return undefined;
  const cleaned = val
    .trim()
    .toLowerCase()
    .replace(/^override:\s*/i, '')
    .replace(/[\s-]+/g, '_');
  if (!cleaned || cleaned === 'default' || cleaned === 'auto' || cleaned === 'none') {
    return undefined;
  }
  if (VALID_DISPLAY_TEMPLATES.has(cleaned as StorefrontDisplayTemplate)) {
    return cleaned as StorefrontDisplayTemplate;
  }
  if (cleaned === 'compact_list' || cleaned === 'list') return 'ledger_list';
  if (cleaned === 'grid' || cleaned === '2_col_grid' || cleaned === 'compact_grid') return 'bazaar_grid';
  if (cleaned === 'spotlight' || cleaned === 'rack') return 'rack_spotlight';
  if (cleaned === 'featured_hero' || cleaned === 'hero' || cleaned === 'editorial') return 'editorial_hero';
  if (cleaned === 'combo' || cleaned === 'combos') return 'combo_shelf';
  if (cleaned === 'classic' || cleaned === 'classic_grid' || cleaned === 'default_card') return 'classic_card';
  return undefined;
}

export function isValidDisplayTemplate(val: unknown): val is StorefrontDisplayTemplate {
  return typeof val === 'string' && VALID_DISPLAY_TEMPLATES.has(val as StorefrontDisplayTemplate);
}

export function tryNormalizeTemplateAccent(val: unknown): TemplateAccentToken | undefined {
  if (typeof val !== 'string') return undefined;
  const cleaned = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_TEMPLATE_ACCENTS.has(cleaned as TemplateAccentToken)) {
    return cleaned as TemplateAccentToken;
  }
  if (cleaned === 'hylo_navy') return 'navy';
  if (cleaned === 'marigold_gold' || cleaned === 'hylo_gold') return 'gold';
  if (cleaned === 'local_emerald' || cleaned === 'emerald_fresh') return 'emerald';
  if (cleaned === 'merchant_slate') return 'slate';
  return undefined;
}

export function isValidTemplateAccent(val: unknown): val is TemplateAccentToken {
  return typeof val === 'string' && VALID_TEMPLATE_ACCENTS.has(val as TemplateAccentToken);
}

export function normalizeDisplayTemplate(
  val: unknown,
  fallback: StorefrontDisplayTemplate = 'classic_card'
): StorefrontDisplayTemplate {
  return tryNormalizeDisplayTemplate(val) ?? fallback;
}

export function normalizeTemplateAccent(
  val: unknown,
  fallback: TemplateAccentToken = 'navy'
): TemplateAccentToken {
  return tryNormalizeTemplateAccent(val) ?? fallback;
}

export function mergeVerticalTemplateMap(
  raw?: Record<string, unknown> | null
): Record<Exclude<StoreVerticalId, 'all'>, StorefrontDisplayTemplate> {
  const merged = { ...DEFAULT_VERTICAL_TEMPLATE_MAP };
  if (!raw || typeof raw !== 'object') return merged;
  for (const key of Object.keys(DEFAULT_VERTICAL_TEMPLATE_MAP) as Array<
    Exclude<StoreVerticalId, 'all'>
  >) {
    const candidate = raw[key];
    if (isValidDisplayTemplate(candidate)) {
      merged[key] = candidate;
    }
  }
  return merged;
}

export function resolveSystemDefaultTemplate(
  storeLike: Pick<PublicStoreSummary, 'id' | 'name' | 'storeCategory' | 'topCategoryIds'>,
  adminVerticalMap?: VerticalTemplateMapping | null
): {
  verticalId: StoreVerticalId;
  template: StorefrontDisplayTemplate;
} {
  const rawCategory = `${storeLike.storeCategory || ''} ${storeLike.name?.en || ''}`.toLowerCase();
  const verticalId = resolveStoreVertical(storeLike as PublicStoreSummary);

  // Specialty / gift / artisanal bakery shops default to editorial_hero unless explicitly overridden
  if (
    verticalId !== 'all' &&
    /(specialty|boutique|gift|artisan|craft|patisserie|sweets|cake shop)/.test(rawCategory) &&
    !adminVerticalMap?.[verticalId]
  ) {
    return { verticalId, template: 'editorial_hero' };
  }

  if (verticalId === 'all') {
    return { verticalId, template: 'classic_card' };
  }

  const mapped =
    adminVerticalMap?.[verticalId] || DEFAULT_VERTICAL_TEMPLATE_MAP[verticalId] || 'classic_card';
  return { verticalId, template: mapped };
}

export function resolveActiveDisplayTemplate(params: {
  store: Pick<
    PublicStoreSummary,
    'id' | 'name' | 'storeCategory' | 'topCategoryIds' | 'displayTemplate' | 'adminTemplateOverride'
  >;
  adminVerticalMap?: VerticalTemplateMapping | null;
}): {
  template: StorefrontDisplayTemplate;
  source: 'admin_override' | 'seller' | 'vertical_default' | 'fallback';
  recommendedTemplate: StorefrontDisplayTemplate;
  verticalId: StoreVerticalId;
} {
  const { store, adminVerticalMap } = params;
  const sys = resolveSystemDefaultTemplate(store, adminVerticalMap);

  const normalizedOverride = tryNormalizeDisplayTemplate(store.adminTemplateOverride);
  if (normalizedOverride) {
    return {
      template: normalizedOverride,
      source: 'admin_override',
      recommendedTemplate: sys.template,
      verticalId: sys.verticalId,
    };
  }

  const normalizedSeller = tryNormalizeDisplayTemplate(store.displayTemplate);
  if (normalizedSeller) {
    return {
      template: normalizedSeller,
      source: 'seller',
      recommendedTemplate: sys.template,
      verticalId: sys.verticalId,
    };
  }

  return {
    template: sys.template || 'classic_card',
    source: sys.template === 'classic_card' && sys.verticalId === 'all' ? 'fallback' : 'vertical_default',
    recommendedTemplate: sys.template,
    verticalId: sys.verticalId,
  };
}

export function resolveTemplateAccentPalette(
  accentToken?: TemplateAccentToken | string | null,
  fallbackHex = '#1E3A8A',
  fallbackFgHex = '#FFFFFF',
  fallbackSoftHex = '#EFF6FF'
) {
  const normalizedToken = tryNormalizeTemplateAccent(accentToken);
  if (normalizedToken) {
    const found = TEMPLATE_ACCENT_META.find((a) => a.id === normalizedToken);
    if (found) {
      return {
        id: found.id,
        hex: found.hex,
        fgHex: found.fgHex,
        softHex: found.softHex,
      };
    }
  }
  return {
    id: 'navy' as TemplateAccentToken,
    hex: fallbackHex,
    fgHex: fallbackFgHex,
    softHex: fallbackSoftHex,
  };
}
