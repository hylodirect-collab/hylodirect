import type { FulfillmentMode } from '@/types/order';

export const DEFAULT_ROAD_FACTOR = 1.35;
export const DEFAULT_TOWN_SPEED_KMH = 18;
export const DEFAULT_PREP_MINUTES = 15;
export const DEFAULT_PICKUP_MINUTES = 15;
export const DEFAULT_DELIVERY_MINUTES = 30;
export const MIN_TRAVEL_MINUTES = 5;
export const MAX_ITEM_BUFFER_MINUTES = 10;
export const ETA_RANGE_HALF_WIDTH_MINUTES = 5;
export const DEFAULT_CITY_TIMEZONE = 'Asia/Kolkata';

export interface EtaCoordinates {
  lat: number;
  lng: number;
}

export type EtaSource = 'COORDS' | 'DEFAULT';

export interface EstimateOrderEtaInput {
  fulfillmentType: FulfillmentMode | 'DELIVERY' | 'PICKUP' | string;
  storeCoords?: EtaCoordinates | null;
  addressCoords?: EtaCoordinates | null;
  prepMinutes?: number | null;
  itemCount?: number | null;
  acceptedAt?: string | Date | null;
  defaultDeliveryMins?: number | null;
  defaultPickupMins?: number | null;
  roadFactor?: number;
  townSpeedKmh?: number;
}

export interface OrderEtaEstimate {
  etaMinMinutes: number;
  etaMaxMinutes: number;
  estimatedReadyAtIso?: string;
  estimatedDeliveryAtIso?: string;
  distanceKm?: number;
  etaSource: EtaSource;
}

export function isValidEtaCoords(coords: unknown): coords is EtaCoordinates {
  if (!coords || typeof coords !== 'object' || Array.isArray(coords)) {
    return false;
  }
  const { lat, lng } = coords as { lat?: unknown; lng?: unknown };
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return false;
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return false;
  }
  // Reject (0, 0) sentinel / unset coordinates
  if (lat === 0 && lng === 0) {
    return false;
  }
  return true;
}

export function extractValidCoords(raw: unknown): EtaCoordinates | null {
  if (isValidEtaCoords(raw)) {
    return { lat: raw.lat, lng: raw.lng };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as {
    location?: unknown;
    deliveryLocation?: unknown;
    place?: { location?: unknown } | null;
  };
  if (isValidEtaCoords(obj.location)) {
    return { lat: obj.location.lat, lng: obj.location.lng };
  }
  if (isValidEtaCoords(obj.place?.location)) {
    return { lat: obj.place.location.lat, lng: obj.place.location.lng };
  }
  if (isValidEtaCoords(obj.deliveryLocation)) {
    return { lat: obj.deliveryLocation.lat, lng: obj.deliveryLocation.lng };
  }
  return null;
}

export function calculateHaversineKm(a: EtaCoordinates, b: EtaCoordinates): number {
  if (!isValidEtaCoords(a) || !isValidEtaCoords(b)) {
    return 0;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function toPositiveFinite(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function roundToNearest5(minutes: number): number {
  return Math.round(minutes / 5) * 5;
}

function parseTimestampMs(input: string | Date | null | undefined): number | null {
  if (!input) return null;
  if (input instanceof Date) {
    const ms = input.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof input === 'string' && input.trim()) {
    const ms = Date.parse(input);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export function estimateOrderEta(input: EstimateOrderEtaInput): OrderEtaEstimate {
  const normalizedMode = String(input.fulfillmentType || '').toUpperCase();
  const isPickup = normalizedMode === 'SELF_PICKUP' || normalizedMode === 'PICKUP';

  const fallbackPickup = Math.min(
    120,
    Math.max(5, Math.round(toPositiveFinite(input.defaultPickupMins) ?? DEFAULT_PICKUP_MINUTES))
  );
  const basePrepMins = Math.min(
    120,
    Math.max(5, Math.round(toPositiveFinite(input.prepMinutes) ?? fallbackPickup))
  );

  const safeItems =
    typeof input.itemCount === 'number' && Number.isFinite(input.itemCount)
      ? Math.max(0, Math.floor(input.itemCount))
      : 0;
  const itemBufferMins = Math.min(MAX_ITEM_BUFFER_MINUTES, Math.max(0, safeItems - 5));
  const prepTotalMins = basePrepMins + itemBufferMins;

  const roadFactor = toPositiveFinite(input.roadFactor) ?? DEFAULT_ROAD_FACTOR;
  const speedKmh = toPositiveFinite(input.townSpeedKmh) ?? DEFAULT_TOWN_SPEED_KMH;

  const hasValidStore = isValidEtaCoords(input.storeCoords);
  const hasValidAddress = isValidEtaCoords(input.addressCoords);
  const hasBothCoords = hasValidStore && hasValidAddress;

  let distanceKm: number | undefined;
  let roadKm = 0;
  if (hasBothCoords) {
    const straightKm = calculateHaversineKm(input.storeCoords!, input.addressCoords!);
    roadKm = straightKm * roadFactor;
    distanceKm = Math.round(roadKm * 10) / 10;
  }

  const etaSource: EtaSource = hasBothCoords ? 'COORDS' : 'DEFAULT';

  let etaMinMinutes: number;
  let etaMaxMinutes: number;

  if (isPickup) {
    const pickupCenter = Math.max(5, roundToNearest5(prepTotalMins));
    etaMinMinutes = pickupCenter;
    etaMaxMinutes = pickupCenter + ETA_RANGE_HALF_WIDTH_MINUTES;
  } else if (hasBothCoords) {
    const travelMins = Math.max(MIN_TRAVEL_MINUTES, Math.round((roadKm / speedKmh) * 60));
    const center = Math.max(15, roundToNearest5(prepTotalMins + travelMins));
    etaMinMinutes = Math.max(10, center - ETA_RANGE_HALF_WIDTH_MINUTES);
    etaMaxMinutes = etaMinMinutes + ETA_RANGE_HALF_WIDTH_MINUTES * 2;
  } else {
    const fallbackDeliveryBase =
      toPositiveFinite(input.defaultDeliveryMins) ?? DEFAULT_DELIVERY_MINUTES;
    const center = Math.max(15, roundToNearest5(fallbackDeliveryBase + itemBufferMins));
    etaMinMinutes = Math.max(10, center - ETA_RANGE_HALF_WIDTH_MINUTES);
    etaMaxMinutes = etaMinMinutes + ETA_RANGE_HALF_WIDTH_MINUTES * 2;
  }

  const acceptedMs = parseTimestampMs(input.acceptedAt);
  let estimatedReadyAtIso: string | undefined;
  let estimatedDeliveryAtIso: string | undefined;

  if (acceptedMs !== null) {
    const readyMinutes = isPickup ? etaMinMinutes : prepTotalMins;
    estimatedReadyAtIso = new Date(acceptedMs + readyMinutes * 60_000).toISOString();
    if (!isPickup) {
      estimatedDeliveryAtIso = new Date(acceptedMs + etaMaxMinutes * 60_000).toISOString();
    }
  }

  return {
    etaMinMinutes,
    etaMaxMinutes,
    ...(estimatedReadyAtIso ? { estimatedReadyAtIso } : {}),
    ...(estimatedDeliveryAtIso ? { estimatedDeliveryAtIso } : {}),
    ...(distanceKm !== undefined ? { distanceKm } : {}),
    etaSource,
  };
}

export function formatEtaClock(
  isoOrMs: string | number | Date,
  timezone = DEFAULT_CITY_TIMEZONE,
  locale: 'en' | 'kn' = 'en'
): string {
  const ms =
    typeof isoOrMs === 'number'
      ? isoOrMs
      : isoOrMs instanceof Date
        ? isoOrMs.getTime()
        : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return '';
  const date = new Date(ms);
  const cleanTz = typeof timezone === 'string' && timezone.trim() ? timezone.trim() : DEFAULT_CITY_TIMEZONE;
  const intlLocale = locale === 'kn' ? 'kn-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: cleanTz,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: DEFAULT_CITY_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  }
}

export function countOrderItems(
  items: Array<{ qty?: number }> | undefined | null
): number {
  if (!Array.isArray(items)) return 0;
  let total = 0;
  for (const item of items) {
    const qty = Number(item?.qty ?? 1);
    total += Number.isFinite(qty) && qty > 0 ? Math.floor(qty) : 1;
  }
  return total;
}
