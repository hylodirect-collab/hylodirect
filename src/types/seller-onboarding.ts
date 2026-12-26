export type SellerRegistrationType = 'gst_registered' | 'non_gst';

export type TaxVerificationStatus =
  | 'UNVERIFIED'
  | 'FORMAT_VALID'
  | 'VERIFIED'
  | 'PENDING_PROVIDER'
  | 'PENDING_REVIEW'
  | 'MISMATCH'
  | 'FAILED';

export type VerificationSource =
  | 'authorized_api'
  | 'checksum_and_review'
  | 'sandbox_test';

export type GstEligibilityOutcome =
  | 'ELIGIBLE_NON_GST'
  | 'NEEDS_REVIEW'
  | 'GST_REQUIRED';

export interface GstDetailsDraft {
  gstin: string;
  gstinMasked?: string;
  embeddedPan?: string;
  verificationStatus: TaxVerificationStatus;
  verificationSource?: VerificationSource;
  legalName: string;
  tradeName: string;
  gstStatus: string;
  stateCode: string;
  stateName: string;
  constitution: string;
  registeredAddress: string;
  registrationDate?: string;
  detectedPincode?: string;
  confirmedBySeller: boolean;
  verifiedAt?: string;
  notice?: string;
}

export type NonGstBusinessType =
  | 'sole_proprietor'
  | 'kirana_retail'
  | 'fresh_produce'
  | 'bakery_dairy'
  | 'home_business'
  | 'partnership';

export interface EligibilityDeclarationDraft {
  turnoverBand: 'under_limit' | 'unsure' | 'above_limit';
  supplyScope: 'intra_state' | 'unsure' | 'inter_state';
  notCompulsoryCategory: boolean;
  eligibilityOutcome: GstEligibilityOutcome;
  declarationAccepted: boolean;
  declaredAt?: string;
}

export interface PanDetailsDraft {
  pan: string;
  panMasked?: string;
  verificationStatus: TaxVerificationStatus;
  verificationSource?: VerificationSource;
  registeredName: string;
  panEntityType: string;
  businessType: NonGstBusinessType;
  businessAddress: string;
  landmark?: string;
  pincode: string;
  eligibility: EligibilityDeclarationDraft;
  confirmedBySeller: boolean;
  verifiedAt?: string;
  notice?: string;
}

export interface SellerStoreSetupDraft {
  storeNameEn: string;
  storeNameKn: string;
  upiId: string;
  upiQrImageUrl?: string;
  cityId: string;
  pincode: string;
  openingHours: string;
  hasOwnDelivery?: boolean;
  deliveryFee?: number;
  freeDeliveryMinCart?: number;
  minOrderValue?: number;
  pickupPrepMinutes?: number;
  addressLine?: string;
  googlePlaceId?: string;
  googleMapsUrl?: string;
  location?: { lat: number; lng: number };
  locationConfirmed?: boolean;
  placePhone?: string;
  vertical?: string;
  claimedLeadId?: string;
  claimedPlaceId?: string;
}

export type OnboardingStep = 1 | 2 | 3 | 4 | 5;

export type OnboardingLifecycleStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'PENDING_REVIEW'
  | 'VERIFIED'
  | 'ACTION_REQUIRED';

export type PhoneVerificationStatus =
  | 'verified'
  | 'unverified'
  | 'temporary_review';

export type PhoneVerificationMethod =
  | 'otp'
  | 'wa_assisted'
  | 'manual_fallback';

export interface SellerOnboardingDraft {
  uid: string;
  status: OnboardingLifecycleStatus;
  currentStep: OnboardingStep;
  verifiedPhone: string;
  phoneVerifiedAt?: string;
  phoneVerificationStatus?: PhoneVerificationStatus;
  phoneVerificationMethod?: PhoneVerificationMethod;
  ownerName: string;
  ownerEmail: string;
  registrationType?: SellerRegistrationType;
  gstData?: GstDetailsDraft;
  panData?: PanDetailsDraft;
  storeSetup?: SellerStoreSetupDraft;
  submittedAt?: string;
  updatedAt: string;
  createdAt: string;
}
