import { ActiveSubscriptionSnapshot } from './growth';
import { BilingualText } from './admin';

export interface MasterItem {
  id: string;
  name: BilingualText;
  unit: string;
  variantGroupId?: string;
  variantLabel?: BilingualText;
  categoryId: string;
  imageUrl: string;
  searchTokens: string[];
  suggestedMrp?: number;
  suggestedSellingPrice?: number;
  source?: 'curated-ka' | 'openfoodfacts-in' | 'admin';
  isActive: boolean;
  updatedAt: string;
}

export interface StorePlaceMetadata {
  addressLine: string;
  landmark?: string;
  googlePlaceId: string | null;
  googleMapsUrl: string | null;
  location: { lat: number; lng: number } | null;
  openingHours: string;
}

export interface StoreProfile {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  name: BilingualText;
  phone: string;
  upiId: string;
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
  isApproved: boolean;
  isPausedForDues: boolean;
  duesBalance: number;
  searchBoostWeight: number;
  subscriptionPlanId?: string;
  snapshotLimits?: ActiveSubscriptionSnapshot;
  place: StorePlaceMetadata;
  createdAt: string;
  updatedAt: string;
}