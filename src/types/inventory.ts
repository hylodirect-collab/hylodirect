import { BilingualText, CategoryConfig } from './admin';
import type { VariantOption } from './customer';

export interface StoreItem {
  id: string; // `${storeId}_${masterItemId}`
  storeId: string;
  ownerUid: string;
  cityId: string;
  masterItemId: string;
  categoryId: string;
  name: BilingualText;
  unit: string;
  variantGroupId?: string;
  variantLabel?: BilingualText;
  variantOptions?: VariantOption[];
  imageUrl: string;
  searchTokens: string[];
  mrp: number;
  sellingPrice: number;
  isAvailable: boolean;
  searchBoostWeight: number;
  updatedAt: string;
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
}

export interface CatalogSearchItem {
  id: string;
  storeId: string;
  storeNameEn: string;
  storeNameKn: string;
  storeIsOpen: boolean;
  hasOwnDelivery: boolean;
  deliveryFee: number;
  freeDeliveryMinCart: number;
  categoryId: string;
  categoryNameEn: string;
  categoryNameKn: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  imageUrl: string;
  searchTokensText: string;
  mrp: number;
  sellingPrice: number;
  searchBoostWeight: number;
}

export interface CityCatalogBundle {
  cityId: string;
  systemDeliveryFee: number;
  generatedAt: string;
  stores: PublicStoreSummary[];
  categories: CategoryConfig[];
  items: CatalogSearchItem[];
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