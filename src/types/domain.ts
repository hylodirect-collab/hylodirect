export type UserRole = 'customer' | 'vendor' | 'runner' | 'admin';

export interface ExperienceAccess {
  customer: boolean;
  storeOwner: boolean;
  admin: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  roles?: UserRole[];
  experiences?: ExperienceAccess;
  approvalStatus: 'APPROVED' | 'PENDING_APPROVAL';
  cityId: string;
  lateCancelCount: number;
  codRestricted: boolean;
  walletBalance: number;
  createdAt: string;
  categoryAffinity?: Record<string, number>;
  pastOrderedProductIds?: string[]; // capped at 50 entries
  avgItemPrice?: number;
  priceSampleCount?: number;
  affinityUpdatedAt?: string;
}
