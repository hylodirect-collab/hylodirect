export interface SubscriptionPlan {
  id: string;
  nameEn: string;
  nameKn: string;
  priceInr: number;
  durationDays: number;
  maxItems: number;
  searchBoostWeight: number;
  descriptionEn?: string;
  features?: string[];
  displayOrder?: number;
  isDefault?: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface ActiveSubscriptionSnapshot {
  planId: string;
  planNameEn: string;
  maxItems: number;
  searchBoostWeight: number;
  startsAt: string;
  expiresAt: string;
  graceUntil: string;
}

export interface ReferralRuleConfig {
  id: string;
  customerRewardInr: number;
  storeRewardInr: number;
  minOrderInr: number;
  isActive: boolean;
  updatedAt: string;
}

export interface ReferralRecord {
  id: string;
  referrerUid: string;
  refereeUid: string;
  refereeRole: 'customer' | 'vendor';
  rewardInr: number;
  status: 'PENDING_FIRST_ORDER' | 'CREDITED' | 'SELF_REFERRAL_BLOCKED';
  creditedOrderId?: string;
  createdAt: string;
  creditedAt?: string;
}