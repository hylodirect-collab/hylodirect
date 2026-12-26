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
  sellerPlanExtensionDays: number;
  minOrderInr: number;
  maxPerOrderInr?: number;
  maxRewardsPerReferrer: number;
  isActive: boolean;
  updatedAt: string;
}

export interface ReferralCodeRecord {
  code: string;
  referrerUid: string;
  referrerStoreId?: string | null;
  type: 'customer' | 'store';
  active: boolean;
  createdAt: string;
}

export interface ReferralRecord {
  id: string;
  referralCode?: string;
  referrerUid: string;
  referrerStoreId?: string | null;
  referrerType?: 'customer' | 'store';
  referredUid?: string;
  refereeUid: string;
  referredPhoneE164?: string;
  refereeRole: 'customer' | 'vendor';
  qualifyingEvent?: 'FIRST_COMPLETED_ORDER' | 'STORE_APPROVED';
  rewardInr: number;
  rewardType?: 'CUSTOMER_COUPON' | 'SELLER_PLAN_AND_DUES' | 'WALLET_CREDIT';
  rewardCouponCode?: string;
  rewardPlanDaysAdded?: number;
  rewardDuesCreditedInr?: number;
  status:
    | 'PENDING'
    | 'PENDING_FIRST_ORDER'
    | 'CREDITED'
    | 'SELF_REFERRAL_BLOCKED'
    | 'CAP_REACHED';
  creditedOrderId?: string;
  creditedStoreId?: string;
  createdAt: string;
  creditedAt?: string;
}
