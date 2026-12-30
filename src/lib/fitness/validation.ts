import {
  buildPhoneHref,
  buildWhatsAppHref,
  isValidTownId,
  normalizeIndianPhoneDigits,
} from '@/lib/town-hub/validation';
import { buildGoogleMapsUrl } from '@/lib/maps';
import type {
  GymBatch,
  GymBatchGender,
  GymCoach,
  GymPlan,
  ServiceLeadStatus,
} from '@/lib/fitness/types';

const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const VALID_BATCH_GENDERS: readonly GymBatchGender[] = [
  'unisex',
  'ladies',
  'men',
] as const;

export const VALID_LEAD_STATUSES: readonly ServiceLeadStatus[] = [
  'booked',
  'visited',
  'converted',
  'no_show',
] as const;

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function cleanMultiline(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

export function isValidTimeHHMM(value: unknown): value is string {
  return typeof value === 'string' && TIME_HHMM_RE.test(value.trim());
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const m = TIME_HHMM_RE.exec(hhmm.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatTime12h(hhmm: string): string {
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return hhmm;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Returns current minutes-since-midnight in IST (Asia/Kolkata).
 */
export function getCurrentIstMinutes(nowMs = Date.now()): number {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const d = new Date(nowMs + istOffsetMs);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export interface GymLiveStatus {
  isOpen: boolean;
  activeBatch: GymBatch | null;
  nextBatch: GymBatch | null;
  batchStates: Array<{
    batch: GymBatch;
    isActive: boolean;
    isPast: boolean;
    isUpcoming: boolean;
  }>;
}

export function computeGymOpenStatus(
  batches: GymBatch[],
  nowMs = Date.now()
): GymLiveStatus {
  const nowMin = getCurrentIstMinutes(nowMs);
  let activeBatch: GymBatch | null = null;
  let nextBatch: GymBatch | null = null;
  let nextDiff = Number.POSITIVE_INFINITY;

  const batchStates = batches.map((batch) => {
    const start = parseTimeToMinutes(batch.startTime);
    const end = parseTimeToMinutes(batch.endTime);
    if (start === null || end === null) {
      return { batch, isActive: false, isPast: false, isUpcoming: false };
    }
    const overnight = end <= start;
    const isActive = overnight
      ? nowMin >= start || nowMin < end
      : nowMin >= start && nowMin < end;
    const isPast = !overnight && !isActive && nowMin >= end;
    const isUpcoming = !isActive && !isPast;

    if (isActive && !activeBatch) activeBatch = batch;
    if (!isActive) {
      const diff = start >= nowMin ? start - nowMin : 24 * 60 - nowMin + start;
      if (diff < nextDiff) {
        nextDiff = diff;
        nextBatch = batch;
      }
    }
    return { batch, isActive, isPast, isUpcoming };
  });

  return {
    isOpen: Boolean(activeBatch),
    activeBatch,
    nextBatch,
    batchStates,
  };
}

export function inferPlanMonths(plan: GymPlan): number {
  if (typeof plan.months === 'number' && Number.isFinite(plan.months) && plan.months > 0) {
    return plan.months;
  }
  const label = (plan.durationLabel || '').toLowerCase();
  if (label.includes('12') || label.includes('year') || label.includes('annual')) return 12;
  if (label.includes('6') || label.includes('half')) return 6;
  if (label.includes('3') || label.includes('quarter')) return 3;
  if (label.includes('2')) return 2;
  const numMatch = /(\d+)\s*m/.exec(label);
  if (numMatch) {
    const n = Number(numMatch[1]);
    if (n >= 1 && n <= 36) return n;
  }
  return 1;
}

export function getLowestMonthlyPrice(plans: GymPlan[]): number | null {
  if (!Array.isArray(plans) || plans.length === 0) return null;
  let lowest = Number.POSITIVE_INFINITY;
  for (const plan of plans) {
    if (!Number.isFinite(plan.priceInr) || plan.priceInr <= 0) continue;
    const months = inferPlanMonths(plan);
    const monthly = Math.round(plan.priceInr / months);
    if (monthly > 0 && monthly < lowest) lowest = monthly;
  }
  return Number.isFinite(lowest) ? lowest : null;
}

/**
 * Normalizes an Instagram handle ("@mygym", "mygym") or URL ("https://instagram.com/mygym")
 * into a safe canonical `https://instagram.com/<handle>` link, or undefined if invalid.
 */
export function normalizeInstagramInput(raw: unknown): {
  stored?: string;
  href?: string;
} {
  if (typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  // Handle full URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'instagram.com' && host !== 'www.instagram.com' && host !== 'm.instagram.com') {
        return {};
      }
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (!/^[a-zA-Z0-9._]{1,30}$/.test(seg)) return {};
      return {
        stored: `@${seg}`,
        href: `https://instagram.com/${seg}`,
      };
    } catch {
      return {};
    }
  }

  // Handle bare handle or @handle
  const handle = trimmed.replace(/^@+/, '').replace(/\/+$/, '');
  if (!/^[a-zA-Z0-9._]{1,30}$/.test(handle)) return {};
  return {
    stored: `@${handle}`,
    href: `https://instagram.com/${handle}`,
  };
}

export function buildGymContactLinks(input: {
  name: string;
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  address?: string;
  landmark?: string;
  townName?: string;
}) {
  const phoneHref = buildPhoneHref(input.phone);
  const whatsappHref = buildWhatsAppHref(
    input.whatsapp || input.phone,
    `Hi, I found ${input.name} on HyloDirect. I would like to know about membership plans and a free trial.`
  );
  const ig = normalizeInstagramInput(input.instagram);
  const mapsHref = buildGoogleMapsUrl({
    name: input.name,
    address: input.address || input.landmark,
    townName: input.townName,
  });
  return {
    phoneHref,
    whatsappHref,
    instagramHref: ig.href,
    mapsHref,
  };
}

function isSafeImageUrl(url: string): boolean {
  if (!url || url.length > 600) return false;
  return url.startsWith('https://') || url.startsWith('/');
}

export function isValidLeadStatus(value: unknown): value is ServiceLeadStatus {
  return (
    typeof value === 'string' &&
    (VALID_LEAD_STATUSES as readonly string[]).includes(value)
  );
}

export interface ValidatedGymPayload {
  townId: string;
  townName: string;
  name: string;
  about: string;
  landmark: string;
  address: string;
  phone: string;
  whatsapp?: string;
  instagram?: string;
  coverImage?: string;
  facilities: string[];
  highlights: string[];
  coaches: GymCoach[];
  batches: GymBatch[];
  plans: GymPlan[];
  admissionFeeInr?: number;
}

export function validateGymPayload(
  body: unknown
): { ok: true; data: ValidatedGymPayload } | { ok: false; error: string; code: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.', code: 'INVALID_BODY' };
  }
  const src = body as Record<string, unknown>;
  if (!isValidTownId(src.townId)) {
    return { ok: false, error: 'Select a valid town.', code: 'INVALID_TOWN' };
  }
  const townId = (src.townId as string).trim().toLowerCase();
  const townName = cleanText(src.townName, 80) || townId;

  const name = cleanText(src.name, 100);
  if (name.length < 2) {
    return { ok: false, error: 'Gym name must be at least 2 characters.', code: 'INVALID_NAME' };
  }
  const about = cleanMultiline(src.about, 800);
  const landmark = cleanText(src.landmark, 120);
  const address = cleanText(src.address, 240);
  if (!landmark && !address) {
    return { ok: false, error: 'Add a landmark or address.', code: 'INVALID_ADDRESS' };
  }

  const phone = normalizeIndianPhoneDigits(src.phone);
  if (!phone) {
    return { ok: false, error: 'Enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' };
  }
  const whatsapp = normalizeIndianPhoneDigits(src.whatsapp) || undefined;
  const ig = normalizeInstagramInput(src.instagram);
  if (typeof src.instagram === 'string' && src.instagram.trim().length > 0 && !ig.stored) {
    return {
      ok: false,
      error: 'Enter a valid Instagram handle or instagram.com URL.',
      code: 'INVALID_INSTAGRAM',
    };
  }

  const coverRaw = typeof src.coverImage === 'string' ? src.coverImage.trim() : '';
  const coverImage = isSafeImageUrl(coverRaw) ? coverRaw : undefined;

  const facilities = Array.isArray(src.facilities)
    ? Array.from(
        new Set(
          src.facilities
            .map((v) => cleanText(v, 40))
            .filter(Boolean)
            .slice(0, 12)
        )
      )
    : [];

  const highlights = Array.isArray(src.highlights)
    ? Array.from(
        new Set(
          src.highlights
            .map((v) => cleanText(v, 60))
            .filter(Boolean)
            .slice(0, 8)
        )
      )
    : [];

  const coaches: GymCoach[] = [];
  if (Array.isArray(src.coaches)) {
    for (const raw of src.coaches.slice(0, 10)) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const coachName = cleanText(rec.name, 60);
      const specialty = cleanText(rec.specialty, 60);
      if (!coachName) continue;
      coaches.push({ name: coachName, specialty: specialty || 'Fitness Coach' });
    }
  }

  const batches: GymBatch[] = [];
  if (Array.isArray(src.batches)) {
    for (const raw of src.batches.slice(0, 10)) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const label = cleanText(rec.label, 50);
      const startTime = typeof rec.startTime === 'string' ? rec.startTime.trim() : '';
      const endTime = typeof rec.endTime === 'string' ? rec.endTime.trim() : '';
      const genderRaw = typeof rec.gender === 'string' ? rec.gender.trim() : 'unisex';
      const gender: GymBatchGender = (VALID_BATCH_GENDERS as readonly string[]).includes(genderRaw)
        ? (genderRaw as GymBatchGender)
        : 'unisex';
      if (!label || !isValidTimeHHMM(startTime) || !isValidTimeHHMM(endTime)) continue;
      batches.push({
        label,
        labelKn: cleanText(rec.labelKn, 80) || label,
        startTime,
        endTime,
        gender,
      });
    }
  }
  if (batches.length === 0) {
    return {
      ok: false,
      error: 'Add at least one valid workout batch with start and end times.',
      code: 'BATCH_REQUIRED',
    };
  }

  const plans: GymPlan[] = [];
  if (Array.isArray(src.plans)) {
    for (const raw of src.plans.slice(0, 8)) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const durationLabel = cleanText(rec.durationLabel, 40);
      const priceInr = Math.round(Number(rec.priceInr));
      const monthsRaw = Number(rec.months);
      if (!durationLabel || !Number.isFinite(priceInr) || priceInr < 100 || priceInr > 500_000) {
        continue;
      }
      plans.push({
        durationLabel,
        priceInr,
        ...(Number.isFinite(monthsRaw) && monthsRaw >= 1 && monthsRaw <= 36
          ? { months: Math.round(monthsRaw) }
          : {}),
      });
    }
  }
  if (plans.length === 0) {
    return {
      ok: false,
      error: 'Add at least one membership fee plan.',
      code: 'PLAN_REQUIRED',
    };
  }

  const admissionRaw = src.admissionFeeInr;
  const admissionFeeInr =
    admissionRaw !== undefined && admissionRaw !== null && admissionRaw !== ''
      ? Math.round(Number(admissionRaw))
      : undefined;
  if (
    admissionFeeInr !== undefined &&
    (!Number.isFinite(admissionFeeInr) || admissionFeeInr < 0 || admissionFeeInr > 50_000)
  ) {
    return { ok: false, error: 'Enter a valid admission fee.', code: 'INVALID_ADMISSION' };
  }

  return {
    ok: true,
    data: {
      townId,
      townName,
      name,
      about,
      landmark: landmark || address,
      address: address || landmark,
      phone,
      ...(whatsapp ? { whatsapp } : {}),
      ...(ig.stored ? { instagram: ig.stored } : {}),
      ...(coverImage ? { coverImage } : {}),
      facilities,
      highlights,
      coaches,
      batches,
      plans,
      ...(admissionFeeInr !== undefined ? { admissionFeeInr } : {}),
    },
  };
}

export function validateTrialBookingPayload(
  body: unknown
):
  | { ok: true; data: { userName: string; userPhone: string; preferredSlot: string } }
  | { ok: false; error: string; code: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.', code: 'INVALID_BODY' };
  }
  const src = body as Record<string, unknown>;
  const userName = cleanText(src.userName, 80);
  const userPhone = normalizeIndianPhoneDigits(src.userPhone);
  const preferredSlot = cleanText(src.preferredSlot, 100);
  if (userName.length < 2) {
    return { ok: false, error: 'Enter your name.', code: 'INVALID_NAME' };
  }
  if (!userPhone) {
    return { ok: false, error: 'Enter a valid 10-digit mobile number.', code: 'INVALID_PHONE' };
  }
  if (!preferredSlot) {
    return { ok: false, error: 'Select a preferred workout slot.', code: 'SLOT_REQUIRED' };
  }
  return { ok: true, data: { userName, userPhone, preferredSlot } };
}
