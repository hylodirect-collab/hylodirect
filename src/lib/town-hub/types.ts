import type { NoticeCategory } from '@/lib/design-config';

export const TOWN_LISTINGS_COLLECTION = 'town_listings';
export const TOWN_LISTING_REPORTS_COLLECTION = 'town_listing_reports';
export const TOWN_LISTING_FEEDBACK_COLLECTION = 'town_listing_feedback';
export const TOWN_EVENT_RSVPS_COLLECTION = 'town_event_rsvps';
export const TOWN_PIN_REQUESTS_COLLECTION = 'town_pin_requests';
export const TOWN_HUB_MAX_PAGE_SIZE = 15;
export const TOWN_HUB_MAX_RENT_IMAGES = 3;
export const TOWN_HUB_MAX_UPDATE_IMAGES = 1;
export const TOWN_HUB_MAX_FLASH_DEAL_IMAGES = 3;
export const TOWN_HUB_MAX_JOB_IMAGES = 1;
export const TOWN_HUB_MAX_BUY_SELL_IMAGES = 3;
export const TOWN_HUB_MAX_EVENT_IMAGES = 1;
export const TOWN_HUB_MAX_ALERT_IMAGES = 1;
export const TOWN_HUB_MAX_IMAGE_BYTES = 150 * 1024;
export const TOWN_HUB_REPORT_AUTO_HIDE_THRESHOLD = 3;
export const TOWN_HUB_MEDIA_GRACE_DAYS = 14;
export const TOWN_HUB_DEFAULT_PIN_FEE_INR = 49;
export const TOWN_HUB_MIN_PIN_FEE_INR = 49;
export const TOWN_HUB_MAX_PIN_FEE_INR = 99;
export const TOWN_HUB_PIN_DAYS = 7;

export type TownListingType =
  | 'update'
  | 'rent'
  | 'flash_deal'
  | 'job'
  | 'buy_sell'
  | 'event'
  | 'alert';

export type TownListingStatus =
  | 'active'
  | 'inactive'
  | 'expired'
  | 'resolved'
  | 'under_review'
  | 'pending_approval';

export type RentCategory = 'Home' | 'Shop' | 'Room';
export type SalaryPeriod = 'monthly' | 'daily';
export type FlashDealPlanId = 'growth' | 'power';
export type CanonicalPlanKey = 'starter' | 'growth' | 'power';
export type BuySellCategory = 'Bike' | 'Phone' | 'Furniture' | 'Shop Gear' | 'Other';
export type ItemCondition = 'Like New' | 'Good' | 'Fair';
export type AlertTag = 'Lost' | 'Found' | 'Blood Donor';

export type TownFeedbackVote = 'helpful' | 'not_helpful';

export type TownReportReason =
  | 'already_sold_or_rented'
  | 'already_filled'
  | 'spam_or_fake'
  | 'wrong_info'
  | 'inappropriate';

export type TownListingPatchAction =
  | 'mark_rented'
  | 'end_deal'
  | 'renew_30d'
  | 'mark_filled'
  | 'renew_15d'
  | 'mark_sold'
  | 'approve_alert'
  | 'reject_alert'
  | 'unpin'
  | 'clear_alert'
  | 'restore_active'
  | 'archive';

export interface TownListingImage {
  src: string;
  alt: string;
  publicId?: string;
}

export interface TownUpdatePartnerCredit {
  name: string;
  note?: string;
}

interface TownListingBase {
  id: string;
  townId: string;
  townName: string;
  type: TownListingType;
  status: TownListingStatus;
  isPinned: boolean;
  pinnedUntil?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  ttlDeleteAt: string;
  ownerUid: string;
  images: TownListingImage[];
  reportCount?: number;
  topReportReason?: TownReportReason;
  helpfulCount?: number;
  notHelpfulCount?: number;
  mediaCleanupQueuedAt?: string;
  isSeedData?: boolean;
}

export interface TownUpdateListing extends TownListingBase {
  type: 'update';
  category: NoticeCategory;
  title: string;
  body: string;
  windowText?: string;
  sourceLabel: string;
  partnerCredit?: TownUpdatePartnerCredit;
}

export interface TownRentListing extends TownListingBase {
  type: 'rent';
  category: RentCategory;
  title: string;
  description: string;
  rentAmount: number;
  depositAmount?: number;
  area: string;
  contactPhone: string;
  whatsappNumber?: string;
}

export interface TownFlashDealListing extends TownListingBase {
  type: 'flash_deal';
  storeId: string;
  storeName: string;
  planId: FlashDealPlanId;
  title: string;
  priceAmount: number;
  mrpAmount?: number;
  quantityCap: number;
  remainingCount: number;
  area: string;
  contactPhone?: string;
  whatsappNumber?: string;
}

export interface TownJobListing extends TownListingBase {
  type: 'job';
  title: string;
  roleTitle: string;
  businessName: string;
  description?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryPeriod: SalaryPeriod;
  timings: string;
  area: string;
  contactPhone: string;
  whatsappNumber?: string;
  isUrgentHiring: boolean;
}

export interface TownBuySellListing extends TownListingBase {
  type: 'buy_sell';
  itemCategory: BuySellCategory;
  title: string;
  description: string;
  priceAmount: number;
  condition: ItemCondition;
  area: string;
  contactPhone: string;
  whatsappNumber?: string;
  pickupOnly: true;
}

export interface TownEventListing extends TownListingBase {
  type: 'event';
  title: string;
  description: string;
  eventDateTime: string;
  venue: string;
  area: string;
  organizerName: string;
  contactPhone?: string;
  partnerCredit?: TownUpdatePartnerCredit;
  rsvpCount: number;
}

export interface TownAlertListing extends TownListingBase {
  type: 'alert';
  alertTag: AlertTag;
  title: string;
  description: string;
  area: string;
  contactPhone: string;
  whatsappNumber?: string;
}

export type TownListing =
  | TownUpdateListing
  | TownRentListing
  | TownFlashDealListing
  | TownJobListing
  | TownBuySellListing
  | TownEventListing
  | TownAlertListing;

type PublicListingMeta = {
  isInactive?: boolean;
  phoneHref?: string;
  whatsappHref?: string;
  canManage?: boolean;
  hasRsvped?: boolean;
  myRsvpPassCode?: string;
  myFeedbackVote?: TownFeedbackVote | null;
};

export type PublicTownListing =
  | (Omit<TownUpdateListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownRentListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownFlashDealListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownJobListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownBuySellListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownEventListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownAlertListing, 'ownerUid'> & PublicListingMeta);

export interface TownPulseSummary {
  townId: string;
  activeUpdatesCount: number;
  activeFlashDealsCount: number;
  activeJobsCount?: number;
  activeEventsCount?: number;
  activeUrgentAlertsCount?: number;
  activeAlertIds?: string[];
  urgentUpdatesCount: number;
  advisoryUpdatesCount: number;
  latestUpdatedAt: string | null;
}

export interface TownPinRequest {
  id: string;
  listingId: string;
  listingTitle: string;
  listingType: 'rent' | 'buy_sell';
  townId: string;
  townName: string;
  ownerUid: string;
  amount: number;
  utr: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt: string;
  reviewedBy?: string;
}

export interface TownPinPaymentInfo {
  isConfigured: boolean;
  upiId: string;
  upiName: string;
  qrImageUrl?: string;
  feeInr: number;
  pinDays: number;
}
