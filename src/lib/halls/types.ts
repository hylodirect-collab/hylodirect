export const FUNCTION_HALLS_COLLECTION = 'function_halls';
export const HALL_CALENDARS_COLLECTION = 'hall_calendars';
export const HALL_BOOKINGS_COLLECTION = 'hall_bookings';

export const HALL_PUBLIC_LIST_LIMIT = 40;
export const HALL_OWNER_LIST_LIMIT = 20;
export const HALL_BUYER_BOOKINGS_LIMIT = 20;
export const HALL_OWNER_BOOKINGS_LIMIT = 50;
export const HALL_MAX_PHOTOS = 6;
export const HOLD_DURATION_HOURS = 24;
export const HOLD_DURATION_MS = HOLD_DURATION_HOURS * 60 * 60 * 1000;

export type HallPlanId = 'starter' | 'growth' | 'power';
export type HallStatus = 'pending' | 'approved' | 'suspended';
export type HallSlot = 'morning' | 'evening' | 'full_day';
export type SlotStatus = 'available' | 'hold' | 'booked';
export type HallBookingStatus =
  | 'hold'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'expired';

export type HallCapacityBand = 'all' | 'small' | 'medium' | 'large';

export interface FunctionHall {
  hallId: string;
  townId: string;
  townName: string;
  ownerUid: string;
  nameEn: string;
  nameKn: string;
  address: string;
  phone: string;
  whatsappPhone: string;
  capacity: number;
  isAc: boolean;
  vegOnly: boolean;
  hasParking: boolean;
  hasDiningHall: boolean;
  guestRoomsCount: number;
  startingTariffInr: number;
  photos: string[];
  planId: HallPlanId;
  status: HallStatus;
  isVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicFunctionHall extends Omit<FunctionHall, 'ownerUid'> {
  phoneHref?: string;
  whatsappHref?: string;
  mapsHref?: string;
  availableForQuery?: boolean;
}

export interface CalendarSlotEntry {
  status: Exclude<SlotStatus, 'available'>;
  bookingId?: string;
  bookingRef?: string;
  holdExpiresAt?: string;
  note?: string;
  updatedAt?: string;
}

export interface CalendarDayEntry {
  morning?: CalendarSlotEntry | null;
  evening?: CalendarSlotEntry | null;
}

export interface HallCalendarDoc {
  hallId: string;
  monthKey: string; // YYYY-MM
  days: Record<string, CalendarDayEntry>;
  updatedAt: string;
}

export interface EffectiveSlotState {
  status: SlotStatus;
  bookingId?: string;
  bookingRef?: string;
  holdExpiresAt?: string;
  note?: string;
}

export interface EffectiveDaySlots {
  morning: EffectiveSlotState;
  evening: EffectiveSlotState;
}

export interface HallBooking {
  bookingId: string;
  bookingRef: string;
  hallId: string;
  hallName: string;
  hallAddress?: string;
  hallPhone?: string;
  townId: string;
  buyerUid: string;
  buyerName: string;
  buyerPhone: string;
  eventType: string;
  date: string; // YYYY-MM-DD
  slot: HallSlot;
  guestCount: number;
  status: HallBookingStatus;
  holdExpiresAt?: string;
  advancePaidInr?: number;
  balanceDueInr?: number;
  paymentNote?: string;
  createdAt: string;
  updatedAt: string;
}

export const HALL_EVENT_TYPES: readonly string[] = [
  'Wedding',
  'Reception',
  'Engagement',
  'Naming Ceremony',
  'Birthday',
  'Community Meeting',
  'Other',
] as const;
