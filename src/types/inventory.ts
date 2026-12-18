import { BilingualText, CategoryConfig } from './admin';
import type { VariantOption } from './customer';
import type { ProductDiscoveryBadge, StorefrontMerchandisingConfig } from './merchandising';
import type { SellerProductStatus, SkuSyncStatus } from './platform';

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
  sellerSku?: string;
  barcode?: string;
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
  searchTokens: string[];
  mrp: number;
  sellingPrice: number;
  stockQty?: number;
  isAvailable: boolean;
  status?: SellerProductStatus;
  skuSyncStatus?: SkuSyncStatus;
  isSellerCreated?: boolean;
  moderationNote?: string;
  searchBoostWeight: number;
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
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  minOrderValue: number;
  selfPickupEnabled: boolean;
  pickupPrepMinutes: number;
  systemDeliveryEnabled: boolean;
  searchBoostWeight: number;
  addressLine: string;
  landmark: string;
  openingHours: string;
  itemCount?: number;
  maxDiscountPercent?: number;
  topCategoryIds?: string[];
}

export interface CatalogSearchItem {
  id: string;
  storeId: string;
  masterItemId?: string;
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
}

export interface LocalCartState {
  storeId: string;
  storeName: BilingualText;
  cityId: string;
  items: LocalCartItem[];
  updatedAt: string;
}
