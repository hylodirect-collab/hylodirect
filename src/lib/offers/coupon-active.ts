export interface OfferScheduleLike {
  startAt?: string | null;
  endAt?: string | null;
  timezone?: string | null;
}

export type OfferWindowState = 'active' | 'inactive' | 'upcoming' | 'expired';

export interface OfferActiveEvaluation {
  state: OfferWindowState;
  active: boolean;
  startMs: number | null;
  endMs: number | null;
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses an offer schedule boundary timestamp.
 * Date-only `YYYY-MM-DD` strings are anchored to IST (`+05:30`) start-of-day or end-of-day
 * so Indian town promos never start/expire 5.5 hours early due to UTC midnight.
 */
export function parseOfferBoundaryMs(
  raw: string | null | undefined,
  boundary: 'start' | 'end'
): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (DATE_ONLY_RE.test(trimmed)) {
    const iso =
      boundary === 'start'
        ? `${trimmed}T00:00:00.000+05:30`
        : `${trimmed}T23:59:59.999+05:30`;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : null;
  }

  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Single source of truth for whether a promotional offer / coupon is currently active.
 * Used identically across public coupon listing, cart validation, and order creation.
 */
export function evaluateOfferActiveWindow(
  input: {
    status?: string | null;
    isActive?: boolean | null;
    schedule?: OfferScheduleLike | null;
  },
  nowMs = Date.now()
): OfferActiveEvaluation {
  const startMs = parseOfferBoundaryMs(input.schedule?.startAt, 'start');
  const endMs = parseOfferBoundaryMs(input.schedule?.endAt, 'end');

  if (input.status !== 'live' || input.isActive === false) {
    return { state: 'inactive', active: false, startMs, endMs };
  }
  if (endMs !== null && nowMs > endMs) {
    return { state: 'expired', active: false, startMs, endMs };
  }
  if (startMs !== null && nowMs < startMs) {
    return { state: 'upcoming', active: false, startMs, endMs };
  }
  return { state: 'active', active: true, startMs, endMs };
}
