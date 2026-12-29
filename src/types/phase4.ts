import type { BilingualText } from './admin';

export type SellerBannerStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'ARCHIVED';

export type SellerBannerPlacement =
  | 'store_hero'
  | 'store_card_badge'
  | 'homepage_highlight';

export interface SellerBannerDestination {
  kind: 'store' | 'product' | 'category' | 'bundle';
  targetId?: string;
  label?: string;
}

export interface SellerOfferBanner {
  id: string;
  storeId: string;
  ownerUid: string;
  cityId: string;
  storeNameEn: string;
  title: string;
  titleKn?: string;
  offerCopy: string;
  offerCopyKn?: string;
  badgeText?: string;
  badgeTextKn?: string;
  imageUrl: string;
  galleryImages?: string[];
  destination: SellerBannerDestination;
  promoCode?: string;
  placements: SellerBannerPlacement[];
  status: SellerBannerStatus;
  isPaused: boolean;
  isDeleted?: boolean;
  startAt: string | null;
  endAt: string | null;
  priority: number;
  moderationNote?: string;
  impressions: number;
  clicks: number;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  approvedAt?: string;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BundleConstituent {
  storeItemId: string;
  masterItemId: string;
  name: BilingualText;
  unit: string;
  qtyPerBundle: number;
  unitPriceSnapshot: number;
  imageUrl?: string;
}

export type StoreBundleModerationStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'CHANGES_REQUESTED'
  | 'REJECTED';

export interface StoreBundle {
  id: string;
  storeId: string;
  ownerUid: string;
  cityId: string;
  storeNameEn?: string;
  categoryId: string;
  name: BilingualText;
  description?: string;
  imageUrl: string;
  images?: string[];
  constituents: BundleConstituent[];
  mrp: number;
  bundlePrice: number;
  savingsInr: number;
  isAvailable: boolean;
  isDeleted?: boolean;
  status: StoreBundleModerationStatus;
  availableStock?: number;
  moderationNote?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type StoreLayoutTemplate = 'classic_grid' | 'featured_hero' | 'compact_list';
export type StoreFontPreset = 'hylo_sans' | 'editorial_serif' | 'rounded_friendly';
export type StoreThemeStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'CHANGES_REQUESTED'
  | 'REJECTED';

export interface StoreThemeConfig {
  presetId: string;
  accentHex: string;
  accentForegroundHex: string;
  softSurfaceHex: string;
  layoutTemplate: StoreLayoutTemplate;
  fontPreset: StoreFontPreset;
  tagline: string;
  story: string;
  highlightBadges: string[];
  logoUrl?: string;
  coverBannerUrl?: string;
  status: StoreThemeStatus;
  moderationNote?: string;
  publishedAt?: string;
  updatedAt: string;
}
