export type StoreApprovalStatus =
  | 'DRAFT'
  | 'ONBOARDING_IN_PROGRESS'
  | 'READY_FOR_SUBMISSION'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED';

export type SellerProductStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'CHANGES_REQUESTED';

export type SkuSyncStatus =
  | 'MASTER_LINKED'
  | 'NEW_SKU_PENDING_REVIEW'
  | 'MATCHED_TO_MASTER'
  | 'APPROVED_AS_MASTER'
  | 'REJECTED'
  | 'CHANGES_REQUESTED';

export type LaunchAnimationMode = 'auto' | 'full' | 'reduced' | 'instant';
export type UiGlowIntensity = 'off' | 'low' | 'medium';
export type UiAccentToken = 'navy_amber' | 'emerald_gold' | 'indigo_sky' | 'crimson_warm';
export type UiCardElevation = 'flat' | 'soft' | 'elevated';
export type CustomerBgTheme =
  | 'shiggaon_ivory'
  | 'warm_market_mesh'
  | 'fresh_mint'
  | 'festival_soft_glow'
  | 'clean_slate'
  | 'classic_paper'
  | 'smart_mesh'
  | 'warm_saffron'
  | 'crisp_minimal';
export type SellerBgTheme =
  | 'merchant_slate'
  | 'trust_blue_mist'
  | 'warm_cream'
  | 'clean_minimal'
  | 'fresh_green_accent';

import type { StorefrontDisplayTemplate } from '@/lib/store/display-templates';
import type { StoreVerticalId } from '@/lib/store/verticals';
import type { PriceCompareMarketplaceConfig } from '@/types/priceComparison';

export type VerticalTemplateDefaultsConfig = Partial<
  Record<Exclude<StoreVerticalId, 'all'>, StorefrontDisplayTemplate>
>;

export interface UiAppearanceConfig {
  glowIntensity: UiGlowIntensity;
  accentToken: UiAccentToken;
  cardElevation: UiCardElevation;
  animatedPendingHighlights: boolean;
  customerBgTheme?: CustomerBgTheme;
  sellerBgTheme?: SellerBgTheme;
}

export interface PolicyOverridesConfig {
  aboutEn?: string;
  termsEn?: string;
  privacyEn?: string;
  refundEn?: string;
  helpEn?: string;
  supportPhone?: string;
  supportEmail?: string;
}

export interface LaunchAnimationConfig {
  enabled: boolean;
  mode: LaunchAnimationMode;
  minDurationMs: number;
  maxDurationMs: number;
}

export type PhoneOtpProviderType =
  | 'firebase'
  | 'msg91'
  | 'fast2sms'
  | 'none'
  | 'wa_assisted';

export interface PhoneOtpVerificationSettings {
  phoneOtpEnabled: boolean;
  phoneOtpProvider: PhoneOtpProviderType;
  enforceCustomerOtpOnCheckout: boolean;
  otpLength: number;
  otpExpirySeconds: number;
  resendCooldownSeconds: number;
  maxVerificationAttempts: number;
  dailySendLimit: number;
  hourlySendLimit: number;
  lastProviderCheckAt?: string;
}

export const DEFAULT_PHONE_OTP_SETTINGS: PhoneOtpVerificationSettings = {
  phoneOtpEnabled: true,
  phoneOtpProvider: 'firebase',
  enforceCustomerOtpOnCheckout: true,
  otpLength: 6,
  otpExpirySeconds: 300,
  resendCooldownSeconds: 60,
  maxVerificationAttempts: 5,
  dailySendLimit: 5,
  hourlySendLimit: 3,
};

export interface DltProviderReadiness {
  apiKeyConfigured: boolean;
  dltEntityIdConfigured: boolean;
  senderIdConfigured: boolean;
  senderId: string | null;
  templateIdConfigured: boolean;
  ready: boolean;
}

export interface PhoneOtpProviderReadiness {
  firebase: {
    configured: boolean;
    identityPlatformReady: boolean;
  };
  msg91?: DltProviderReadiness;
  fast2sms?: DltProviderReadiness;
}

export interface FulfillmentSettings {
  runnerEnabled: boolean;
  storeDeliveryEnabled: boolean;
  selfPickupEnabled: boolean;
  runnerNote: string;
  defaultPickupPrepMinutes: number;
  defaultDeliveryFee: number;
  defaultFreeDeliveryMinCart: number;
}

export interface CustomerOrderRestrictions {
  noShowThreshold: number;
  noShowWindowDays: number;
  restrictionDays: number;
}

export const DEFAULT_CUSTOMER_ORDER_RESTRICTIONS: CustomerOrderRestrictions = {
  noShowThreshold: 3,
  noShowWindowDays: 30,
  restrictionDays: 7,
};

export const DEFAULT_FULFILLMENT_SETTINGS: FulfillmentSettings = {
  runnerEnabled: true,
  storeDeliveryEnabled: true,
  selfPickupEnabled: true,
  runnerNote: 'Local delivery partner assigned after the store accepts.',
  defaultPickupPrepMinutes: 15,
  defaultDeliveryFee: 25,
  defaultFreeDeliveryMinCart: 499,
};

export interface PlatformSettings {
  minProductsBeforeSubmission: number;
  requireStoreLogoAndBanner: boolean;
  requireBankDetails: boolean;
  requireProductApproval: boolean;
  requireNewSkuReview: boolean;
  autoSyncMasterUpdatesToSeller: boolean;
  requireBannerApproval?: boolean;
  requireThemeApproval?: boolean;
  allowedImageMimeTypes: string[];
  maxImageSizeMb: number;
  maxImagesPerProduct: number;
  trashRetentionDays?: number;
  sessionDurationDays?: number;
  platformFeeInr?: number;
  launchAnimation?: LaunchAnimationConfig;
  uiAppearance?: UiAppearanceConfig;
  policyOverrides?: PolicyOverridesConfig;
  footerCreditCopy?: string;
  verticalTemplateDefaults?: VerticalTemplateDefaultsConfig;
  priceCompareMarketplaces?: PriceCompareMarketplaceConfig[];
  storeSuspensionRules: {
    maxPendingDuesInr: number;
    autoPauseOnHighCancellations: number;
  };
  customerOrderRestrictions: CustomerOrderRestrictions;
  orderInactivityTimeouts: {
    pendingAcceptanceMinutes: number;
    acceptedMinutes: number;
    preparingMinutes: number;
    readyForPickupMinutes: number;
    outForDeliveryMinutes: number;
    deliveredMinutes: number;
  };
  notificationTemplates: {
    storeSubmittedTitle: string;
    storeApprovedTitle: string;
    storeChangesTitle: string;
    skuApprovedTitle: string;
    skuMatchedTitle: string;
  };
  payments?: {
    upiId?: string;
    upiName?: string;
    qrImageUrl?: string;
    bankNote?: string;
  };
  updatedAt: string;
  updatedByUid?: string;
  updatedByEmail?: string;
}

export interface PlatformSettingsAuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  settingKey: string;
  previousValue: unknown;
  nextValue: unknown;
  createdAt: string;
}

export interface StoreApprovalHistoryEntry {
  status: StoreApprovalStatus;
  actorUid: string;
  actorEmail: string;
  note?: string;
  internalNote?: string;
  at: string;
}

export interface SellerSkuSubmission {
  id: string;
  storeId: string;
  ownerUid: string;
  ownerEmail?: string;
  storeName?: string;
  storeItemId: string;
  sellerSku?: string;
  barcode?: string;
  name: { en: string; kn: string };
  brand: string;
  categoryId: string;
  subcategory?: string;
  description?: string;
  unit: string;
  attributes?: {
    size?: string;
    color?: string;
    material?: string;
    weight?: string;
  };
  mrp: number;
  sellingPrice: number;
  images: string[];
  status: 'PENDING_REVIEW' | 'MATCHED_EXISTING' | 'APPROVED_NEW_MASTER' | 'REJECTED' | 'CHANGES_REQUESTED';
  matchedMasterItemId?: string;
  canonicalSystemSku?: string;
  moderationNote?: string;
  reviewedByUid?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserNotificationRecord {
  id: string;
  uid: string;
  title: string;
  message: string;
  category: 'store_approval' | 'product_moderation' | 'sku_sync' | 'orders' | 'system';
  referenceId?: string;
  actionHref?: string;
  read: boolean;
  createdAt: string;
}
