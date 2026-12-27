import { BilingualText, CategoryConfig } from './admin';
import type { StoreAcceptanceStats, StoreManualOverride, StoreWeeklySchedule } from './catalog';
import type { VariantOption } from './customer';
import type { ProductDiscoveryBadge, StorefrontMerchandisingConfig } from './merchandising';
import type { SellerProductStatus, SkuSyncStatus } from './platform';
import type { BundleConstituent, StoreThemeConfig } from './phase4';
import type { StorefrontDisplayTemplate, TemplateAccentToken } from '@/lib/store/display-templates';

export interface ProductMetrics {
  id?: string;
  storeItemId?: string;
  viewCount?: number;
  cartAddCount?: number;
  orderCount7d?: number;
  lastOrderedAt?: string;
  updatedAt?: string;
}

export type ImageSubmissionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SubmittedProductImages {
  front?: string;
  back?: string;
  detail?: string;
}

export interface StoreItem {
  id: string; // `${storeId}_${masterItemId}`
  storeId: string;
  ownerUid: string;
  cityId: string;
  masterItemId: string;
  categoryId: string;
  subcategory?: string;
  brand?: string;
  description?: string;
  descriptionKn?: string;
  comparisonQuery?: string;
  hidePriceComparison?: boolean;
  sellerSku?: string;
  /** Optional trimmed digits-only EAN/UPC barcode */
  barcode?: string;
  /** True when prefilled from an external barcode lookup and queued for Admin Master review */
  pendingMasterReview?: boolean;
  attributes?: {
    size?: string;
    color?: string;
    material?: string;
    weight?: string;
  };
  name: BilingualText;
  unit: string;
  variantGroupId?: string;
  variantLabel?: BilingualText;
  variantOptions?: VariantOption[];
  imageUrl: string;
  images?: string[];
  hasVerifiedImage?: boolean;
  submittedImages?: SubmittedProductImages;
  imageSubmissionStatus?: ImageSubmissionStatus;
  imageSubmissionNote?: string;
  imageSubmissionUpdatedAt?: string;
  searchTokens: string[];
  mrp: number;
  sellingPrice: number;
  stockQty?: number;
  isAvailable: boolean;
  isDeleted?: boolean;
  status?: SellerProductStatus;
  skuSyncStatus?: SkuSyncStatus;
  isSellerCreated?: boolean;
  moderationNote?: string;
  searchBoostWeight: number;
  orderCount7d?: number;
  lastOrderedAt?: string;
  updatedAt: string;
  createdAt?: string;
}

export interface PublicStoreSummary {
  id: string;
  name: BilingualText;
  phone: string;
  cityId: string;
  pincodes: string[];
  isOpen: boolean;
  closedNote: string;
  schedule?: StoreWeeklySchedule | null;
  manualOverride?: StoreManualOverride | null;
  isApproved?: boolean;
  isActive?: boolean;
  isPausedForDues?: boolean;
  isDeleted?: boolean;
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  minOrderValue: number;
  selfPickupEnabled: boolean;
  pickupPrepMinutes: number;
  systemDeliveryEnabled: boolean;
  searchBoostWeight: number;
  acceptanceStats?: StoreAcceptanceStats;
  storeAcceptanceRate?: number;
  addressLine: string;
  landmark: string;
  openingHours: string;
  location?: { lat: number; lng: number } | null;
  itemCount?: number;
  maxDiscountPercent?: number;
  topCategoryIds?: string[];
  storeCategory?: string;
  logoUrl?: string;
  bannerUrl?: string;
  upiQrImageUrl?: string;
  accentHex?: string;
  activeBannerBadge?: string;
  averageRating?: number | null;
  ratingSum?: number;
  ratingCount?: number;
  orderRatingCount?: number;
  productReviewCount?: number;
  reviewCount?: number;
  popularItems?: Array<{
    id: string;
    nameEn: string;
    nameKn: string;
    sellingPrice: number;
    unit?: string;
  }>;
  displayTemplate?: StorefrontDisplayTemplate;
  adminTemplateOverride?: StorefrontDisplayTemplate;
  templateAccent?: TemplateAccentToken;
  theme?: Partial<Pick<StoreThemeConfig, 'accentHex' | 'tagline' | 'highlightBadges' | 'presetId' | 'status'>> | null;
}

export interface ConsolidatedStoreOffer {
  storeItemId: string;
  masterItemId: string;
  storeId: string;
  storeNameEn: string;
  storeNameKn: string;
  storeIsOpen: boolean;
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  pickupPrepMinutes?: number;
  mrp: number;
  sellingPrice: number;
  discountPercent: number;
  savingsInr: number;
  stockQty?: number;
  inStock: boolean;
  unit: string;
  variantLabel?: BilingualText;
  imageUrl: string;
}

export interface ConsolidatedVariantOption {
  variantKey: string;
  unit: string;
  variantLabel?: BilingualText;
  storeOffers: ConsolidatedStoreOffer[];
}

export interface CatalogSearchItem {
  id: string;
  storeId: string;
  masterItemId?: string;
  brand?: string;
  isCombo?: boolean;
  bundleId?: string;
  bundleConstituents?: BundleConstituent[];
  stockQty?: number;
  inStock?: boolean;
  isAvailable?: boolean;
  isDeleted?: boolean;
  status?: SellerProductStatus;
  hasVerifiedImage?: boolean;
  orderCount7d?: number;
  lastOrderedAt?: string;
  createdAt?: string;
  storeNameEn: string;
  storeNameKn: string;
  storeIsOpen: boolean;
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  pickupPrepMinutes?: number;
  categoryId: string;
  categoryNameEn: string;
  categoryNameKn: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  variantGroupId?: string;
  variantLabel?: BilingualText;
  imageUrl: string;
  searchTokensText: string;
  mrp: number;
  sellingPrice: number;
  discountPercent: number;
  savingsInr: number;
  searchBoostWeight: number;
  salesCount: number;
  recentSalesCount: number;
  viewCount: number;
  cartAddCount: number;
  averageRating: number | null;
  reviewCount: number;
  updatedAt: string;
  badges: ProductDiscoveryBadge[];
  storeOffers?: ConsolidatedStoreOffer[];
  variants?: ConsolidatedVariantOption[];
}

export interface CityCatalogBundle {
  cityId: string;
  systemDeliveryFee: number;
  configVersion?: string;
  generatedAt: string;
  stores: PublicStoreSummary[];
  categories: CategoryConfig[];
  items: CatalogSearchItem[];
  merchandising?: StorefrontMerchandisingConfig;
}

export interface LocalCartItem {
  storeItemId: string;
  masterItemId: string;
  name: BilingualText;
  unit: string;
  imageUrl: string;
  mrp: number;
  sellingPrice: number;
  qty: number;
  stockQty?: number;
  isCombo?: boolean;
  bundleId?: string;
  bundleConstituents?: BundleConstituent[];
}

export interface LocalCartState {
  storeId: string;
  storeName: BilingualText;
  cityId: string;
  items: LocalCartItem[];
  updatedAt: string;
}
