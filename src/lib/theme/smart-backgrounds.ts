import type { CustomerBgTheme, SellerBgTheme } from '@/types/platform';

export type CanonicalCustomerBgTheme =
  | 'shiggaon_ivory'
  | 'warm_market_mesh'
  | 'fresh_mint'
  | 'festival_soft_glow'
  | 'clean_slate'
  | 'classic_paper';

export interface SmartBgPresetMeta<T extends string = string> {
  id: T;
  label: string;
  labelKn: string;
  description: string;
  swatchGradient: string;
  darkSwatchGradient: string;
}

export const CUSTOMER_BG_OVERRIDE_STORAGE_KEY = 'hylodirect:customer_bg_override_v1';
export const SELLER_BG_OVERRIDE_STORAGE_KEY = 'hylodirect:seller_bg_override_v1';

export const CUSTOMER_BG_PRESETS: ReadonlyArray<SmartBgPresetMeta<CanonicalCustomerBgTheme>> = [
  {
    id: 'shiggaon_ivory',
    label: 'Shiggaon Ivory',
    labelKn: 'ಶಿಗ್ಗಾಂವ್ ಐವರಿ',
    description: 'Signature soft ivory with subtle navy & saffron aura.',
    swatchGradient: 'linear-gradient(135deg, #f8f7f3 0%, #eef3fb 55%, #fef6e4 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #0b1120 0%, #172554 60%, #271b07 100%)',
  },
  {
    id: 'warm_market_mesh',
    label: 'Warm Market Mesh',
    labelKn: 'ವಾರ್ಮ್ ಮಾರ್ಕೆಟ್ ಮೆಶ್',
    description: 'Welcoming saffron-and-navy bazaar gradient glow.',
    swatchGradient: 'linear-gradient(135deg, #fbfaf7 0%, #fef3c7 52%, #e0e7ff 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #111827 0%, #291c09 52%, #131c38 100%)',
  },
  {
    id: 'fresh_mint',
    label: 'Fresh Mint Gradient',
    labelKn: 'ಫ್ರೆಶ್ ಮಿಂಟ್',
    description: 'Crisp farm-fresh emerald tint for daily produce & kirana.',
    swatchGradient: 'linear-gradient(135deg, #f5faf7 0%, #d1fae5 55%, #eff6ff 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #071512 0%, #064e3b 55%, #0f172a 100%)',
  },
  {
    id: 'festival_soft_glow',
    label: 'Festival Soft Glow',
    labelKn: 'ಹಬ್ಬದ ಸಾಫ್ಟ್ ಗ್ಲೋ',
    description: 'Warm festive marigold & rose ambiance.',
    swatchGradient: 'linear-gradient(135deg, #fffaf5 0%, #fde68a 48%, #fce7f3 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #1a0f18 0%, #3b1d0a 52%, #2b1224 100%)',
  },
  {
    id: 'clean_slate',
    label: 'Clean Slate',
    labelKn: 'ಕ್ಲೀನ್ ಸ್ಲೇಟ್',
    description: 'Balanced cool slate mesh with high visual clarity.',
    swatchGradient: 'linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 55%, #f8fafc 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #020617 0%, #0f172a 55%, #1e293b 100%)',
  },
  {
    id: 'classic_paper',
    label: 'Classic Paper',
    labelKn: 'ಕ್ಲಾಸಿಕ್ ಪೇಪರ್',
    description: 'Solid distraction-free neutral surface.',
    swatchGradient: 'linear-gradient(135deg, #f8fafc 0%, #ffffff 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #090d16 0%, #111827 100%)',
  },
];

export const SELLER_BG_PRESETS: ReadonlyArray<SmartBgPresetMeta<SellerBgTheme>> = [
  {
    id: 'merchant_slate',
    label: 'Merchant Slate',
    labelKn: 'ಮರ್ಚೆಂಟ್ ಸ್ಲೇಟ್',
    description: 'Focused slate workspace with subtle indigo & amber depth.',
    swatchGradient: 'linear-gradient(135deg, #f4f6fa 0%, #e2e8f0 55%, #eff6ff 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #090e1a 0%, #0f172a 60%, #1e293b 100%)',
  },
  {
    id: 'trust_blue_mist',
    label: 'Trust Blue Mist',
    labelKn: 'ಟ್ರಸ್ಟ್ ಬ್ಲೂ ಮಿಸ್ಟ್',
    description: 'Calm HyloDirect navy mist for high-focus order handling.',
    swatchGradient: 'linear-gradient(135deg, #f3f7ff 0%, #dbeafe 55%, #fef9c3 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #071024 0%, #172554 55%, #0f172a 100%)',
  },
  {
    id: 'warm_cream',
    label: 'Warm Cream',
    labelKn: 'ವಾರ್ಮ್ ಕ್ರೀಮ್',
    description: 'Gentle warm cream paper easy on the eyes all day.',
    swatchGradient: 'linear-gradient(135deg, #fcfaf5 0%, #fef3c7 55%, #f8fafc 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #16130d 0%, #261f10 55%, #111827 100%)',
  },
  {
    id: 'clean_minimal',
    label: 'Clean Minimal',
    labelKn: 'ಕ್ಲೀನ್ ಮಿನಿಮಲ್',
    description: 'Crisp monochrome surface with zero gradient noise.',
    swatchGradient: 'linear-gradient(135deg, #f8fafc 0%, #ffffff 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #030712 0%, #111827 100%)',
  },
  {
    id: 'fresh_green_accent',
    label: 'Fresh Green Accent',
    labelKn: 'ಫ್ರೆಶ್ ಗ್ರೀನ್',
    description: 'Balanced emerald-tinted surface for store operations.',
    swatchGradient: 'linear-gradient(135deg, #f4faf7 0%, #d1fae5 52%, #f1f5f9 100%)',
    darkSwatchGradient: 'linear-gradient(135deg, #061410 0%, #064e3b 52%, #0f172a 100%)',
  },
];

const CUSTOMER_BG_ALIAS_MAP: Record<string, CanonicalCustomerBgTheme> = {
  shiggaon_ivory: 'shiggaon_ivory',
  smart_mesh: 'shiggaon_ivory',
  warm_market_mesh: 'warm_market_mesh',
  warm_saffron: 'warm_market_mesh',
  fresh_mint: 'fresh_mint',
  festival_soft_glow: 'festival_soft_glow',
  clean_slate: 'clean_slate',
  classic_paper: 'classic_paper',
  crisp_minimal: 'classic_paper',
};

const SELLER_BG_SET = new Set<SellerBgTheme>(SELLER_BG_PRESETS.map((p) => p.id));

export function normalizeCustomerBgTheme(raw: unknown): CanonicalCustomerBgTheme {
  const key = typeof raw === 'string' ? raw.trim() : '';
  return CUSTOMER_BG_ALIAS_MAP[key] || 'shiggaon_ivory';
}

export function isValidCustomerBgThemeInput(raw: unknown): raw is CustomerBgTheme {
  return typeof raw === 'string' && raw.trim() in CUSTOMER_BG_ALIAS_MAP;
}

export function normalizeSellerBgTheme(raw: unknown): SellerBgTheme {
  const key = typeof raw === 'string' ? (raw.trim() as SellerBgTheme) : '';
  return SELLER_BG_SET.has(key as SellerBgTheme) ? (key as SellerBgTheme) : 'trust_blue_mist';
}

export function isValidSellerBgThemeInput(raw: unknown): raw is SellerBgTheme {
  return typeof raw === 'string' && SELLER_BG_SET.has(raw.trim() as SellerBgTheme);
}
