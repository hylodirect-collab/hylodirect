import type { NoticeCategory } from '@/lib/design-config';

export const TOWN_LISTINGS_COLLECTION = 'town_listings';
export const TOWN_LISTING_REPORTS_COLLECTION = 'town_listing_reports';
export const TOWN_HUB_MAX_PAGE_SIZE = 15;
export const TOWN_HUB_MAX_RENT_IMAGES = 3;
export const TOWN_HUB_MAX_UPDATE_IMAGES = 1;
export const TOWN_HUB_MAX_FLASH_DEAL_IMAGES = 3;
export const TOWN_HUB_MAX_JOB_IMAGES = 1;
export const TOWN_HUB_MAX_IMAGE_BYTES = 150 * 1024;
export const TOWN_HUB_REPORT_AUTO_HIDE_THRESHOLD = 3;
export const TOWN_HUB_MEDIA_GRACE_DAYS = 14;

export type TownListingType = 'update' | 'rent' | 'flash_deal' | 'job';
export type TownListingStatus = 'active' | 'inactive' | 'expired' | 'under_review';
export type RentCategory = 'Home' | 'Shop' | 'Room';
export type SalaryPeriod = 'monthly' | 'daily';
export type FlashDealPlanId = 'growth' | 'power';
export type CanonicalPlanKey = 'starter' | 'growth' | 'power';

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
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  ttlDeleteAt: string;
  ownerUid: string;
  images: TownListingImage[];
  reportCount?: number;
  topReportReason?: TownReportReason;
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

export type TownListing =
  | TownUpdateListing
  | TownRentListing
  | TownFlashDealListing
  | TownJobListing;

type PublicListingMeta = {
  isInactive?: boolean;
  phoneHref?: string;
  whatsappHref?: string;
  canManage?: boolean;
};

export type PublicTownListing =
  | (Omit<TownUpdateListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownRentListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownFlashDealListing, 'ownerUid'> & PublicListingMeta)
  | (Omit<TownJobListing, 'ownerUid'> & PublicListingMeta);

export interface TownPulseSummary {
  townId: string;
  activeUpdatesCount: number;
  activeFlashDealsCount: number;
  activeJobsCount?: number;
  urgentUpdatesCount: number;
  advisoryUpdatesCount: number;
  latestUpdatedAt: string | null;
}
