import type { StoreVerticalId, StoreVerticalMeta } from '@/lib/store/verticals';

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

export interface StoreVerticalRule {
  id: StoreVerticalId;
  enabled: boolean;
  labelEn: string;
  labelKn: string;
  subtitleEn: string;
  iconKey: StoreVerticalMeta['iconKey'];
}

export interface StorefrontMerchandisingConfig {
  sections: StorefrontSectionRule[];
  verticals?: StoreVerticalRule[];
  featuredCategoryIds: string[];
  pinnedBestValueIds: string[];
  pinnedTrendingIds: string[];
  /** Per-store popular item IDs pinned by Admin for Store Card preview chips (up to 3) */
  storePopularPins?: Record<string, string[]>;
  /** Per-store bestseller item IDs curated by Admin */
  storeBestsellers?: Record<string, string[]>;
  carouselMaxBanners?: number;
  dedupeCarouselByStore?: boolean;
  minDiscountForBestValue: number;
  updatedAt?: string;
}
