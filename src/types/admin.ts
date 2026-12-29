export interface BilingualText {
  en: string;
  kn: string;
}

export interface CityConfig {
  id: string;
  name: BilingualText;
  pincodes: string[];
  systemDeliveryFee: number;
  autoCancelMinutes: number;
  isActive: boolean;
  timezone?: string;
  updatedAt: string;
}

export interface CategoryConfig {
  id: string;
  name: BilingualText;
  imageUrl: string;
  iconKey?: string;
  sortOrder: number;
  isActive: boolean;
  showOnHome?: boolean;
  updatedAt: string;
}