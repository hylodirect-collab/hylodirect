export const SERVICE_BUSINESSES_COLLECTION = 'service_businesses';
export const SERVICE_LEADS_COLLECTION = 'service_leads';
export const FITNESS_MEMBERS_COLLECTION = 'fitness_members';

export const FITNESS_MAX_QUERY_LIMIT = 20;
export const FITNESS_MAX_PASSES_LIMIT = 10;
export const FITNESS_MAX_COVER_BYTES = 150 * 1024;

export type ServiceBusinessCategory = 'gym_fitness';
export type ServiceBusinessStatus = 'pending' | 'active' | 'paused';
export type ServiceLeadStatus = 'booked' | 'visited' | 'converted' | 'no_show';
export type FitnessMemberStatus = 'active' | 'expired' | 'paused';
export type GymAnnouncementKind = 'offer' | 'notice';
export type CanonicalPlanKey = 'starter' | 'growth' | 'power';
export type GymBatchGender = 'unisex' | 'ladies' | 'men';

export interface GymAnnouncement {
  kind: GymAnnouncementKind;
  title: string;
  titleKn: string;
  body?: string;
  bodyKn?: string;
  expiresAt?: string;
  updatedAt: string;
}

export interface FitnessMember {
  id: string;
  businessId: string;
  townId: string;
  ownerUid: string;
  name: string;
  phone: string;
  planLabel: string;
  amountPaidInr: number;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  expiryDate: string;
  batchLabel: string;
  status: FitnessMemberStatus;
  sourceLeadId?: string;
  lastReminderAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type FitnessMemberFilter = 'expiring' | 'active' | 'expired' | 'paused';

export interface FitnessMemberCounts {
  active: number;
  expiring7d: number;
  expired: number;
}

export interface GymCoach {
  name: string;
  specialty: string;
}

export interface GymBatch {
  label: string;
  labelKn: string;
  /** 24h HH:MM format, e.g. "05:30" */
  startTime: string;
  /** 24h HH:MM format, e.g. "10:00" */
  endTime: string;
  gender: GymBatchGender;
}

export interface GymPlan {
  durationLabel: string;
  priceInr: number;
  /** Optional number of months for computing effective monthly price cleanly. */
  months?: number;
}

export interface ServiceBusiness {
  id: string;
  townId: string;
  townName?: string;
  ownerUid: string;
  category: ServiceBusinessCategory;
  name: string;
  nameKn: string;
  about: string;
  aboutKn: string;
  landmark: string;
  address: string;
  phone: string;
  whatsapp?: string;
  instagram?: string;
  upiId?: string;
  coverImage?: string;
  announcement?: GymAnnouncement;
  facilities: string[];
  highlights: string[];
  coaches: GymCoach[];
  batches: GymBatch[];
  plans: GymPlan[];
  admissionFeeInr?: number;
  status: ServiceBusinessStatus;
  isVerified: boolean;
  planId: CanonicalPlanKey;
  isSeedData?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicServiceBusiness extends Omit<ServiceBusiness, 'ownerUid'> {
  phoneHref?: string;
  whatsappHref?: string;
  instagramHref?: string;
  mapsHref?: string;
  canManage?: boolean;
  lowestMonthlyInr?: number | null;
}

export interface ServiceLead {
  id: string;
  businessId: string;
  businessName?: string;
  townId: string;
  userUid: string;
  userName: string;
  userPhone: string;
  preferredSlot: string;
  passCode: string;
  status: ServiceLeadStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface ActivePassSummary {
  id: string;
  kind: 'gym_trial' | 'event_rsvp';
  entityId: string;
  title: string;
  subtitle?: string;
  slotLabel?: string;
  venueLabel?: string;
  passCode: string;
  createdAt: string;
}

export const FITNESS_FACILITY_OPTIONS: readonly string[] = [
  'AC',
  'Cardio',
  'Weights',
  'CrossFit',
  'Personal Training',
  'Locker',
  'Parking',
  'Ladies Timing',
  'Steam Bath',
  'Nutrition Desk',
] as const;

export type GymMoodFilter =
  | 'all'
  | 'open_now'
  | 'ladies_batch'
  | 'under_1000'
  | 'ac';
