import { BilingualText } from './admin';

export type FulfillmentMode = 'STORE_DELIVERY' | 'SELF_PICKUP' | 'SYSTEM_DELIVERY';

export interface DeliveryLocation {
  lat: number;
  lng: number;
  label?: string;
}

export type OrderStatus =
  | 'PENDING_ACCEPTANCE'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'OUT_FOR_DELIVERY'
  | 'NO_SHOW_DISPUTED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'AUTO_CANCELLED'
  | 'REJECTED'
  | 'CANCELLED';

export type PaymentStatus =
  | 'PENDING_STORE_ACCEPTANCE'
  | 'UPI_REQUESTED'
  | 'PAID_CONFIRMED'
  | 'AUTO_CANCELLED';

export type PaymentVerificationStatus = 'UNPAID' | 'MARKED_PAID' | 'VERIFIED';

export type OrderPaymentMethod = 'UPI' | 'CASH';

export type OrderTimestamp =
  | string
  | {
      toMillis?: () => number;
      toDate?: () => Date;
      seconds?: number;
      nanoseconds?: number;
      _seconds?: number;
      _nanoseconds?: number;
    };

import type { BundleConstituent } from './phase4';

export interface OrderLineItem {
  storeItemId: string;
  masterItemId: string;
  categoryId?: string;
  name: BilingualText;
  unit: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  mrp?: number;
  imageUrl?: string;
  isCombo?: boolean;
  bundleId?: string;
  bundleConstituents?: BundleConstituent[];
}

export type SubstituteProposalStatus = 'PENDING' | 'ACCEPTED' | 'SKIPPED' | 'HELD_EXPIRED';

export interface SubstituteProposal {
  id: string;
  originalItemIndex: number;
  originalStoreItemId: string;
  originalName: BilingualText;
  originalUnit: string;
  originalUnitPrice: number;
  originalQty: number;
  substituteStoreItemId?: string;
  substituteMasterItemId?: string;
  substituteName?: BilingualText;
  substituteUnit?: string;
  substituteUnitPrice?: number;
  substituteImageUrl?: string;
  substituteCategoryId?: string;
  /** Signed total line delta in INR: (substituteUnitPrice - originalUnitPrice) * originalQty. */
  priceDeltaInr: number;
  status: SubstituteProposalStatus;
  proposedAt: string;
  expiresAt: string;
  proposedByUid: string;
  resolvedAt?: string;
  resolvedBy?: 'buyer' | 'seller' | 'auto_hold';
  prepaidAdjustmentNote?: boolean;
}

export interface OrderRating {
  stars: number;
  comment?: string;
  ratedAt: string;
  ratedBy?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber?: string;
  orderSequence?: number;
  rating?: OrderRating;
  customerUid: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  /** Optional delivery contact number stored only on this order (never overwrites account phone). */
  deliveryContactPhone?: string;
  deliveryAddress: string;
  deliveryLocation?: DeliveryLocation;
  pincode: string;
  storeId: string;
  storeOwnerUid: string;
  storeName: BilingualText;
  storePickupAddress?: string;
  storePickupHours?: string;
  storePhone?: string;
  pickupPrepMinutes?: number;
  storeUpiId: string;
  storeUpiQrImageUrl?: string;
  cityId: string;
  fulfillmentMode: FulfillmentMode;
  items: OrderLineItem[];
  substitutions?: SubstituteProposal[];
  itemsSubtotal: number;
  deliveryFee: number;
  platformFee?: number;
  deliveryFeeOwner: 'STORE' | 'PLATFORM' | 'NONE';
  couponCode?: string | null;
  discountAmount?: number;
  deliveryDiscountAmount?: number;
  grandTotal: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentVerification?: PaymentVerificationStatus;
  paymentMethod?: OrderPaymentMethod;
  allowCashOnPickup?: boolean;
  utrLast4?: string;
  paymentMarkedAt?: OrderTimestamp;
  paymentVerifiedAt?: OrderTimestamp;
  paymentVerifiedBy?: string;
  upiDeepLink?: string | null;
  referralCreditUsed?: number;
  referralOffsetApplied?: boolean;
  referralOffsetAmount?: number;
  referralOffsetDuesInr?: number;
  referralOffsetPlanCreditInr?: number;
  referralOffsetAppliedAt?: string;
  referralOffsetReversed?: boolean;
  referralOffsetReversedAt?: string;
  referralReservationClearedAt?: string;
  acceptDeadlineAt: string;
  autoCancelMinutes: number;
  pickupCode: string | null;
  cancellationReason?: string;
  cancellationRequested?: boolean;
  cancellationRequestedAt?: string;
  cancellationRequestReason?: string;
  cancellationDecisionAt?: string | null;
  cancellationDeclined?: boolean;
  cancellationRejected?: boolean;
  cancellationRejectionNote?: string;
  rejectionReason?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  acceptedAt?: string;
  etaMinMinutes?: number;
  etaMaxMinutes?: number;
  estimatedReadyAt?: string;
  estimatedDeliveryAt?: string;
  estimatedDistanceKm?: number;
  etaSource?: 'COORDS' | 'DEFAULT';
  cityTimezone?: string;
  preparingAt?: string;
  readyForPickupAt?: string;
  outForDeliveryAt?: string;
  outForDeliveryBy?: string;
  deliveredAt?: string;
  deliveredBy?: string;
  receivedAt?: string;
  receivedBy?: string;
  completedAt?: string;
  completedBy?: string;
  duesPostedAt?: string;
  lastSellerNudgedAt?: string;
  sellerNudgedBy?: string;
  noShowType?: 'CUSTOMER_UNREACHABLE' | 'PICKUP_NO_SHOW';
  noShowAttemptNote?: string;
  noShowReportedAt?: string;
  cancellationCode?:
    | 'SLA_TIMEOUT'
    | 'STORE_CLOSED'
    | 'PAYMENT_FAILED'
    | 'OUT_OF_STOCK'
    | 'CUSTOMER_CANCELLED'
    | 'CUSTOMER_CANCEL_REQUEST'
    | 'STORE_REJECTED'
    | 'ADMIN_CANCELLED';
  isLockedForEdit: boolean;
  isLockedForCancel: boolean;
  createdAt: string;
  updatedAt: string;
}
