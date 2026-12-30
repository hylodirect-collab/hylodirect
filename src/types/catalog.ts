import { ActiveSubscriptionSnapshot } from './growth';
import { BilingualText } from './admin';
import type { StoreApprovalHistoryEntry, StoreApprovalStatus } from './platform';
import type { StoreThemeConfig } from './phase4';
import type { StorefrontDisplayTemplate, TemplateAccentToken } from '@/lib/store/display-templates';

export interface MasterItem {
  id: string;
  systemSku?: string;
  brand?: string;
  subcategory?: string;
  description?: string;
  /** Optional trimmed digits-only EAN/UPC barcode */
  barcode?: string;
  attributes?: Record<string, string>;
  name: BilingualText;
  unit: string;
  packSize?: string;
  comparisonQuery?: string;
  variantGroupId?: string;
  variantLabel?: BilingualText;
  categoryId: string;
  imageUrl: string;
  imagePublicId?: string;
  imageSource?: 'cloudinary' | 'openfoodfacts_webp' | 'studio_webp' | 'seller_upload' | 'placeholder';
  thumbnailUrl?: string;
  detailImageUrl?: string;
  images?: string[];
  searchTokens: string[];
  suggestedMrp?: number;
  suggestedSellingPrice?: number;
  mrpVerified?: boolean;
  source?: 'curated-ka' | 'openfoodfacts-in' | 'admin' | 'seller-sync';
  createdFromSellerUid?: string;
  isActive: boolean;
  updatedAt: string;
}

export type MasterLibraryItem = MasterItem;

export type StoreDayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface StoreDaySchedule {
  enabled: boolean;
  open: string; // HH:mm (24h IST)
  close: string; // HH:mm (24h IST)
}

export interface StoreWeeklySchedule {
  enabled: boolean;
  timezone: string;
  days: Record<StoreDayKey, StoreDaySchedule>;
}

export interface StoreManualOverride {
  mode: 'open' | 'closed';
  autoResumeNextOpen: boolean;
  updatedAt: string;
  reason?: string;
  expiresAt?: string | null;
}

export interface StorePlaceMetadata {
  addressLine: string;
  landmark?: string;
  googlePlaceId: string | null;
  googleMapsUrl: string | null;
  location: { lat: number; lng: number } | null;
  openingHours: string;
}

export interface StoreKycSummary {
  registrationType: 'gst_registered' | 'non_gst';
  taxVerificationStatus: 'VERIFIED' | 'PENDING_REVIEW' | 'PENDING_PROVIDER' | 'FORMAT_VALID' | 'MISMATCH';
  verificationSource: 'authorized_api' | 'checksum_and_review' | 'sandbox_test';
  gstinMasked?: string;
  panMasked?: string;
  legalName?: string;
  tradeName?: string;
  gstStatus?: string;
  stateName?: string;
  constitution?: string;
  eligibilityOutcome?: 'ELIGIBLE_NON_GST' | 'NEEDS_REVIEW' | 'GST_REQUIRED';
  submittedAt: string;
}

export interface StoreAcceptanceStats {
  acceptedCount?: number;
  rejectedCount?: number;
  expiredCount?: number;
  totalEvaluated?: number;
  acceptanceRate?: number;
  updatedAt?: string;
}

export interface StoreProfile {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  name: BilingualText;
  phone: string;
  upiId: string;
  upiQrImageUrl?: string;
  cityId: string;
  pincodes: string[];
  isOpen: boolean;
  closedNote: string;
  rushMode?: 'open' | 'busy_pickup_only' | 'paused';
  rushResumeAt?: string | null;
  schedule?: StoreWeeklySchedule | null;
  manualOverride?: StoreManualOverride | null;
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  minOrderValue: number;
  selfPickupEnabled: boolean;
  allowCashOnPickup?: boolean;
  pickupPrepMinutes: number;
  systemDeliveryEnabled: boolean;
  isApproved: boolean;
  approvalStatus?: StoreApprovalStatus;
  isActive?: boolean;
  isDeleted?: boolean;
  storeCategory?: string;
  logoUrl?: string;
  bannerUrl?: string;
  displayTemplate?: StorefrontDisplayTemplate;
  adminTemplateOverride?: StorefrontDisplayTemplate;
  templateAccent?: TemplateAccentToken;
  theme?: StoreThemeConfig | null;
  bankDetails?: {
    accountHolderName: string;
    accountNumberMasked: string;
    ifsc: string;
    bankName?: string;
  };
  submissionRef?: string;
  submittedAt?: string;
  reviewedAt?: string;
  adminFeedback?: string;
  requiredProductsSnapshot?: number;
  approvalHistory?: StoreApprovalHistoryEntry[];
  pendingChanges?: Record<string, unknown> | null;
  pendingChangesMeta?: {
    status?: 'none' | 'pending_admin_approval' | 'changes_requested';
    submittedAt?: string;
    submittedBy?: string;
    submittedByEmail?: string;
    changeCount?: number;
    changedFields?: string[];
    adminNote?: string;
    reviewedAt?: string;
    reviewedByEmail?: string;
  } | null;
  hasPendingChanges?: boolean;
  storeVersion?: number;
  isPausedForDues: boolean;
  duesBalance: number;
  planCreditBalance?: number;
  searchBoostWeight: number;
  acceptanceStats?: StoreAcceptanceStats;
  storeAcceptanceRate?: number;
  averageRating?: number | null;
  ratingSum?: number;
  ratingCount?: number;
  orderRatingCount?: number;
  productReviewCount?: number;
  reviewCount?: number;
  subscriptionPlanId?: string;
  planTier?: 'STARTER' | 'GROWTH' | 'POWER';
  planOverride?: 'STARTER' | 'GROWTH' | 'POWER' | null;
  planOverrideUntil?: string | number | null;
  foundingSeller?: boolean;
  snapshotLimits?: ActiveSubscriptionSnapshot;
  kycSummary?: StoreKycSummary;
  place: StorePlaceMetadata;
  createdAt: string;
  updatedAt: string;
}
