export type AdminSubRole =
  | 'super_admin'
  | 'marketing_admin'
  | 'store_ops_admin'
  | 'moderation_admin'
  | 'catalog_admin'
  | 'settings_admin'
  | 'content_editor'
  | 'approver'
  | 'analyst';

export type OfferAudience = 'customer' | 'store_owner' | 'both';

export type OfferPlacement =
  | 'customer_landing_carousel'
  | 'store_owner_landing_carousel'
  | 'customer_search_banner'
  | 'store_owner_dashboard_banner';

export type OfferStatus =
  | 'draft'
  | 'pending_approval'
  | 'scheduled'
  | 'live'
  | 'paused'
  | 'expired'
  | 'archived';

export type CustomerOfferType =
  | 'discount'
  | 'cashback'
  | 'free_delivery'
  | 'category_offer'
  | 'store_spotlight'
  | 'new_user_offer';

export type StoreOwnerOfferType =
  | 'onboarding_incentive'
  | 'commission_waiver'
  | 'featured_listing'
  | 'ad_credits'
  | 'subscription_upgrade'
  | 'verification_support';

export type OfferType = CustomerOfferType | StoreOwnerOfferType;

export type CtaDestinationType =
  | 'route'
  | 'category'
  | 'store'
  | 'search'
  | 'signup'
  | 'external';

export type StoreOwnerStatusTarget =
  | 'unverified'
  | 'verified'
  | 'new'
  | 'inactive'
  | 'paid';

export interface BilingualText {
  en: string;
  kn?: string;
}

export interface OfferCopy {
  title: BilingualText;
  subtitle: BilingualText;
  badge: BilingualText;
  ctaLabel: BilingualText;
  terms?: BilingualText;
}

export interface OfferCta {
  destinationType: CtaDestinationType;
  destinationValue: string;
}

export interface OfferMedia {
  url: string;
  type: 'image' | 'gif' | 'video_url';
  altText: string;
  aspectRatio: '16:9' | '21:9' | '4:3' | '16:7';
}

export interface OfferCouponConfig {
  code?: string;
  discountType?: 'flat' | 'percent' | 'free_delivery';
  discountValue?: number;
  minOrderValue?: number;
  maxRedemptions?: number;
  redemptionCount: number;
  perUserLimit?: number;
  newUserOnly?: boolean;
}

export interface OfferTargeting {
  userSegment: 'all' | 'new' | 'existing';
  cityId: string;
  pincodes: string[];
  radiusKm?: number;
  storeOwnerStatuses?: StoreOwnerStatusTarget[];
  storeCategoryIds?: string[];
  targetCategoryIds?: string[];
  restrictedToUid?: string;
  dailyImpressionCap?: number;
  abVariant?: string;
}

export interface OfferSchedule {
  startAt: string; // ISO 8601
  endAt: string; // ISO 8601
  timezone: 'Asia/Kolkata';
}

export interface PromotionalOffer {
  id: string;
  campaignName: string;
  audience: OfferAudience;
  placements: OfferPlacement[];
  status: OfferStatus;
  priority: number;
  displayOrder: number;
  isFallback?: boolean;
  offerType: OfferType;
  themeColor: string;
  copy: OfferCopy;
  cta: OfferCta;
  media: OfferMedia;
  coupon: OfferCouponConfig;
  targeting: OfferTargeting;
  schedule: OfferSchedule;
  createdBy: string;
  updatedBy: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Whitelisted public payload exposed to Customer & Store Owner apps.
 * Never includes internal targeting rules, audit fields, or admin metadata.
 */
export interface PublicOfferCard {
  campaignId: string;
  title: string;
  subtitle: string;
  badge: string;
  imageUrl: string;
  mediaType: 'image' | 'gif' | 'video_url';
  altText: string;
  themeColor: string;
  ctaLabel: string;
  ctaDestination: string;
  couponCode?: string;
  trackingId: string;
  endDate: string;
  dailyImpressionCap?: number;
}

/**
 * Strictly whitelisted public coupon card metadata for Cart/Checkout.
 * Excludes internal targeting UIDs, redemption counts, and audit fields.
 */
export interface PublicCouponCard {
  campaignId: string;
  code: string;
  title: string;
  subtitle: string;
  badge: string;
  discountType: 'flat' | 'percent' | 'free_delivery';
  discountValue: number;
  minOrderValue: number;
  newUserOnly: boolean;
  terms: string;
  endAt: string;
}

export type AuditAction =
  | 'create'
  | 'update'
  | 'submit_for_approval'
  | 'approve_and_publish'
  | 'pause'
  | 'resume'
  | 'prioritize'
  | 'duplicate'
  | 'archive';

export interface OfferAuditLog {
  id?: string;
  offerId: string;
  campaignName: string;
  action: AuditAction;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminSubRole;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  timestamp: string;
}

export interface OfferDailyStats {
  offerId: string;
  date: string; // YYYY-MM-DD (Asia/Kolkata)
  audience: OfferAudience;
  placement: OfferPlacement;
  impressions: number;
  clicks: number;
  redemptions: number;
  ordersAttributed: number;
  signups: number;
  onboardingStarts: number;
  verificationsCompleted: number;
  planUpgrades: number;
}
