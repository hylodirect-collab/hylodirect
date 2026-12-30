export interface GoogleMapsCoordinates {
  lat: number;
  lng: number;
}

export interface BuildGoogleMapsUrlInput {
  googleMapsUrl?: string | null;
  location?: GoogleMapsCoordinates | null;
  name: string;
  address?: string | null;
  townName?: string | null;
}

/**
 * Strictly validates that a user-supplied URL is an https:// Google Maps link
 * hosted on `maps.app.goo.gl`, `google.com/maps`, `www.google.com/maps`, or `maps.google.com`.
 */
export function isValidGoogleMapsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'maps.app.goo.gl' || host === 'maps.google.com') return true;
    if (
      (host === 'google.com' || host === 'www.google.com') &&
      (parsed.pathname === '/maps' || parsed.pathname.startsWith('/maps/'))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isValidCoordinates(
  loc: unknown
): loc is GoogleMapsCoordinates {
  if (!loc || typeof loc !== 'object') return false;
  const candidate = loc as { lat?: unknown; lng?: unknown };
  const lat = Number(candidate.lat);
  const lng = Number(candidate.lng);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Single shared Google Maps URL builder for Stores (CR-57) and Gyms/Fitness (US-44).
 *
 * Fallback order:
 * 1. Validated `googleMapsUrl` (`https://` on `maps.app.goo.gl`, `google.com/maps`, `maps.google.com`)
 * 2. Coordinates `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
 * 3. URL-encoded `${name}, ${address}, ${townName}` (zero hardcoded town names or PIN codes)
 */
export function buildGoogleMapsUrl(input: BuildGoogleMapsUrlInput): string {
  if (isValidGoogleMapsUrl(input.googleMapsUrl)) {
    return input.googleMapsUrl.trim();
  }

  if (isValidCoordinates(input.location)) {
    const lat = Number(input.location.lat).toFixed(6);
    const lng = Number(input.location.lng).toFixed(6);
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }

  const parts = [input.name, input.address, input.townName]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean);
  const query = parts.join(', ');
  if (!query) return 'https://www.google.com/maps';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
