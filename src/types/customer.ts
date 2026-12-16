import type { BilingualText } from './admin';

export interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  landmark: string;
  pincode: string;
  cityId: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistEntry {
  storeItemId: string;
  storeId: string;
  addedAt: string;
}

export interface ProductReview {
  id: string;
  storeItemId: string;
  rating: number;
  comment: string;
  reviewerLabel: string;
  createdAt: string;
}

export interface VariantOption {
  name: BilingualText;
  value: string;
}
