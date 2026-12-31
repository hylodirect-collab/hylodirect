import type { NoticeCategory } from '@/lib/design-config';
import {
  TOWN_HUB_MAX_ALERT_IMAGES,
  TOWN_HUB_MAX_BUY_SELL_IMAGES,
  TOWN_HUB_MAX_EVENT_IMAGES,
  TOWN_HUB_MAX_FLASH_DEAL_IMAGES,
  TOWN_HUB_MAX_JOB_IMAGES,
  TOWN_HUB_MAX_RENT_IMAGES,
  TOWN_HUB_MAX_UPDATE_IMAGES,
  type AlertTag,
  type BuySellCategory,
  type ItemCondition,
  type RentCategory,
  type SalaryPeriod,
  type TownListingImage,
  type TownListingPatchAction,
  type TownListingType,
  type TownReportReason,
  type TownUpdatePartnerCredit,
} from '@/lib/town-hub/types';

export const VALID_LISTING_TYPES: readonly TownListingType[] = [
  'update',
  'rent',
  'flash_deal',
  'job',
  'buy_sell',
  'event',
  'alert',
] as const;

export const VALID_BUY_SELL_CATEGORIES: readonly BuySellCategory[] = [
  'Bike',
  'Phone',
  'Furniture',
  'Shop Gear',
  'Other',
] as const;

export const VALID_ITEM_CONDITIONS: readonly ItemCondition[] = [
  'Like New',
  'Good',
  'Fair',
] as const;

export const VALID_ALERT_TAGS: readonly AlertTag[] = [
  'Lost',
  'Found',
  'Blood Donor',
] as const;

export const VALID_NOTICE_CATEGORIES: readonly NoticeCategory[] = [
  'Power',
  'Water',
  'Market',
  'Holiday',
  'Traffic',
] as const;

export const VALID_RENT_CATEGORIES: readonly RentCategory[] = [
  'Home',
  'Shop',
  'Room',
] as const;

export const VALID_SALARY_PERIODS: readonly SalaryPeriod[] = [
  'monthly',
  'daily',
] as const;

export const VALID_REPORT_REASONS: readonly TownReportReason[] = [
  'already_sold_or_rented',
  'already_filled',
  'spam_or_fake',
  'wrong_info',
  'inappropriate',
] as const;

export const VALID_PATCH_ACTIONS: readonly TownListingPatchAction[] = [
  'mark_rented',
  'end_deal',
  'renew_30d',
  'mark_filled',
  'renew_15d',
  'mark_sold',
  'approve_alert',
  'reject_alert',
  'unpin',
  'clear_alert',
  'restore_active',
  'archive',
] as const;

export function isValidBuySellCategory(value: unknown): value is BuySellCategory {
  return (
    typeof value === 'string' &&
    (VALID_BUY_SELL_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isValidItemCondition(value: unknown): value is ItemCondition {
  return (
    typeof value === 'string' &&
    (VALID_ITEM_CONDITIONS as readonly string[]).includes(value)
  );
}

export function isValidAlertTag(value: unknown): value is AlertTag {
  return (
    typeof value === 'string' &&
    (VALID_ALERT_TAGS as readonly string[]).includes(value)
  );
}

export function isValidUtr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{12}$/.test(value.trim());
}

export function isValidListingType(value: unknown): value is TownListingType {
  return typeof value === 'string' && (VALID_LISTING_TYPES as readonly string[]).includes(value);
}

export function isValidNoticeCategory(value: unknown): value is NoticeCategory {
  return (
    typeof value === 'string' &&
    (VALID_NOTICE_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isValidRentCategory(value: unknown): value is RentCategory {
  return (
    typeof value === 'string' &&
    (VALID_RENT_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isValidSalaryPeriod(value: unknown): value is SalaryPeriod {
  return (
    typeof value === 'string' &&
    (VALID_SALARY_PERIODS as readonly string[]).includes(value)
  );
}

export function isValidReportReason(value: unknown): value is TownReportReason {
  return (
    typeof value === 'string' &&
    (VALID_REPORT_REASONS as readonly string[]).includes(value)
  );
}

export function isValidTownId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[a-z0-9][a-z0-9_-]{1,63}$/.test(value.trim().toLowerCase())
  );
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function cleanMultilineText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function isSafeImageUrl(url: string): boolean {
  if (!url || url.length > 600) return false;
  return url.startsWith('https://') || url.startsWith('/');
}

export function sanitizeTownImages(
  raw: unknown,
  maxCount: number,
  fallbackAlt: string
): TownListingImage[] {
  if (!Array.isArray(raw)) return [];
  const result: TownListingImage[] = [];
  for (const entry of raw) {
    if (result.length >= maxCount) break;
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const src = typeof rec.src === 'string' ? rec.src.trim() : '';
    if (!isSafeImageUrl(src)) continue;
    const alt = cleanText(rec.alt, 140) || fallbackAlt;
    const publicId = cleanText(rec.publicId, 180) || undefined;
    result.push({ src, alt, ...(publicId ? { publicId } : {}) });
  }
  return result;
}

export function normalizeIndianPhoneDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.length === 10 && /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

export function buildPhoneHref(phone?: string): string | undefined {
  const digits = normalizeIndianPhoneDigits(phone);
  return digits ? `tel:+91${digits}` : undefined;
}

export function buildWhatsAppHref(
  phone?: string,
  message?: string
): string | undefined {
  const digits = normalizeIndianPhoneDigits(phone);
  if (!digits) return undefined;
  const text = message ? `?text=${encodeURIComponent(message.slice(0, 300))}` : '';
  return `https://wa.me/91${digits}${text}`;
}

export function formatInrAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `\u20B9${safe.toLocaleString('en-IN')}`;
}

export function formatSalaryRange(
  salaryMin?: number,
  salaryMax?: number,
  period: SalaryPeriod = 'monthly',
  labels?: { perMonth: string; perDay: string; negotiable: string }
): string {
  const suffix = period === 'daily' ? (labels?.perDay ?? '/day') : (labels?.perMonth ?? '/mo');
  const hasMin = typeof salaryMin === 'number' && Number.isFinite(salaryMin) && salaryMin > 0;
  const hasMax = typeof salaryMax === 'number' && Number.isFinite(salaryMax) && salaryMax > 0;
  if (hasMin && hasMax && salaryMax !== salaryMin) {
    return `${formatInrAmount(salaryMin)} – ${formatInrAmount(salaryMax)}${suffix}`;
  }
  if (hasMin) return `${formatInrAmount(salaryMin)}${suffix}`;
  if (hasMax) return `${formatInrAmount(salaryMax)}${suffix}`;
  return labels?.negotiable ?? 'Negotiable';
}

export function getEndOfIstDayIso(now = new Date()): string {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(now.getTime() + istOffsetMs);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const day = istNow.getUTCDate();
  const istEndUtcMs = Date.UTC(year, month, day, 23, 59, 59, 999) - istOffsetMs;
  return new Date(istEndUtcMs).toISOString();
}

export type ValidatedCreatePayload =
  | {
      type: 'update';
      townId: string;
      townName: string;
      isPinned: boolean;
      category: NoticeCategory;
      title: string;
      body: string;
      windowText?: string;
      sourceLabel: string;
      partnerCredit?: TownUpdatePartnerCredit;
      images: TownListingImage[];
      expiresAt?: string;
    }
  | {
      type: 'rent';
      townId: string;
      townName: string;
      category: RentCategory;
      title: string;
      description: string;
      rentAmount: number;
      depositAmount?: number;
      area: string;
      contactPhone: string;
      whatsappNumber?: string;
      images: TownListingImage[];
    }
  | {
      type: 'flash_deal';
      townId: string;
      townName: string;
      title: string;
      priceAmount: number;
      mrpAmount?: number;
      quantityCap: number;
      area: string;
      images: TownListingImage[];
    }
  | {
      type: 'job';
      townId: string;
      townName: string;
      roleTitle: string;
      businessName: string;
      description?: string;
      salaryMin?: number;
      salaryMax?: number;
      salaryPeriod: SalaryPeriod;
      timings: string;
      area: string;
      contactPhone: string;
      whatsappNumber?: string;
      isUrgentHiring: boolean;
      images: TownListingImage[];
    }
  | {
      type: 'buy_sell';
      townId: string;
      townName: string;
      itemCategory: BuySellCategory;
      title: string;
      description: string;
      priceAmount: number;
      condition: ItemCondition;
      area: string;
      contactPhone: string;
      whatsappNumber?: string;
      images: TownListingImage[];
    }
  | {
      type: 'event';
      townId: string;
      townName: string;
      title: string;
      description: string;
      eventDateTime: string;
      venue: string;
      area: string;
      organizerName: string;
      contactPhone?: string;
      partnerCredit?: TownUpdatePartnerCredit;
      images: TownListingImage[];
    }
  | {
      type: 'alert';
      townId: string;
      townName: string;
      alertTag: AlertTag;
      title: string;
      description: string;
      area: string;
      contactPhone: string;
      whatsappNumber?: string;
      images: TownListingImage[];
    };

export function validateCreateTownListing(
  body: unknown
): { ok: true; data: ValidatedCreatePayload } | { ok: false; error: string; code: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.', code: 'INVALID_BODY' };
  }
  const src = body as Record<string, unknown>;
  const type = src.type;
  if (!isValidListingType(type)) {
    return { ok: false, error: 'Invalid listing type.', code: 'INVALID_TYPE' };
  }
  if (!isValidTownId(src.townId)) {
    return { ok: false, error: 'Valid townId is required.', code: 'INVALID_TOWN' };
  }
  const townId = (src.townId as string).trim().toLowerCase();
  const townName = cleanText(src.townName, 80) || townId;

  if (type === 'update') {
    if (!isValidNoticeCategory(src.category)) {
      return { ok: false, error: 'Valid notice category is required.', code: 'INVALID_CATEGORY' };
    }
    const title = cleanText(src.title, 120);
    const bodyText = cleanMultilineText(src.body, 800);
    const sourceLabel = cleanText(src.sourceLabel, 140);
    if (title.length < 3) {
      return { ok: false, error: 'Notice title must be at least 3 characters.', code: 'INVALID_TITLE' };
    }
    if (bodyText.length < 5) {
      return { ok: false, error: 'Notice summary must be at least 5 characters.', code: 'INVALID_BODY_TEXT' };
    }
    if (sourceLabel.length < 3) {
      return { ok: false, error: 'Source reference is required for verified notices.', code: 'SOURCE_REQUIRED' };
    }
    const windowText = cleanText(src.windowText, 120) || undefined;
    let partnerCredit: TownUpdatePartnerCredit | undefined;
    if (src.partnerCredit && typeof src.partnerCredit === 'object') {
      const pc = src.partnerCredit as Record<string, unknown>;
      const name = cleanText(pc.name, 80);
      const note = cleanText(pc.note, 240) || undefined;
      if (name) {
        partnerCredit = { name, ...(note ? { note } : {}) };
      }
    }
    const expiresAtRaw = typeof src.expiresAt === 'string' ? Date.parse(src.expiresAt) : NaN;
    const expiresAt =
      Number.isFinite(expiresAtRaw) && expiresAtRaw > Date.now()
        ? new Date(expiresAtRaw).toISOString()
        : undefined;
    const images = sanitizeTownImages(src.images, TOWN_HUB_MAX_UPDATE_IMAGES, title);
    return {
      ok: true,
      data: {
        type: 'update',
        townId,
        townName,
        isPinned: Boolean(src.isPinned),
        category: src.category,
        title,
        body: bodyText,
        ...(windowText ? { windowText } : {}),
        sourceLabel,
        ...(partnerCredit ? { partnerCredit } : {}),
        images,
        ...(expiresAt ? { expiresAt } : {}),
      },
    };
  }

  if (type === 'rent') {
    if (!isValidRentCategory(src.category)) {
      return { ok: false, error: 'Valid rental category is required.', code: 'INVALID_CATEGORY' };
    }
    const title = cleanText(src.title, 120);
    const description = cleanMultilineText(src.description, 1000);
    const area = cleanText(src.area, 100);
    const rentAmount = Math.round(Number(src.rentAmount));
    const depositRaw = src.depositAmount;
    const depositAmount =
      depositRaw !== undefined && depositRaw !== null && depositRaw !== ''
        ? Math.round(Number(depositRaw))
        : undefined;
    const contactPhone = normalizeIndianPhoneDigits(src.contactPhone);
    const whatsappDigits = normalizeIndianPhoneDigits(src.whatsappNumber);
    if (title.length < 3) {
      return { ok: false, error: 'Listing title must be at least 3 characters.', code: 'INVALID_TITLE' };
    }
    if (!Number.isFinite(rentAmount) || rentAmount < 500 || rentAmount > 10_000_000) {
      return { ok: false, error: 'Enter a valid monthly rent amount.', code: 'INVALID_RENT' };
    }
    if (depositAmount !== undefined && (!Number.isFinite(depositAmount) || depositAmount < 0 || depositAmount > 50_000_000)) {
      return { ok: false, error: 'Enter a valid deposit amount.', code: 'INVALID_DEPOSIT' };
    }
    if (area.length < 2) {
      return { ok: false, error: 'Area or landmark is required.', code: 'INVALID_AREA' };
    }
    if (!contactPhone) {
      return { ok: false, error: 'Enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' };
    }
    const images = sanitizeTownImages(src.images, TOWN_HUB_MAX_RENT_IMAGES, title);
    return {
      ok: true,
      data: {
        type: 'rent',
        townId,
        townName,
        category: src.category,
        title,
        description,
        rentAmount,
        ...(depositAmount !== undefined ? { depositAmount } : {}),
        area,
        contactPhone,
        ...(whatsappDigits ? { whatsappNumber: whatsappDigits } : {}),
        images,
      },
    };
  }

  if (type === 'job') {
    const roleTitle = cleanText(src.roleTitle, 100);
    const businessName = cleanText(src.businessName, 100);
    const description = cleanMultilineText(src.description, 800) || undefined;
    const timings = cleanText(src.timings, 80);
    const area = cleanText(src.area, 100);
    const salaryPeriod: SalaryPeriod = isValidSalaryPeriod(src.salaryPeriod)
      ? src.salaryPeriod
      : 'monthly';
    const minRaw = src.salaryMin;
    const maxRaw = src.salaryMax;
    const salaryMin =
      minRaw !== undefined && minRaw !== null && minRaw !== ''
        ? Math.round(Number(minRaw))
        : undefined;
    const salaryMax =
      maxRaw !== undefined && maxRaw !== null && maxRaw !== ''
        ? Math.round(Number(maxRaw))
        : undefined;
    const contactPhone = normalizeIndianPhoneDigits(src.contactPhone);
    const whatsappDigits = normalizeIndianPhoneDigits(src.whatsappNumber);

    if (roleTitle.length < 2) {
      return { ok: false, error: 'Role title must be at least 2 characters.', code: 'INVALID_ROLE_TITLE' };
    }
    if (businessName.length < 2) {
      return { ok: false, error: 'Business or shop name is required.', code: 'INVALID_BUSINESS_NAME' };
    }
    if (timings.length < 2) {
      return { ok: false, error: 'Work timings are required.', code: 'INVALID_TIMINGS' };
    }
    if (area.length < 2) {
      return { ok: false, error: 'Area or landmark is required.', code: 'INVALID_AREA' };
    }
    if (salaryMin !== undefined && (!Number.isFinite(salaryMin) || salaryMin < 0 || salaryMin > 5_000_000)) {
      return { ok: false, error: 'Enter a valid minimum salary.', code: 'INVALID_SALARY' };
    }
    if (salaryMax !== undefined && (!Number.isFinite(salaryMax) || salaryMax < 0 || salaryMax > 5_000_000)) {
      return { ok: false, error: 'Enter a valid maximum salary.', code: 'INVALID_SALARY' };
    }
    if (salaryMin !== undefined && salaryMax !== undefined && salaryMax < salaryMin) {
      return { ok: false, error: 'Maximum salary must be at least minimum salary.', code: 'INVALID_SALARY_RANGE' };
    }
    if (!contactPhone) {
      return { ok: false, error: 'Enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' };
    }
    const images = sanitizeTownImages(src.images, TOWN_HUB_MAX_JOB_IMAGES, roleTitle);
    return {
      ok: true,
      data: {
        type: 'job',
        townId,
        townName,
        roleTitle,
        businessName,
        ...(description ? { description } : {}),
        ...(salaryMin !== undefined ? { salaryMin } : {}),
        ...(salaryMax !== undefined ? { salaryMax } : {}),
        salaryPeriod,
        timings,
        area,
        contactPhone,
        ...(whatsappDigits ? { whatsappNumber: whatsappDigits } : {}),
        isUrgentHiring: Boolean(src.isUrgentHiring),
        images,
      },
    };
  }

  if (type === 'buy_sell') {
    if (!isValidBuySellCategory(src.itemCategory)) {
      return { ok: false, error: 'Valid item category is required.', code: 'INVALID_CATEGORY' };
    }
    if (!isValidItemCondition(src.condition)) {
      return { ok: false, error: 'Valid item condition is required.', code: 'INVALID_CONDITION' };
    }
    const title = cleanText(src.title, 120);
    const description = cleanMultilineText(src.description, 1000);
    const area = cleanText(src.area, 100);
    const priceAmount = Math.round(Number(src.priceAmount));
    const contactPhone = normalizeIndianPhoneDigits(src.contactPhone);
    const whatsappDigits = normalizeIndianPhoneDigits(src.whatsappNumber);
    if (title.length < 3) {
      return { ok: false, error: 'Item title must be at least 3 characters.', code: 'INVALID_TITLE' };
    }
    if (!Number.isFinite(priceAmount) || priceAmount < 1 || priceAmount > 50_000_000) {
      return { ok: false, error: 'Enter a valid selling price.', code: 'INVALID_PRICE' };
    }
    if (area.length < 2) {
      return { ok: false, error: 'Area or landmark is required.', code: 'INVALID_AREA' };
    }
    if (!contactPhone) {
      return { ok: false, error: 'Enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' };
    }
    const images = sanitizeTownImages(src.images, TOWN_HUB_MAX_BUY_SELL_IMAGES, title);
    return {
      ok: true,
      data: {
        type: 'buy_sell',
        townId,
        townName,
        itemCategory: src.itemCategory,
        title,
        description,
        priceAmount,
        condition: src.condition,
        area,
        contactPhone,
        ...(whatsappDigits ? { whatsappNumber: whatsappDigits } : {}),
        images,
      },
    };
  }

  if (type === 'event') {
    const title = cleanText(src.title, 120);
    const description = cleanMultilineText(src.description, 1000);
    const venue = cleanText(src.venue, 120);
    const area = cleanText(src.area, 100);
    const organizerName = cleanText(src.organizerName, 100);
    const contactPhone = normalizeIndianPhoneDigits(src.contactPhone);
    const eventMs = typeof src.eventDateTime === 'string' ? Date.parse(src.eventDateTime) : NaN;
    if (title.length < 3) {
      return { ok: false, error: 'Event title must be at least 3 characters.', code: 'INVALID_TITLE' };
    }
    if (!Number.isFinite(eventMs) || eventMs < Date.now() - 60 * 60 * 1000) {
      return { ok: false, error: 'Enter a valid upcoming event date and time.', code: 'INVALID_EVENT_DATE' };
    }
    if (venue.length < 2) {
      return { ok: false, error: 'Venue is required.', code: 'INVALID_VENUE' };
    }
    if (area.length < 2) {
      return { ok: false, error: 'Area or landmark is required.', code: 'INVALID_AREA' };
    }
    if (organizerName.length < 2) {
      return { ok: false, error: 'Organizer name is required.', code: 'INVALID_ORGANIZER' };
    }
    let partnerCredit: TownUpdatePartnerCredit | undefined;
    if (src.partnerCredit && typeof src.partnerCredit === 'object') {
      const pc = src.partnerCredit as Record<string, unknown>;
      const name = cleanText(pc.name, 80);
      const note = cleanText(pc.note, 240) || undefined;
      if (name) partnerCredit = { name, ...(note ? { note } : {}) };
    }
    const images = sanitizeTownImages(src.images, TOWN_HUB_MAX_EVENT_IMAGES, title);
    return {
      ok: true,
      data: {
        type: 'event',
        townId,
        townName,
        title,
        description,
        eventDateTime: new Date(eventMs).toISOString(),
        venue,
        area,
        organizerName,
        ...(contactPhone ? { contactPhone } : {}),
        ...(partnerCredit ? { partnerCredit } : {}),
        images,
      },
    };
  }

  if (type === 'alert') {
    if (!isValidAlertTag(src.alertTag)) {
      return { ok: false, error: 'Valid alert tag is required.', code: 'INVALID_ALERT_TAG' };
    }
    const title = cleanText(src.title, 120);
    const description = cleanMultilineText(src.description, 800);
    const area = cleanText(src.area, 100);
    const contactPhone = normalizeIndianPhoneDigits(src.contactPhone);
    const whatsappDigits = normalizeIndianPhoneDigits(src.whatsappNumber);
    if (title.length < 3) {
      return { ok: false, error: 'Alert title must be at least 3 characters.', code: 'INVALID_TITLE' };
    }
    if (description.length < 5) {
      return { ok: false, error: 'Provide brief helpful details.', code: 'INVALID_DESCRIPTION' };
    }
    if (area.length < 2) {
      return { ok: false, error: 'Area or landmark is required.', code: 'INVALID_AREA' };
    }
    if (!contactPhone) {
      return { ok: false, error: 'Enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' };
    }
    const images = sanitizeTownImages(src.images, TOWN_HUB_MAX_ALERT_IMAGES, title);
    return {
      ok: true,
      data: {
        type: 'alert',
        townId,
        townName,
        alertTag: src.alertTag,
        title,
        description,
        area,
        contactPhone,
        ...(whatsappDigits ? { whatsappNumber: whatsappDigits } : {}),
        images,
      },
    };
  }

  // flash_deal
  const title = cleanText(src.title, 120);
  const area = cleanText(src.area, 100);
  const priceAmount = Math.round(Number(src.priceAmount));
  const mrpRaw = src.mrpAmount;
  const mrpAmount =
    mrpRaw !== undefined && mrpRaw !== null && mrpRaw !== ''
      ? Math.round(Number(mrpRaw))
      : undefined;
  const quantityCap = Math.round(Number(src.quantityCap));
  if (title.length < 3) {
    return { ok: false, error: 'Deal title must be at least 3 characters.', code: 'INVALID_TITLE' };
  }
  if (!Number.isFinite(priceAmount) || priceAmount < 1 || priceAmount > 500_000) {
    return { ok: false, error: 'Enter a valid deal price.', code: 'INVALID_PRICE' };
  }
  if (mrpAmount !== undefined && (!Number.isFinite(mrpAmount) || mrpAmount < priceAmount || mrpAmount > 500_000)) {
    return { ok: false, error: 'MRP must be greater than or equal to deal price.', code: 'INVALID_MRP' };
  }
  if (!Number.isFinite(quantityCap) || quantityCap < 1 || quantityCap > 500) {
    return { ok: false, error: 'Quantity cap must be between 1 and 500.', code: 'INVALID_QUANTITY' };
  }
  const images = sanitizeTownImages(src.images, TOWN_HUB_MAX_FLASH_DEAL_IMAGES, title);
  return {
    ok: true,
    data: {
      type: 'flash_deal',
      townId,
      townName,
      title,
      priceAmount,
      ...(mrpAmount !== undefined ? { mrpAmount } : {}),
      quantityCap,
      area,
      images,
    },
  };
}

export function validatePatchAction(
  value: unknown
): TownListingPatchAction | null {
  return typeof value === 'string' &&
    (VALID_PATCH_ACTIONS as readonly string[]).includes(value)
    ? (value as TownListingPatchAction)
    : null;
}

export function validateUpdateEditFields(raw: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (isValidNoticeCategory(raw.category)) patch.category = raw.category;
  if (typeof raw.title === 'string' && raw.title.trim().length >= 3) {
    patch.title = cleanText(raw.title, 120);
  }
  if (typeof raw.body === 'string' && raw.body.trim().length >= 5) {
    patch.body = cleanMultilineText(raw.body, 800);
  }
  if (raw.windowText !== undefined) {
    patch.windowText = cleanText(raw.windowText, 120) || '';
  }
  if (typeof raw.sourceLabel === 'string' && raw.sourceLabel.trim().length >= 3) {
    patch.sourceLabel = cleanText(raw.sourceLabel, 140);
  }
  if (typeof raw.isPinned === 'boolean') patch.isPinned = raw.isPinned;
  if (raw.partnerCredit !== undefined) {
    if (raw.partnerCredit && typeof raw.partnerCredit === 'object') {
      const pc = raw.partnerCredit as Record<string, unknown>;
      const name = cleanText(pc.name, 80);
      const note = cleanText(pc.note, 240) || undefined;
      patch.partnerCredit = name ? { name, ...(note ? { note } : {}) } : null;
    } else {
      patch.partnerCredit = null;
    }
  }
  if (raw.images !== undefined) {
    const fallback = typeof patch.title === 'string' ? patch.title : 'Town notice';
    patch.images = sanitizeTownImages(raw.images, TOWN_HUB_MAX_UPDATE_IMAGES, fallback);
  }
  return patch;
}
