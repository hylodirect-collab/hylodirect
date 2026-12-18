import type {
  ProductDiscoveryBadge,
  StorefrontMerchandisingConfig,
  StorefrontSectionRule,
} from '@/types/merchandising';
import type { CatalogSearchItem } from '@/types/inventory';

export const DEFAULT_STOREFRONT_SECTIONS: StorefrontSectionRule[] = [
  {
    id: 'hero_banners',
    enabled: true,
    titleEn: 'Featured Campaigns',
    titleKn: 'ವಿಶೇಷ ಪ್ರಚಾರಗಳು',
    subtitleEn: 'Live neighborhood offers and store spotlights',
    subtitleKn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳ ಲೈವ್ ಕೊಡುಗೆಗಳು',
    maxItems: 6,
  },
  {
    id: 'trusted_stores',
    enabled: true,
    titleEn: 'Shop by Stores',
    titleKn: 'ಅಂಗಡಿಗಳ ಮೂಲಕ ಖರೀದಿಸಿ',
    subtitleEn: 'Trusted neighbourhood shops · Pay UPI only after store acceptance',
    subtitleKn: 'ನಂಬಿಕೆಯ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು · ಆರ್ಡರ್ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿ',
    maxItems: 12,
  },
  {
    id: 'categories',
    enabled: false,
    titleEn: 'Shop by Category',
    titleKn: 'ವರ್ಗಗಳ ಪ್ರಕಾರ ಖರೀದಿಸಿ',
    subtitleEn: 'Tap a category to browse daily essentials',
    subtitleKn: 'ದೈನಂದಿನ ಅಗತ್ಯಗಳನ್ನು ಹುಡುಕಲು ವರ್ಗವನ್ನು ಆರಿಸಿ',
    maxItems: 12,
  },
  {
    id: 'best_value',
    enabled: true,
    titleEn: 'Best Value Picks',
    titleKn: 'ಉತ್ತಮ ಮೌಲ್ಯದ ಆಯ್ಕೆಗಳು',
    subtitleEn: 'Highest savings & everyday value from local shops',
    subtitleKn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ಗರಿಷ್ಠ ಉಳಿತಾಯದ ಉತ್ಪನ್ನಗಳು',
    maxItems: 8,
  },
  {
    id: 'trending_now',
    enabled: true,
    titleEn: 'Trending Now',
    titleKn: 'ಈಗ ಟ್ರೆಂಡಿಂಗ್‌ನಲ್ಲಿದೆ',
    subtitleEn: 'Items gaining orders, views, and cart adds nearby',
    subtitleKn: 'ನಿಮ್ಮ ಸುತ್ತಮುತ್ತ ಹೆಚ್ಚು ಆರ್ಡರ್ ಆಗುತ್ತಿರುವ ಉತ್ಪನ್ನಗಳು',
    maxItems: 8,
  },
  {
    id: 'deals_offers',
    enabled: true,
    titleEn: 'Deals & Offers',
    titleKn: 'ಡೀಲ್‌ಗಳು & ಕೊಡುಗೆಗಳು',
    subtitleEn: 'Verified discounts and active promo codes',
    subtitleKn: 'ನೈಜ ರಿಯಾಯಿತಿಗಳು ಮತ್ತು ಸಕ್ರಿಯ ಪ್ರೋಮೋ ಕೋಡ್‌ಗಳು',
    maxItems: 8,
  },
  {
    id: 'bestsellers',
    enabled: true,
    titleEn: 'Neighborhood Bestsellers',
    titleKn: 'ಹೆಚ್ಚು ಮಾರಾಟವಾಗುವವು',
    subtitleEn: 'Most-ordered staples backed by local shoppers',
    subtitleKn: 'ಸ್ಥಳೀಯ ಗ್ರಾಹಕರು ಹೆಚ್ಚು ಆರ್ಡರ್ ಮಾಡಿದ ಉತ್ಪನ್ನಗಳು',
    maxItems: 8,
  },
  {
    id: 'new_arrivals',
    enabled: true,
    titleEn: 'Fresh & New Arrivals',
    titleKn: 'ಹೊಸ ಆಗಮನಗಳು',
    subtitleEn: 'Recently added or updated on local store shelves',
    subtitleKn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಗೆ ಇತ್ತೀಚೆಗೆ ಸೇರಿಸಲಾದ ಉತ್ಪನ್ನಗಳು',
    maxItems: 8,
  },
  {
    id: 'personalized',
    enabled: true,
    titleEn: 'Picked For You',
    titleKn: 'ನಿಮಗಾಗಿ ವಿಶೇಷ ಆಯ್ಕೆಗಳು',
    subtitleEn: 'Tailored from order patterns and category affinity',
    subtitleKn: 'ನಿಮ್ಮ ಆಸಕ್ತಿ ಮತ್ತು ಜನಪ್ರಿಯತೆಯ ಆಧಾರದಲ್ಲಿ',
    maxItems: 8,
  },
  {
    id: 'recently_viewed',
    enabled: true,
    titleEn: 'Pick Up Where You Left Off',
    titleKn: 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದವುಗಳು',
    subtitleEn: 'Products you checked recently',
    subtitleKn: 'ನೀವು ಇತ್ತೀಚೆಗೆ ವೀಕ್ಷಿಸಿದ ಉತ್ಪನ್ನಗಳು',
    maxItems: 6,
  },
];

export const DEFAULT_MERCHANDISING_CONFIG: StorefrontMerchandisingConfig = {
  sections: DEFAULT_STOREFRONT_SECTIONS,
  featuredCategoryIds: [],
  pinnedBestValueIds: [],
  pinnedTrendingIds: [],
  minDiscountForBestValue: 5,
};

export function mergeMerchandisingConfig(
  raw: Partial<StorefrontMerchandisingConfig> | null | undefined
): StorefrontMerchandisingConfig {
  if (!raw) return DEFAULT_MERCHANDISING_CONFIG;
  const rawSections = Array.isArray(raw.sections) ? raw.sections : [];
  const seen = new Set<string>();
  const mergedSections: StorefrontSectionRule[] = [];

  for (const s of rawSections) {
    const def = DEFAULT_STOREFRONT_SECTIONS.find((d) => d.id === s.id);
    if (!def || seen.has(s.id)) continue;
    seen.add(s.id);
    mergedSections.push({
      id: def.id,
      enabled: typeof s.enabled === 'boolean' ? s.enabled : def.enabled,
      titleEn: typeof s.titleEn === 'string' && s.titleEn.trim() ? s.titleEn.trim() : def.titleEn,
      titleKn: typeof s.titleKn === 'string' && s.titleKn.trim() ? s.titleKn.trim() : def.titleKn,
      subtitleEn:
        typeof s.subtitleEn === 'string' && s.subtitleEn.trim() ? s.subtitleEn.trim() : def.subtitleEn,
      subtitleKn:
        typeof s.subtitleKn === 'string' && s.subtitleKn.trim() ? s.subtitleKn.trim() : def.subtitleKn,
      maxItems:
        typeof s.maxItems === 'number' && s.maxItems >= 2 && s.maxItems <= 30
          ? Math.round(s.maxItems)
          : def.maxItems,
    });
  }

  for (const def of DEFAULT_STOREFRONT_SECTIONS) {
    if (!seen.has(def.id)) mergedSections.push(def);
  }

  return {
    sections: mergedSections,
    featuredCategoryIds: Array.isArray(raw.featuredCategoryIds)
      ? raw.featuredCategoryIds.filter((id): id is string => typeof id === 'string')
      : [],
    pinnedBestValueIds: Array.isArray(raw.pinnedBestValueIds)
      ? raw.pinnedBestValueIds.filter((id): id is string => typeof id === 'string')
      : [],
    pinnedTrendingIds: Array.isArray(raw.pinnedTrendingIds)
      ? raw.pinnedTrendingIds.filter((id): id is string => typeof id === 'string')
      : [],
    minDiscountForBestValue:
      typeof raw.minDiscountForBestValue === 'number' && raw.minDiscountForBestValue >= 0
        ? raw.minDiscountForBestValue
        : 5,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export function computeRealItemBadges(
  item: Pick<
    CatalogSearchItem,
    | 'discountPercent'
    | 'savingsInr'
    | 'salesCount'
    | 'recentSalesCount'
    | 'viewCount'
    | 'cartAddCount'
    | 'averageRating'
    | 'reviewCount'
    | 'updatedAt'
  >,
  nowMs = Date.now(),
  minDiscount = 5
): ProductDiscoveryBadge[] {
  const badges: ProductDiscoveryBadge[] = [];

  if (item.discountPercent >= Math.max(8, minDiscount) || (item.discountPercent >= minDiscount && item.savingsInr >= 15)) {
    badges.push('best_value');
  }
  if (item.salesCount >= 2) {
    badges.push('bestseller');
  }
  if (item.recentSalesCount >= 1 || item.cartAddCount >= 2 || item.viewCount >= 5) {
    badges.push('trending');
  }
  if (item.averageRating !== null && item.averageRating >= 4 && item.reviewCount >= 1) {
    badges.push('popular_choice');
  }
  const updatedMs = Date.parse(item.updatedAt || '');
  if (!Number.isNaN(updatedMs) && nowMs - updatedMs <= 14 * 24 * 60 * 60 * 1000) {
    badges.push('new_arrival');
  }

  return badges;
}
