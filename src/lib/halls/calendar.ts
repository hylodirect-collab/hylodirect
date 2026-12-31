import { buildGoogleMapsUrl } from '@/lib/maps';
import {
  buildPhoneHref,
  buildWhatsAppHref,
  formatInrAmount,
  isValidTownId,
  normalizeIndianPhoneDigits,
} from '@/lib/town-hub/validation';
import {
  HALL_MAX_PHOTOS,
  type CalendarDayEntry,
  type CalendarSlotEntry,
  type EffectiveDaySlots,
  type EffectiveSlotState,
  type HallCapacityBand,
  type HallPlanId,
  type HallSlot,
  type SlotStatus,
} from '@/lib/halls/types';

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const VALID_HALL_SLOTS: readonly HallSlot[] = [
  'morning',
  'evening',
  'full_day',
] as const;

export const VALID_HALL_PLANS: readonly HallPlanId[] = [
  'starter',
  'growth',
  'power',
] as const;

export function isValidYmd(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = YMD_RE.exec(value.trim());
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidMonthKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = MONTH_RE.exec(value.trim());
  if (!match) return false;
  const m = Number(match[2]);
  return m >= 1 && m <= 12;
}

export function getMonthKeyFromDate(ymd: string): string {
  return ymd.slice(0, 7);
}

export function getTodayIstYmd(nowMs = Date.now()): string {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const d = new Date(nowMs + istOffsetMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentIstMonthKey(nowMs = Date.now()): string {
  return getMonthKeyFromDate(getTodayIstYmd(nowMs));
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  if (!isValidMonthKey(monthKey)) return getCurrentIstMonthKey();
  const [yStr, mStr] = monthKey.split('-');
  const total = Number(yStr) * 12 + (Number(mStr) - 1) + deltaMonths;
  const y = Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function getDaysInMonth(monthKey: string): string[] {
  if (!isValidMonthKey(monthKey)) return [];
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const result: string[] = [];
  for (let d = 1; d <= totalDays; d += 1) {
    result.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return result;
}

export function getMonthFirstWeekday(monthKey: string): number {
  if (!isValidMonthKey(monthKey)) return 0;
  const [yStr, mStr] = monthKey.split('-');
  return new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1)).getUTCDay();
}

export function isValidHallSlot(value: unknown): value is HallSlot {
  return (
    typeof value === 'string' &&
    (VALID_HALL_SLOTS as readonly string[]).includes(value)
  );
}

/**
 * Generates a compact human-readable booking reference (`HL-XXXX`).
 */
export function generateBookingRef(): string {
  let code = '';
  const bytes = new Uint8Array(4);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < 4; i += 1) {
    code += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
  }
  return `HL-${code}`;
}

/**
 * Resolves a single slot entry applying lazy 24h hold expiration.
 * Any `hold` where `nowMs > Date.parse(holdExpiresAt)` automatically becomes `available`.
 */
export function resolveEffectiveSlot(
  entry: CalendarSlotEntry | null | undefined,
  nowMs = Date.now()
): EffectiveSlotState {
  if (!entry || !entry.status) {
    return { status: 'available' };
  }
  if (entry.status === 'booked') {
    return {
      status: 'booked',
      ...(entry.bookingId ? { bookingId: entry.bookingId } : {}),
      ...(entry.bookingRef ? { bookingRef: entry.bookingRef } : {}),
      ...(entry.note ? { note: entry.note } : {}),
    };
  }
  if (entry.status === 'hold') {
    const expMs = entry.holdExpiresAt ? Date.parse(entry.holdExpiresAt) : NaN;
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return { status: 'available' };
    }
    return {
      status: 'hold',
      ...(entry.bookingId ? { bookingId: entry.bookingId } : {}),
      ...(entry.bookingRef ? { bookingRef: entry.bookingRef } : {}),
      ...(entry.holdExpiresAt ? { holdExpiresAt: entry.holdExpiresAt } : {}),
      ...(entry.note ? { note: entry.note } : {}),
    };
  }
  return { status: 'available' };
}

/**
 * Resolves both `morning` and `evening` slots for a single calendar day.
 */
export function resolveEffectiveDaySlots(
  dayEntry: CalendarDayEntry | null | undefined,
  nowMs = Date.now()
): EffectiveDaySlots {
  return {
    morning: resolveEffectiveSlot(dayEntry?.morning, nowMs),
    evening: resolveEffectiveSlot(dayEntry?.evening, nowMs),
  };
}

/**
 * Conflict matrix:
 * - `full_day` conflicts with `morning` OR `evening`
 * - `morning` conflicts with `morning` (NOT `evening`)
 * - `evening` conflicts with `evening` (NOT `morning`)
 * Stale expired holds are lazily ignored as `available`.
 */
export function hasSlotConflict(
  dayEntry: CalendarDayEntry | null | undefined,
  requestedSlot: HallSlot,
  nowMs = Date.now()
): boolean {
  const effective = resolveEffectiveDaySlots(dayEntry, nowMs);
  if (requestedSlot === 'full_day') {
    return effective.morning.status !== 'available' || effective.evening.status !== 'available';
  }
  if (requestedSlot === 'morning') {
    return effective.morning.status !== 'available';
  }
  return effective.evening.status !== 'available';
}

/**
 * Returns a fresh day entry after applying a slot transition.
 * Preserves the sibling slot cleanly and removes stale expired holds.
 */
export function applySlotTransition(
  dayEntry: CalendarDayEntry | null | undefined,
  input: {
    slot: HallSlot;
    nextStatus: SlotStatus;
    bookingId?: string;
    bookingRef?: string;
    holdExpiresAt?: string;
    note?: string;
    nowMs?: number;
  }
): CalendarDayEntry {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const preserveEntry = (raw: CalendarSlotEntry | null | undefined): CalendarSlotEntry | undefined => {
    const eff = resolveEffectiveSlot(raw, nowMs);
    if (eff.status === 'available') return undefined;
    return {
      status: eff.status,
      ...(eff.bookingId ? { bookingId: eff.bookingId } : {}),
      ...(eff.bookingRef ? { bookingRef: eff.bookingRef } : {}),
      ...(eff.holdExpiresAt ? { holdExpiresAt: eff.holdExpiresAt } : {}),
      ...(eff.note ? { note: eff.note } : {}),
      ...(raw?.updatedAt ? { updatedAt: raw.updatedAt } : {}),
    };
  };

  const nextEntry: CalendarSlotEntry | undefined =
    input.nextStatus === 'available'
      ? undefined
      : {
          status: input.nextStatus,
          ...(input.bookingId ? { bookingId: input.bookingId } : {}),
          ...(input.bookingRef ? { bookingRef: input.bookingRef } : {}),
          ...(input.nextStatus === 'hold' && input.holdExpiresAt
            ? { holdExpiresAt: input.holdExpiresAt }
            : {}),
          ...(input.note ? { note: input.note.trim().slice(0, 120) } : {}),
          updatedAt: nowIso,
        };

  const nextDay: CalendarDayEntry = {};
  const morningExisting = preserveEntry(dayEntry?.morning);
  const eveningExisting = preserveEntry(dayEntry?.evening);

  if (input.slot === 'morning' || input.slot === 'full_day') {
    if (nextEntry) nextDay.morning = nextEntry;
  } else if (morningExisting) {
    nextDay.morning = morningExisting;
  }

  if (input.slot === 'evening' || input.slot === 'full_day') {
    if (nextEntry) nextDay.evening = nextEntry;
  } else if (eveningExisting) {
    nextDay.evening = eveningExisting;
  }

  return nextDay;
}

export function matchesCapacityBand(capacity: number, band: HallCapacityBand): boolean {
  if (band === 'all') return true;
  if (band === 'small') return capacity < 200;
  if (band === 'medium') return capacity >= 200 && capacity <= 500;
  return capacity > 500;
}

export function formatSlotLabel(slot: HallSlot, locale: 'en' | 'kn' = 'en'): string {
  if (locale === 'kn') {
    if (slot === 'morning') return 'ಬೆಳಗ್ಗೆ';
    if (slot === 'evening') return 'ಸಂಜೆ';
    return 'ಪೂರ್ಣ ದಿನ';
  }
  if (slot === 'morning') return 'Morning';
  if (slot === 'evening') return 'Evening';
  return 'Full Day';
}

export function buildHallContactLinks(input: {
  name: string;
  phone?: string;
  whatsappPhone?: string;
  address?: string;
  townName?: string;
}) {
  return {
    phoneHref: buildPhoneHref(input.phone),
    whatsappHref: buildWhatsAppHref(
      input.whatsappPhone || input.phone,
      `Hi, I found ${input.name} on HyloDirect. I would like to check availability and tariff.`
    ),
    mapsHref: buildGoogleMapsUrl({
      name: input.name,
      address: input.address,
      townName: input.townName,
    }),
  };
}

export function buildHallBookingWhatsAppReply(input: {
  buyerPhone: string;
  buyerName: string;
  hallName: string;
  bookingRef: string;
  date: string;
  slot: HallSlot;
  status: 'confirmed' | 'declined' | 'hold';
  advancePaidInr?: number;
  balanceDueInr?: number;
  locale: 'en' | 'kn';
}): string | undefined {
  const slotLabel = formatSlotLabel(input.slot, input.locale);
  const adv = Number(input.advancePaidInr || 0);
  const bal = Number(input.balanceDueInr || 0);
  const noteParts: string[] = [];
  if (adv > 0) {
    noteParts.push(
      input.locale === 'kn'
        ? `ಮುಂಗಡ ದಾಖಲಾಗಿದೆ: ${formatInrAmount(adv)}`
        : `Advance noted: ${formatInrAmount(adv)}`
    );
  }
  if (bal > 0) {
    noteParts.push(
      input.locale === 'kn'
        ? `ಬಾಕಿ: ${formatInrAmount(bal)}`
        : `Balance due: ${formatInrAmount(bal)}`
    );
  }
  const paymentLine = noteParts.join(' | ');

  const text =
    input.locale === 'kn'
      ? input.status === 'confirmed'
        ? [
            `ನಮಸ್ಕಾರ ${input.buyerName},`,
            `${input.hallName} ನಲ್ಲಿ ನಿಮ್ಮ ದಿನಾಂಕ ${input.date} (${slotLabel}) ಬುಕಿಂಗ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ.`,
            `ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ: ${input.bookingRef}`,
            paymentLine,
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `ನಮಸ್ಕಾರ ${input.buyerName},`,
            `${input.hallName} ನಲ್ಲಿ ${input.date} (${slotLabel}) ದಿನಾಂಕ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೇರೆ ದಿನಾಂಕ ಆಯ್ಕೆ ಮಾಡಿ.`,
            `ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ: ${input.bookingRef}`,
          ].join('\n')
      : input.status === 'confirmed'
        ? [
            `Hi ${input.buyerName},`,
            `Your booking at ${input.hallName} for ${input.date} (${slotLabel}) is confirmed.`,
            `Ref: ${input.bookingRef}`,
            paymentLine,
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `Hi ${input.buyerName},`,
            `Sorry, ${input.hallName} is unavailable on ${input.date} (${slotLabel}). Please check another date on HyloDirect.`,
            `Ref: ${input.bookingRef}`,
          ].join('\n');

  return buildWhatsAppHref(input.buyerPhone, text);
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function isSafePhotoUrl(url: string): boolean {
  if (!url || url.length > 600) return false;
  return url.startsWith('https://') || url.startsWith('/');
}

export interface ValidatedHallInput {
  townId: string;
  townName: string;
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
}

export function validateHallPayload(
  body: unknown
): { ok: true; data: ValidatedHallInput } | { ok: false; error: string; code: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.', code: 'INVALID_BODY' };
  }
  const src = body as Record<string, unknown>;
  if (!isValidTownId(src.townId)) {
    return { ok: false, error: 'Select a valid town.', code: 'INVALID_TOWN' };
  }
  const townId = (src.townId as string).trim().toLowerCase();
  const townName = cleanText(src.townName, 80) || townId;
  const nameEn = cleanText(src.nameEn, 100);
  if (nameEn.length < 2) {
    return { ok: false, error: 'Hall name must be at least 2 characters.', code: 'INVALID_NAME' };
  }
  const nameKn = cleanText(src.nameKn, 140) || nameEn;
  const address = cleanText(src.address, 240);
  if (address.length < 4) {
    return { ok: false, error: 'Enter the full hall address or landmark.', code: 'INVALID_ADDRESS' };
  }
  const phone = normalizeIndianPhoneDigits(src.phone);
  if (!phone) {
    return { ok: false, error: 'Enter a valid 10-digit mobile number.', code: 'INVALID_PHONE' };
  }
  const whatsappPhone = normalizeIndianPhoneDigits(src.whatsappPhone) || phone;

  const capacity = Math.round(Number(src.capacity));
  if (!Number.isFinite(capacity) || capacity < 20 || capacity > 10000) {
    return { ok: false, error: 'Capacity must be between 20 and 10,000.', code: 'INVALID_CAPACITY' };
  }
  const guestRoomsCount = Math.max(0, Math.min(200, Math.round(Number(src.guestRoomsCount || 0))));
  const startingTariffInr = Math.round(Number(src.startingTariffInr));
  if (!Number.isFinite(startingTariffInr) || startingTariffInr < 500 || startingTariffInr > 5000000) {
    return { ok: false, error: 'Enter a valid starting tariff in INR.', code: 'INVALID_TARIFF' };
  }

  const photos = Array.isArray(src.photos)
    ? Array.from(
        new Set(
          src.photos
            .map((p) => (typeof p === 'string' ? p.trim() : ''))
            .filter(isSafePhotoUrl)
            .slice(0, HALL_MAX_PHOTOS)
        )
      )
    : [];

  return {
    ok: true,
    data: {
      townId,
      townName,
      nameEn,
      nameKn,
      address,
      phone,
      whatsappPhone,
      capacity,
      isAc: Boolean(src.isAc),
      vegOnly: Boolean(src.vegOnly),
      hasParking: Boolean(src.hasParking),
      hasDiningHall: Boolean(src.hasDiningHall),
      guestRoomsCount: Number.isFinite(guestRoomsCount) ? guestRoomsCount : 0,
      startingTariffInr,
      photos,
    },
  };
}

export interface ValidatedBookingRequest {
  date: string;
  slot: HallSlot;
  eventType: string;
  guestCount: number;
  buyerName: string;
  buyerPhone: string;
}

export function validateBookingRequestPayload(
  body: unknown,
  nowMs = Date.now()
): { ok: true; data: ValidatedBookingRequest } | { ok: false; error: string; code: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.', code: 'INVALID_BODY' };
  }
  const src = body as Record<string, unknown>;
  const date = typeof src.date === 'string' ? src.date.trim() : '';
  if (!isValidYmd(date)) {
    return { ok: false, error: 'Select a valid event date.', code: 'INVALID_DATE' };
  }
  if (date < getTodayIstYmd(nowMs)) {
    return { ok: false, error: 'Please select today or a future date.', code: 'PAST_DATE' };
  }
  if (!isValidHallSlot(src.slot)) {
    return { ok: false, error: 'Select Morning, Evening, or Full Day.', code: 'INVALID_SLOT' };
  }
  const buyerName = cleanText(src.buyerName, 80);
  if (buyerName.length < 2) {
    return { ok: false, error: 'Enter your name.', code: 'INVALID_NAME' };
  }
  const buyerPhone = normalizeIndianPhoneDigits(src.buyerPhone);
  if (!buyerPhone) {
    return { ok: false, error: 'Enter a valid 10-digit mobile number.', code: 'INVALID_PHONE' };
  }
  const eventType = cleanText(src.eventType, 50) || 'Event';
  const guestCount = Math.round(Number(src.guestCount || 0));
  if (!Number.isFinite(guestCount) || guestCount < 10 || guestCount > 10000) {
    return { ok: false, error: 'Enter expected guests (10 to 10,000).', code: 'INVALID_GUESTS' };
  }
  return {
    ok: true,
    data: {
      date,
      slot: src.slot,
      eventType,
      guestCount,
      buyerName,
      buyerPhone,
    },
  };
}

export function effectiveBookingStatus<T extends { status: string; holdExpiresAt?: string }>(
  booking: T,
  nowMs = Date.now()
): T['status'] | 'expired' {
  if (booking.status === 'hold' && booking.holdExpiresAt) {
    const expMs = Date.parse(booking.holdExpiresAt);
    if (Number.isFinite(expMs) && nowMs > expMs) return 'expired';
  }
  return booking.status;
}
