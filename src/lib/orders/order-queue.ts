/**
 * Shared order queue predicates and sorting helpers used across
 * Admin, Seller (Store Owner), and Customer portals (both server and client).
 */

export const TERMINAL_OR_CANCELLED_STATUSES = new Set([
  'CANCELLED',
  'AUTO_CANCELLED',
  'REJECTED',
  'EXPIRED',
  'COMPLETED',
  'DELIVERED',
]);

export const CANCELLED_OR_EXCEPTION_STATUSES = new Set([
  'CANCELLED',
  'AUTO_CANCELLED',
  'REJECTED',
  'EXPIRED',
]);

export const ACTIVE_IN_PROGRESS_STATUSES = new Set([
  'ACCEPTED',
  'PREPARING', // Legacy compatibility — displayed as Accepted in UI
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
]);

type TimestampLike =
  | string
  | number
  | Date
  | { toMillis?: () => number; seconds?: number; _seconds?: number }
  | null
  | undefined;

export interface OrderQueueCandidate {
  id?: string;
  status?: unknown;
  createdAt?: TimestampLike;
  acceptDeadlineAt?: TimestampLike;
  autoCancelMinutes?: unknown;
  cancellationRequested?: unknown;
}

/**
 * Safely converts Firestore Timestamp, ISO string, Date, or epoch seconds/ms into ms.
 * Returns 0 when absent or unparseable.
 */
export function getOrderTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Handle Unix epoch in seconds vs milliseconds
    return value > 0 && value < 1_000_000_000_000 ? value * 1000 : value;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value === 'object') {
    const obj = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    const sec =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
          ? obj._seconds
          : NaN;
    if (Number.isFinite(sec)) {
      return sec * 1000;
    }
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric) && /^\d+$/.test(trimmed)) {
      return numeric > 0 && numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
    }
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Default comparator: always sorts orders by createdAt descending (newest first).
 */
export function compareOrdersNewestFirst<
  T extends { id?: string; createdAt?: unknown },
>(a: T, b: T): number {
  const diff = getOrderTimestampMs(b.createdAt) - getOrderTimestampMs(a.createdAt);
  if (diff !== 0) return diff;
  return String(b.id || '').localeCompare(String(a.id || ''));
}

/**
 * Returns true if a PENDING_ACCEPTANCE order has already passed its SLA auto-cancel deadline.
 */
export function isOrderAcceptDeadlineExpired(
  order: OrderQueueCandidate,
  nowMs: number = Date.now()
): boolean {
  const deadlineMs = getOrderTimestampMs(order.acceptDeadlineAt);
  if (deadlineMs > 0) {
    return deadlineMs <= nowMs;
  }
  const createdMs = getOrderTimestampMs(order.createdAt);
  if (createdMs > 0) {
    const rawMins = Number(order.autoCancelMinutes);
    const windowMinutes =
      Number.isFinite(rawMins) && rawMins > 0 ? Math.min(240, Math.round(rawMins)) : 20;
    return createdMs + windowMinutes * 60_000 <= nowMs;
  }
  return false;
}

/**
 * Single source of truth for genuinely actionable orders awaiting store acceptance.
 * Excludes cancelled, auto-cancelled, rejected, expired, delivered, completed,
 * and orders already past their SLA auto-cancel deadline.
 */
export function isActionablePendingOrder(
  order: OrderQueueCandidate | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!order) return false;
  const status = String(order.status || '').toUpperCase();
  if (status !== 'PENDING_ACCEPTANCE') return false;
  if (TERMINAL_OR_CANCELLED_STATUSES.has(status)) return false;
  return !isOrderAcceptDeadlineExpired(order, nowMs);
}

/**
 * Returns true for orders that are genuinely active (non-final and not expired pending).
 */
export function isActiveActionableOrder(
  order: OrderQueueCandidate | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!order) return false;
  const status = String(order.status || '').toUpperCase();
  if (TERMINAL_OR_CANCELLED_STATUSES.has(status)) return false;
  if (status === 'PENDING_ACCEPTANCE') {
    return !isOrderAcceptDeadlineExpired(order, nowMs);
  }
  return ACTIVE_IN_PROGRESS_STATUSES.has(status);
}

/**
 * Formats a sequential positive integer into a short human-friendly order code:
 * 1 -> A01, 99 -> A99, 100 -> B01, etc.
 */
export function formatShortOrderNumber(seq: number): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  const block = Math.floor((safeSeq - 1) / 99);
  const num = ((safeSeq - 1) % 99) + 1;
  const letter = String.fromCharCode(65 + (block % 26));
  return `${letter}${String(num).padStart(2, '0')}`;
}

/**
 * Returns the short display order number (e.g. A01), safely falling back to
 * the last 4 uppercase chars of the Firestore ID for legacy orders.
 */
export function getOrderDisplayNumber(order: {
  id: string;
  orderNumber?: string | null;
}): string {
  const clean = typeof order.orderNumber === 'string' ? order.orderNumber.trim() : '';
  if (clean) return clean;
  return String(order.id || '').slice(-4).toUpperCase();
}

/**
 * Cleans unit/pack-size labels so nested/unclosed parentheses like
 * "45 ml (Single" or "Combo ((3 items))" display cleanly as a single tag.
 */
export function formatCleanPackSize(unit?: string | null): string {
  const raw = String(unit || '').trim();
  if (!raw) return '';
  let cleaned = raw.replace(/\(\(([^)]+)\)\)/g, '($1)').trim();
  const openCount = (cleaned.match(/\(/g) || []).length;
  const closeCount = (cleaned.match(/\)/g) || []).length;
  if (openCount > closeCount) {
    cleaned = cleaned.replace(/\(([^()]*)$/, ' · $1').replace(/\s+/g, ' ').trim();
  }
  return cleaned;
}

export function getPaymentStatusLabel(
  paymentStatus: string | undefined,
  isKn = false
): string {
  switch (String(paymentStatus || '').toUpperCase()) {
    case 'PENDING_STORE_ACCEPTANCE':
      return isKn ? 'ಅಂಗಡಿ ಒಪ್ಪಿಗೆ ಬಾಕಿ' : 'Awaiting Acceptance';
    case 'UPI_REQUESTED':
      return isKn ? 'UPI ಪಾವತಿ ಬಾಕಿ' : 'UPI Payment Due';
    case 'PAID_CONFIRMED':
      return isKn ? 'ಪಾವತಿಸಲಾಗಿದೆ' : 'Paid';
    case 'AUTO_CANCELLED':
      return isKn ? 'ರದ್ದಾಗಿದೆ' : 'Cancelled';
    default:
      return String(paymentStatus || '').replace(/_/g, ' ');
  }
}

/**
 * Returns true for active cancellation requests awaiting store review.
 */
export function isActionableCancellationRequest(
  order: OrderQueueCandidate | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!order || order.cancellationRequested !== true) return false;
  const status = String(order.status || '').toUpperCase();
  if (TERMINAL_OR_CANCELLED_STATUSES.has(status)) return false;
  if (status === 'PENDING_ACCEPTANCE' && isOrderAcceptDeadlineExpired(order, nowMs)) {
    return false;
  }
  return true;
}

/**
 * Cleans awkward nested unit descriptions on review cards:
 * - "Combo (3 items)" -> "3 items" (so parenthetical renders "(3 items)" instead of "(Combo (3 items))").
 * - "45 ml (Single)" -> "45 ml · Single" (prevents double parentheses like "(45 ml (Single))").
 */
export function formatReviewUnitLabel(unit?: string | null): string {
  const clean = String(unit || '').trim();
  if (!clean) return '';
  const nestedMatch = clean.match(/^combo\s*\((.+)\)$/i);
  if (nestedMatch && nestedMatch[1]) {
    return nestedMatch[1].trim();
  }
  return clean
    .replace(/\s*\(([^()]+)\)\s*/g, ' · $1 ')
    .replace(/\s*·\s*·\s*/g, ' · ')
    .replace(/^\s*·\s*|\s*·\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
