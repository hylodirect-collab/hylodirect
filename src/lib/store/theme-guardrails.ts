import type { TemplateAccentToken } from '@/lib/store/display-templates';
import type {
  StoreFontPreset,
  StoreLayoutTemplate,
  StoreThemeConfig,
  StoreThemeStatus,
} from '@/types/phase4';

export interface StoreThemePreset {
  id: string;
  label: string;
  labelKn: string;
  accentHex: string;
  accentForegroundHex: string;
  softSurfaceHex: string;
  templateAccentToken: TemplateAccentToken;
}

const LEGACY_PRESET_ID_ALIASES: Record<string, string> = {
  trust_navy: 'hylo_navy',
  navy: 'hylo_navy',
  amber_bazaar: 'marigold_gold',
  hylo_gold: 'marigold_gold',
  gold: 'marigold_gold',
  fresh_emerald: 'emerald_fresh',
  local_emerald: 'emerald_fresh',
  emerald: 'emerald_fresh',
  charcoal_slate: 'merchant_slate',
  slate: 'merchant_slate',
};

export const THEME_PRESETS: StoreThemePreset[] = [
  {
    id: 'hylo_navy',
    label: 'Hylo Navy',
    labelKn: 'ಹೈಲೋ ನೇವಿ',
    accentHex: '#1E3A8A',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#EFF6FF',
    templateAccentToken: 'navy',
  },
  {
    id: 'marigold_gold',
    label: 'Marigold Gold',
    labelKn: 'ಚೆಂಡು ಹೂವು ಗೋಲ್ಡ್',
    accentHex: '#B45309',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#FFFBEB',
    templateAccentToken: 'gold',
  },
  {
    id: 'emerald_fresh',
    label: 'Fresh Emerald',
    labelKn: 'ಎಮರಾಲ್ಡ್ ಹಸಿರು',
    accentHex: '#065F46',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#ECFDF5',
    templateAccentToken: 'emerald',
  },
  {
    id: 'merchant_slate',
    label: 'Merchant Slate',
    labelKn: 'ಮರ್ಚೆಂಟ್ ಸ್ಲೇಟ್',
    accentHex: '#1E293B',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#F1F5F9',
    templateAccentToken: 'slate',
  },
  {
    id: 'teal_coastal',
    label: 'Coastal Teal',
    labelKn: 'ಕರಾವಳಿ ಟೀಲ್',
    accentHex: '#0F766E',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#F0FDFA',
    templateAccentToken: 'emerald',
  },
  {
    id: 'berry_plum',
    label: 'Berry Artisan',
    labelKn: 'ಬೆರ್ರಿ ಆರ್ಟಿಸನ್',
    accentHex: '#6B21A8',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#FAF5FF',
    templateAccentToken: 'navy',
  },
  {
    id: 'espresso_craft',
    label: 'Warm Espresso',
    labelKn: 'ವಾರ್ಮ್ ಎಸ್ಪ್ರೆಸೊ',
    accentHex: '#431407',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#FFFBEB',
    templateAccentToken: 'gold',
  },
  {
    id: 'crimson_spice',
    label: 'Spice Crimson',
    labelKn: 'ಸ್ಪೈಸ್ ಕ್ರಿಮ್ಸನ್',
    accentHex: '#991B1B',
    accentForegroundHex: '#FFFFFF',
    softSurfaceHex: '#FEF2F2',
    templateAccentToken: 'navy',
  },
];

export const STORE_THEME_PRESETS = THEME_PRESETS;

export function resolveCanonicalThemePreset(
  presetId?: string | null,
  accentHex?: string | null
): StoreThemePreset | undefined {
  const cleanId = (presetId || '').trim().toLowerCase();
  const canonicalId = LEGACY_PRESET_ID_ALIASES[cleanId] || cleanId;
  const byId = THEME_PRESETS.find((p) => p.id === canonicalId);
  if (byId) return byId;
  const cleanHex = (accentHex || '').trim().toUpperCase();
  if (cleanHex) {
    return THEME_PRESETS.find((p) => p.accentHex.toUpperCase() === cleanHex);
  }
  return undefined;
}

export const DEFAULT_STORE_THEME: StoreThemeConfig = {
  presetId: 'hylo_navy',
  accentHex: '#1E3A8A',
  accentForegroundHex: '#FFFFFF',
  softSurfaceHex: '#EFF6FF',
  layoutTemplate: 'classic_grid',
  fontPreset: 'hylo_sans',
  tagline: '',
  story: '',
  highlightBadges: [],
  logoUrl: '',
  coverBannerUrl: '',
  status: 'APPROVED',
  updatedAt: '',
};

export const STORE_HIGHLIGHT_BADGE_SUGGESTIONS = [
  'Fresh Daily',
  'Fast Pickup',
  'Trusted Local',
  'Best Value',
  'Hygienic Pack',
  'Direct Farm',
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(hex: string): boolean {
  return HEX_COLOR_RE.test((hex || '').trim());
}

function channelLuminance(v255: number): number {
  const s = v255 / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(hex: string): number {
  const clean = typeof hex === 'string' ? hex.trim() : '';
  if (!HEX_COLOR_RE.test(clean)) return 0;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const safeA = isValidHexColor(String(hexA || '')) ? String(hexA).trim() : '#1E3A8A';
  const safeB = isValidHexColor(String(hexB || '')) ? String(hexB).trim() : '#FFFFFF';
  const l1 = getRelativeLuminance(safeA);
  const l2 = getRelativeLuminance(safeB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return Math.round(((bright + 0.05) / (dark + 0.05)) * 100) / 100;
}

export function getReadableForegroundHex(bgHex: string): '#FFFFFF' | '#0F172A' {
  const safeBg = isValidHexColor(String(bgHex || '')) ? String(bgHex).trim() : '#1E3A8A';
  const whiteContrast = getContrastRatio(safeBg, '#FFFFFF');
  const darkContrast = getContrastRatio(safeBg, '#0F172A');
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#0F172A';
}

export function normalizeStoreThemeConfig(raw: unknown): StoreThemeConfig {
  const input = raw && typeof raw === 'object' ? (raw as Partial<StoreThemeConfig>) : {};
  const rawPresetId =
    typeof input.presetId === 'string' && input.presetId.trim()
      ? input.presetId.trim().slice(0, 40)
      : DEFAULT_STORE_THEME.presetId;
  const rawAccent = typeof input.accentHex === 'string' ? input.accentHex.trim().toUpperCase() : '';
  const matchedPreset = resolveCanonicalThemePreset(rawPresetId, rawAccent);
  const presetId = matchedPreset?.id || (rawPresetId === 'custom' ? 'custom' : DEFAULT_STORE_THEME.presetId);

  const accentHex = isValidHexColor(rawAccent)
    ? rawAccent
    : matchedPreset?.accentHex || DEFAULT_STORE_THEME.accentHex;

  const computedFg = getReadableForegroundHex(accentHex);
  const accentForegroundHex =
    isValidHexColor(String(input.accentForegroundHex || '')) &&
    getContrastRatio(accentHex, String(input.accentForegroundHex)) >= 4.5
      ? (String(input.accentForegroundHex).trim().toUpperCase() as '#FFFFFF' | '#0F172A')
      : computedFg;

  const softSurfaceHex = isValidHexColor(String(input.softSurfaceHex || ''))
    ? String(input.softSurfaceHex).trim().toUpperCase()
    : matchedPreset?.softSurfaceHex || DEFAULT_STORE_THEME.softSurfaceHex;

  const layoutTemplate: StoreLayoutTemplate = [
    'classic_grid',
    'featured_hero',
    'compact_list',
  ].includes(String(input.layoutTemplate || ''))
    ? (input.layoutTemplate as StoreLayoutTemplate)
    : DEFAULT_STORE_THEME.layoutTemplate;

  const fontPreset: StoreFontPreset = [
    'hylo_sans',
    'editorial_serif',
    'rounded_friendly',
  ].includes(String(input.fontPreset || ''))
    ? (input.fontPreset as StoreFontPreset)
    : DEFAULT_STORE_THEME.fontPreset;

  const status: StoreThemeStatus = [
    'DRAFT',
    'PENDING_REVIEW',
    'APPROVED',
    'CHANGES_REQUESTED',
    'REJECTED',
  ].includes(String(input.status || ''))
    ? (input.status as StoreThemeStatus)
    : DEFAULT_STORE_THEME.status;

  return {
    presetId,
    accentHex,
    accentForegroundHex,
    softSurfaceHex,
    layoutTemplate,
    fontPreset,
    tagline: typeof input.tagline === 'string' ? input.tagline : '',
    story: typeof input.story === 'string' ? input.story : '',
    highlightBadges: Array.isArray(input.highlightBadges)
      ? input.highlightBadges.filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
      : [],
    logoUrl: typeof input.logoUrl === 'string' ? input.logoUrl : '',
    coverBannerUrl: typeof input.coverBannerUrl === 'string' ? input.coverBannerUrl : '',
    status,
    ...(typeof input.moderationNote === 'string' && input.moderationNote
      ? { moderationNote: input.moderationNote }
      : {}),
    ...(typeof input.publishedAt === 'string' && input.publishedAt
      ? { publishedAt: input.publishedAt }
      : {}),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : '',
  };
}

export function sanitizeSafeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/data:text\/html/gi, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeSafeImageUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/v1/media/') || trimmed.startsWith('/assets/')) {
    return trimmed.slice(0, 400);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

export function validateAndSanitizeTheme(
  raw: unknown,
  status: StoreThemeStatus
): {
  theme: StoreThemeConfig;
  errors: string[];
} {
  const errors: string[] = [];
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<StoreThemeConfig>;

  const layoutTemplate: StoreLayoutTemplate = [
    'classic_grid',
    'featured_hero',
    'compact_list',
  ].includes(String(input.layoutTemplate || ''))
    ? (input.layoutTemplate as StoreLayoutTemplate)
    : 'classic_grid';

  const fontPreset: StoreFontPreset = [
    'hylo_sans',
    'editorial_serif',
    'rounded_friendly',
  ].includes(String(input.fontPreset || ''))
    ? (input.fontPreset as StoreFontPreset)
    : 'hylo_sans';

  const presetId = sanitizeSafeText(input.presetId || 'hylo_navy', 40) || 'hylo_navy';
  const matchedPreset = STORE_THEME_PRESETS.find((p) => p.id === presetId);
  const accentHex = isValidHexColor(String(input.accentHex || ''))
    ? String(input.accentHex).trim().toUpperCase()
    : matchedPreset?.accentHex || '#1E3A8A';

  if (!isValidHexColor(accentHex)) {
    errors.push('Invalid hex color format.');
  }

  const accentForegroundHex = getReadableForegroundHex(accentHex);
  const bestAccentContrast = getContrastRatio(accentHex, accentForegroundHex);
  if (bestAccentContrast < 4.5) {
    errors.push(
      `Accent color ${accentHex} fails WCAG AA contrast (${bestAccentContrast}:1). Minimum 4.5:1 required.`
    );
  }

  const softSurfaceHex = isValidHexColor(String(input.softSurfaceHex || ''))
    ? String(input.softSurfaceHex).trim().toUpperCase()
    : matchedPreset?.softSurfaceHex || '#EFF6FF';

  const highlightBadges = Array.isArray(input.highlightBadges)
    ? Array.from(
        new Set(
          input.highlightBadges
            .map((b) => sanitizeSafeText(b, 28))
            .filter(Boolean)
        )
      ).slice(0, 3)
    : [];

  const nowIso = new Date().toISOString();
  return {
    errors,
    theme: {
      presetId,
      accentHex,
      accentForegroundHex,
      softSurfaceHex,
      layoutTemplate,
      fontPreset,
      tagline: sanitizeSafeText(input.tagline, 80),
      story: sanitizeSafeText(input.story, 240),
      highlightBadges,
      logoUrl: sanitizeSafeImageUrl(input.logoUrl),
      coverBannerUrl: sanitizeSafeImageUrl(input.coverBannerUrl),
      status,
      ...(status === 'APPROVED' ? { publishedAt: nowIso } : {}),
      updatedAt: nowIso,
    },
  };
}

export function getStoreFontClass(fontPreset?: StoreFontPreset): string {
  switch (fontPreset) {
    case 'editorial_serif':
      return 'font-serif';
    case 'rounded_friendly':
      return 'font-sans tracking-wide';
    case 'hylo_sans':
    default:
      return 'font-sans';
  }
}
