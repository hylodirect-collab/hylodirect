import type { DeliveryLocation } from '@/types/order';

export const SHIGGAON_CENTER: Readonly<{ lat: number; lng: number }> = {
  lat: 14.9916,
  lng: 75.2912,
};

export interface StructuredPinAddress {
  houseOrShopNo: string;
  streetArea: string;
  landmark: string;
  pincode: string;
  labelChip: 'Home' | 'Work' | 'Shop';
  combinedAddressLine: string;
}

export function sanitizeDeliveryLocation(raw: unknown): DeliveryLocation | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const candidate = raw as { lat?: unknown; lng?: unknown; label?: unknown };
  const lat = Number(candidate.lat);
  const lng = Number(candidate.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return undefined;
  }
  const label =
    typeof candidate.label === 'string'
      ? candidate.label.trim().slice(0, 160)
      : '';
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    ...(label ? { label } : {}),
  };
}

export function buildGoogleMapsPinUrl(location: Pick<DeliveryLocation, 'lat' | 'lng'>): string {
  const lat = Number(location.lat).toFixed(6);
  const lng = Number(location.lng).toFixed(6);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function formatCoordinates(location: Pick<DeliveryLocation, 'lat' | 'lng'>): string {
  return `${Number(location.lat).toFixed(5)}, ${Number(location.lng).toFixed(5)}`;
}

export function haversineDistanceKm(
  a: Pick<DeliveryLocation, 'lat' | 'lng'>,
  b: Pick<DeliveryLocation, 'lat' | 'lng'>
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
