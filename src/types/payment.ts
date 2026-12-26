import type { OrderTimestamp } from '@/types/order';

export type SellerPaymentPurpose = 'DUES' | 'PLAN';
export type SellerPaymentStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SellerPaymentRecord {
  id: string;
  storeId: string;
  storeName?: string;
  storeCityId?: string;
  storeDuesBalance?: number;
  storeIsPausedForDues?: boolean;
  purpose: SellerPaymentPurpose;
  planId?: string;
  planDurationDays?: number;
  amount: number;
  utr: string;
  screenshotUrl?: string;
  status: SellerPaymentStatus;
  submittedAt: OrderTimestamp;
  submittedBy: string;
  reviewedAt?: OrderTimestamp;
  reviewedBy?: string;
  rejectReason?: string;
}
