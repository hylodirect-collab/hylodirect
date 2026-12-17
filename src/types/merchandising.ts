export type StorefrontSectionId =
  | 'hero_banners'
  | 'categories'
  | 'best_value'
  | 'trending_now'
  | 'deals_offers'
  | 'bestsellers'
  | 'new_arrivals'
  | 'personalized'
  | 'recently_viewed'
  | 'trusted_stores';

export type ProductDiscoveryBadge =
  | 'best_value'
  | 'trending'
  | 'bestseller'
  | 'new_arrival'
  | 'limited_offer'
  | 'popular_choice';

export interface StorefrontSectionRule {
  id: StorefrontSectionId;
  enabled: boolean;
  titleEn: string;
  titleKn: string;
  subtitleEn: string;
  subtitleKn: string;
  maxItems: number;
}

export interface StorefrontMerchandisingConfig {
  sections: StorefrontSectionRule[];
  featuredCategoryIds: string[];
  pinnedBestValueIds: string[];
  pinnedTrendingIds: string[];
  minDiscountForBestValue: number;
  updatedAt?: string;
}
