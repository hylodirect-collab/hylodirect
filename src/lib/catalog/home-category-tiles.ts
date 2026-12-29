import type { CategoryConfig } from '@/types/admin';
import type { StoreVerticalId } from '@/lib/store/verticals';

export type HomeCategoryIconKey =
  | 'grid'
  | 'shopping_basket'
  | 'sprout'
  | 'apple'
  | 'cake'
  | 'gift'
  | 'pen'
  | 'book'
  | 'gamepad'
  | 'smartphone'
  | 'home'
  | 'utensils'
  | 'flower'
  | 'paw'
  | 'baby'
  | 'megaphone'
  | 'tag';

export interface HomeCategoryTile {
  key: string;
  label: string;
  iconKey: HomeCategoryIconKey;
  /** Non-null when tapping filters Home stores inline by vertical. */
  verticalId: StoreVerticalId | null;
  /** Non-null when tapping routes to `/{locale}/categories/{slug}`. */
  href: string | null;
  /** Optional category slug backing this tile. */
  categorySlug: string | null;
  /** True for the always-pinned Town Hub tile. */
  pinned?: boolean;
}

export interface HomeCategoryLabels {
  all: string;
  kirana: string;
  fresh: string;
  fruits: string;
  bakery: string;
  gifts: string;
  stationery: string;
  books: string;
  toys: string;
  mobile: string;
  home: string;
  townHub: string;
}

interface CuratedTileSpec {
  key: string;
  labelKey: keyof HomeCategoryLabels;
  iconKey: HomeCategoryIconKey;
  /** Optional Firestore category IDs/aliases backing this tile. */
  categoryIds: readonly string[];
  /** Optional Home store vertical for inline filtering when active stores exist. */
  verticalId?: StoreVerticalId;
  /** Default slug to route to if not filtering inline. */
  fallbackSlug?: string;
  /** Core store tiles (All, Kirana, Fresh) stay visible even if no matching category ID exists. */
  alwaysShow?: boolean;
}

/**
 * Curated everyday Home category order:
 * All, Kirana, Fresh, Fruits, Bakery, Gifts, Stationery, Books,
 * followed by optional scroll slots (Toys, Mobile, Home), with Town Hub always pinned.
 */
const CURATED_HOME_SPECS: readonly CuratedTileSpec[] = [
  {
    key: 'all',
    labelKey: 'all',
    iconKey: 'grid',
    categoryIds: [],
    verticalId: 'all',
    alwaysShow: true,
  },
  {
    key: 'kirana',
    labelKey: 'kirana',
    iconKey: 'shopping_basket',
    categoryIds: ['staples-groceries', 'kirana-groceries', 'kirana'],
    verticalId: 'kirana_groceries',
    fallbackSlug: 'all',
    alwaysShow: true,
  },
  {
    key: 'fresh',
    labelKey: 'fresh',
    iconKey: 'sprout',
    categoryIds: ['fresh-vegetables', 'fruits-vegetables', 'farm-fresh'],
    verticalId: 'farm_fresh',
    fallbackSlug: 'fruits',
    alwaysShow: true,
  },
  {
    key: 'fruits',
    labelKey: 'fruits',
    iconKey: 'apple',
    categoryIds: ['fruits'],
    fallbackSlug: 'fruits',
  },
  {
    key: 'bakery-sweets',
    labelKey: 'bakery',
    iconKey: 'cake',
    categoryIds: ['bakery-sweets', 'dairy-bakery'],
    verticalId: 'dairy_bakery',
    fallbackSlug: 'bakery-sweets',
  },
  {
    key: 'gifts',
    labelKey: 'gifts',
    iconKey: 'gift',
    categoryIds: ['gifts'],
    fallbackSlug: 'gifts',
  },
  {
    key: 'stationery',
    labelKey: 'stationery',
    iconKey: 'pen',
    categoryIds: ['stationery'],
    fallbackSlug: 'stationery',
  },
  {
    key: 'books',
    labelKey: 'books',
    iconKey: 'book',
    categoryIds: ['books'],
    fallbackSlug: 'books',
  },
  {
    key: 'toys-games',
    labelKey: 'toys',
    iconKey: 'gamepad',
    categoryIds: ['toys-games'],
    fallbackSlug: 'toys-games',
  },
  {
    key: 'mobile-accessories',
    labelKey: 'mobile',
    iconKey: 'smartphone',
    categoryIds: ['mobile-accessories'],
    fallbackSlug: 'mobile-accessories',
  },
  {
    key: 'home-kitchen',
    labelKey: 'home',
    iconKey: 'home',
    categoryIds: ['home-kitchen'],
    fallbackSlug: 'home-kitchen',
  },
];

const ICON_KEY_MAP: Record<string, HomeCategoryIconKey> = {
  grid: 'grid',
  shopping_basket: 'shopping_basket',
  sprout: 'sprout',
  apple: 'apple',
  cake: 'cake',
  gift: 'gift',
  pen: 'pen',
  book: 'book',
  gamepad: 'gamepad',
  smartphone: 'smartphone',
  home: 'home',
  utensils: 'utensils',
  flower: 'flower',
  paw: 'paw',
  baby: 'baby',
  megaphone: 'megaphone',
};

function resolveIconKey(rawKey?: string, fallback: HomeCategoryIconKey = 'tag'): HomeCategoryIconKey {
  if (!rawKey) return fallback;
  return ICON_KEY_MAP[rawKey.trim().toLowerCase()] || fallback;
}

function buildCategoryRoute(locale: 'en' | 'kn', slug: string): string {
  const clean = slug.trim().toLowerCase();
  if (!clean || clean === 'all') return `/${locale}/categories`;
  return `/${locale}/categories/${encodeURIComponent(clean)}`;
}

/**
 * Builds the scrollable Home category strip tiles plus the always-pinned Town Hub tile.
 * - Never hides curated or `showOnHome: true` tiles because of 0 items in a pilot town.
 * - Respects explicit `isActive === false` on Firestore category documents.
 * - Filters inline on Home when a tile maps to an active store vertical (`All`, `Kirana`,
 *   `Fresh`, `Bakery`); otherwise routes directly to `/{locale}/categories/{slug}` which
 *   shows the calm "Coming soon in {townName}" state when empty.
 */
export function buildHomeCategoryTiles(params: {
  categories: readonly CategoryConfig[];
  storeCounts: ReadonlyMap<StoreVerticalId, number>;
  locale: 'en' | 'kn';
  labels: HomeCategoryLabels;
  hasUrgentAlert: boolean;
}): {
  tiles: HomeCategoryTile[];
  townHubTile: HomeCategoryTile;
} {
  const { categories, storeCounts, locale, labels, hasUrgentAlert } = params;
  const isKn = locale === 'kn';

  const byId = new Map<string, CategoryConfig>();
  for (const cat of categories) {
    if (!cat?.id) continue;
    byId.set(cat.id.trim().toLowerCase(), cat);
  }

  const usedCategoryIds = new Set<string>();
  const tiles: HomeCategoryTile[] = [];

  for (const spec of CURATED_HOME_SPECS) {
    const matchedCat = spec.categoryIds
      .map((id) => byId.get(id.toLowerCase()))
      .find((cat): cat is CategoryConfig => Boolean(cat));

    // Respect explicit admin deactivation of a backing Firestore category.
    if (matchedCat && matchedCat.isActive === false && !spec.alwaysShow) {
      usedCategoryIds.add(matchedCat.id.trim().toLowerCase());
      continue;
    }

    if (matchedCat) {
      usedCategoryIds.add(matchedCat.id.trim().toLowerCase());
    }

    const activeVertical =
      spec.verticalId && (spec.verticalId === 'all' || (storeCounts.get(spec.verticalId) || 0) > 0)
        ? spec.verticalId
        : null;

    const slug = matchedCat?.id || spec.fallbackSlug || null;
    const isInline = activeVertical !== null;

    tiles.push({
      key: spec.key,
      label: labels[spec.labelKey],
      iconKey: resolveIconKey(matchedCat?.iconKey, spec.iconKey),
      verticalId: isInline ? activeVertical : null,
      href: isInline ? null : buildCategoryRoute(locale, slug || 'all'),
      categorySlug: slug,
    });
  }

  // Append any extra Firestore categories marked `showOnHome: true` (ordered by sortOrder).
  const extraHomeCategories = categories
    .filter((cat) => {
      if (!cat?.id || cat.isActive === false || cat.showOnHome !== true) return false;
      return !usedCategoryIds.has(cat.id.trim().toLowerCase());
    })
    .sort((a, b) => Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99));

  for (const cat of extraHomeCategories) {
    const slug = cat.id.trim().toLowerCase();
    const label = (isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en || cat.id;
    tiles.push({
      key: slug,
      label,
      iconKey: resolveIconKey(cat.iconKey, 'tag'),
      verticalId: null,
      href: buildCategoryRoute(locale, slug),
      categorySlug: slug,
    });
  }

  const townHubTile: HomeCategoryTile = {
    key: 'town_hub',
    label: labels.townHub,
    iconKey: 'megaphone',
    verticalId: null,
    href: hasUrgentAlert ? `/${locale}/town-hub?tab=alert` : `/${locale}/town-hub`,
    categorySlug: null,
    pinned: true,
  };

  return { tiles, townHubTile };
}
