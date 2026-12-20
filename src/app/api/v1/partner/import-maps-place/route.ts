import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import type { QuerySnapshot } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';

export const runtime = 'nodejs';

const PLACE_SEARCH_FIELD_MASK =
  'places.id,places.displayName,places.formattedAddress,places.addressComponents,places.location,places.googleMapsUri,places.businessStatus';
const PLACE_DETAILS_FIELD_MASK =
  'id,displayName,formattedAddress,addressComponents,location,googleMapsUri,businessStatus,nationalPhoneNumber,regularOpeningHours.weekdayDescriptions';
const ALLOWED_MAPS_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'google.com',
  'www.google.com',
  'maps.google.com',
  'google.co.in',
  'www.google.co.in',
  'maps.google.co.in',
]);
const SHIGGAON = { latitude: 14.9916, longitude: 75.2912 };
const MAX_DAILY_IMPORTS = 10;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

class ImportError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string
  ) {
    super(message);
    this.name = 'ImportError';
  }
}

interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
  location?: { latitude?: number; longitude?: number };
  googleMapsUri?: string;
  businessStatus?: string;
  nationalPhoneNumber?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
}

function isPrivateIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const octets = ip.split('.').map(Number);
    const a = Number(octets[0]);
    const b = Number(octets[1]);
    const c = Number(octets[2]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized.startsWith('::ffff:')) {
      const mappedIpv4 = normalized.slice(7);
      return isIP(mappedIpv4) === 4 ? isPrivateIp(mappedIpv4) : true;
    }
    return (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      /^fe[89ab]/.test(normalized) ||
      normalized.startsWith('ff')
    );
  }
  return true;
}

function isAllowedMapsUrl(url: URL): boolean {
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    (url.port && url.port !== '443') ||
    !ALLOWED_MAPS_HOSTS.has(url.hostname.toLowerCase())
  ) {
    return false;
  }

  const host = url.hostname.toLowerCase();
  if (host === 'maps.app.goo.gl') return true;
  if (host === 'goo.gl') return /^\/maps(?:\/|$)/i.test(url.pathname);
  if (host.startsWith('maps.google.')) return url.pathname === '/' || /^\/maps(?:\/|$)/i.test(url.pathname);
  return /^\/maps(?:\/|$)/i.test(url.pathname);
}

async function validateMapsUrl(url: URL): Promise<void> {
  if (!isAllowedMapsUrl(url)) {
    throw new ImportError('Enter a valid Google Maps link.', 400, 'INVALID_MAPS_URL');
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new ImportError('The Google Maps link could not be resolved safely.', 400, 'UNSAFE_MAPS_URL');
  }
  if (!addresses.length || addresses.some(({ address }) => isPrivateIp(address))) {
    throw new ImportError('The Google Maps link could not be resolved safely.', 400, 'UNSAFE_MAPS_URL');
  }
}

async function resolveMapsUrl(rawUrl: string): Promise<{ url: URL; placeId?: string }> {
  let current: URL;
  try {
    current = new URL(rawUrl);
  } catch {
    throw new ImportError('Enter a valid Google Maps link.', 400, 'INVALID_MAPS_URL');
  }

  for (let hop = 0; hop <= 5; hop += 1) {
    await validateMapsUrl(current);
    const placeId = extractPlaceId(current.href);
    if (placeId) return { url: current, placeId };
    if (hop === 5) break;

    let response: Response;
    try {
      response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(7000),
      });
    } catch {
      throw new ImportError('Could not resolve this Google Maps link. Try searching by shop name.', 400, 'MAPS_LINK_FAILED');
    }
    if (response.status < 300 || response.status >= 400) {
      await response.body?.cancel();
      return { url: current };
    }
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location) {
      throw new ImportError('This Google Maps link has no valid destination.', 400, 'MAPS_LINK_FAILED');
    }
    try {
      current = new URL(location, current);
    } catch {
      throw new ImportError('This Google Maps link has no valid destination.', 400, 'MAPS_LINK_FAILED');
    }
  }
  throw new ImportError('This Google Maps link redirects too many times.', 400, 'TOO_MANY_REDIRECTS');
}

function extractPlaceId(value: string): string | undefined {
  return value.match(/\b(ChIJ[A-Za-z0-9_-]{10,})\b/)?.[1];
}

function extractCoordinates(value: string): { latitude: number; longitude: number } | undefined {
  const match = value.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if (!match) return undefined;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return undefined;
  }
  return { latitude, longitude };
}

function extractQuery(url: URL): string {
  const query = url.searchParams.get('query') || url.searchParams.get('q');
  if (query?.trim()) return query.trim().slice(0, 200);
  const placePath = url.pathname.match(/\/maps\/place\/([^/]+)/i)?.[1];
  if (!placePath) return '';
  try {
    return decodeURIComponent(placePath.replace(/\+/g, ' ')).slice(0, 200);
  } catch {
    return '';
  }
}

function getIndiaDayKey(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function enforceDailyLimit(uid: string): Promise<void> {
  const dayKey = getIndiaDayKey();
  const limitRef = adminDb.collection('rate_limits').doc(`${uid}_place_import_${dayKey}`);
  const allowed = await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(limitRef);
    const count = Number(snapshot.get('count') || 0);
    if (count >= MAX_DAILY_IMPORTS) return false;
    transaction.set(limitRef, {
      uid,
      action: 'place_import',
      dayKey,
      count: count + 1,
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 40 * 24 * 60 * 60 * 1000),
    });
    return true;
  });
  if (!allowed) {
    throw new ImportError(
      'Daily place lookup limit reached. Continue with manual registration or try again tomorrow.',
      429,
      'DAILY_LIMIT_REACHED'
    );
  }
}

function normalizeAddress(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}

function normalizePhone(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('0091')) digits = digits.slice(2);
  if (digits.startsWith('91') && digits.length > 10) return digits;
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.length === 10 ? `91${digits}` : digits.slice(0, 15);
}

function safeMapsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return isAllowedMapsUrl(url) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function getPincode(place: GooglePlace): string {
  const component = place.addressComponents?.find((item) => item.types?.includes('postal_code'));
  const fromComponent = component?.longText?.match(/\b\d{6}\b/)?.[0];
  const fromAddress = place.formattedAddress?.match(/\b\d{6}\b/)?.[0];
  return fromComponent || fromAddress || '';
}

async function findDuplicate(place: GooglePlace, uid: string): Promise<{
  storeId: string;
  status: string;
  mapsUrl?: string;
} | null> {
  const checks: Array<Promise<QuerySnapshot>> = [];
  if (place.id) {
    checks.push(
      adminDb.collection('store_dedup_registry').where('placeId', '==', place.id).limit(1).get(),
      adminDb.collection('stores').where('place.googlePlaceId', '==', place.id).limit(1).get()
    );
  }
  const normalizedPhone = normalizePhone(place.nationalPhoneNumber || '');
  if (normalizedPhone) {
    checks.push(
      adminDb.collection('store_dedup_registry').where('normalizedPhone', '==', normalizedPhone).limit(1).get(),
      adminDb.collection('stores').where('place.normalizedPhone', '==', normalizedPhone).limit(1).get(),
      adminDb.collection('stores').where('place.phone', '==', place.nationalPhoneNumber || '').limit(1).get()
    );
    if (normalizedPhone.startsWith('91') && normalizedPhone.length === 12) {
      checks.push(
        adminDb.collection('stores').where('phone', '==', normalizedPhone.slice(2)).limit(1).get()
      );
    }
  }
  const normalizedAddress = normalizeAddress(place.formattedAddress || '');
  if (normalizedAddress) {
    checks.push(
      adminDb.collection('store_dedup_registry')
        .where('normalizedAddress', '==', normalizedAddress)
        .limit(1)
        .get(),
      adminDb.collection('stores').where('place.normalizedAddress', '==', normalizedAddress).limit(1).get(),
      adminDb.collection('stores').where('place.addressLine', '==', place.formattedAddress || '').limit(1).get()
    );
  }
  const snapshots = await Promise.all(checks);
  for (const snapshot of snapshots) {
    const duplicate = snapshot.docs[0];
    if (!duplicate) continue;
    const storeId =
      typeof duplicate.get('storeId') === 'string' ? String(duplicate.get('storeId')) : duplicate.id;
    if (storeId === uid) continue;
    const storeSnapshot = await adminDb.collection('stores').doc(storeId).get();
    if (!storeSnapshot.exists) continue;
    const data = storeSnapshot.data() || {};
    if (data.ownerUid === uid) continue;
    const mapsUrl = safeMapsUrl(data.place?.googleMapsUrl) || safeMapsUrl(place.googleMapsUri);
    return {
      storeId,
      status: String(data.approvalStatus || (data.isApproved ? 'APPROVED' : 'PENDING_REVIEW')),
      ...(mapsUrl ? { mapsUrl } : {}),
    };
  }
  return null;
}

async function getCachedLocation(placeId: string): Promise<{ latitude: number; longitude: number } | undefined> {
  const snapshot = await adminDb.collection('place_import_cache').doc(placeId).get();
  if (!snapshot.exists) return undefined;
  const expiresAt = snapshot.get('expiresAt');
  if (
    !expiresAt ||
    typeof expiresAt !== 'object' ||
    !('toMillis' in expiresAt) ||
    typeof expiresAt.toMillis !== 'function' ||
    expiresAt.toMillis() <= Date.now()
  ) {
    return undefined;
  }
  const latitude = Number(snapshot.get('latitude'));
  const longitude = Number(snapshot.get('longitude'));
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return undefined;
  }
  return { latitude, longitude };
}

async function fetchPlace(placeId: string, apiKey: string): Promise<GooglePlace> {
  const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': PLACE_DETAILS_FIELD_MASK,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error('Google Places details request failed', { status: response.status });
    throw new ImportError('Google Maps lookup is temporarily unavailable. You can register manually.', 502, 'PLACES_LOOKUP_FAILED');
  }
  return (await response.json()) as GooglePlace;
}

async function searchPlaces(query: string, coordinates: { latitude: number; longitude: number }, apiKey: string) {
  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': PLACE_SEARCH_FIELD_MASK,
    },
    body: JSON.stringify({
      textQuery: `${query}, Shiggaon, Karnataka 581205, India`,
      languageCode: 'en',
      regionCode: 'IN',
      maxResultCount: 5,
      locationBias: {
        circle: { center: coordinates, radius: 25000 },
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error('Google Places search request failed', { status: response.status });
    throw new ImportError('Google Maps lookup is temporarily unavailable. You can register manually.', 502, 'PLACES_LOOKUP_FAILED');
  }
  const data = (await response.json()) as { places?: GooglePlace[] };
  return (data.places || []).filter((place) => place.id);
}

function toMatch(place: GooglePlace) {
  return {
    placeId: place.id || '',
    nameEn: place.displayName?.text || '',
    formattedAddress: place.formattedAddress || '',
    pincode: getPincode(place),
    lat: place.location?.latitude ?? null,
    lng: place.location?.longitude ?? null,
    googleMapsUri: place.googleMapsUri || '',
    businessStatus: place.businessStatus || 'BUSINESS_STATUS_UNSPECIFIED',
  };
}

async function respondWithPlace(placeId: string, apiKey: string, uid: string) {
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) {
    throw new ImportError('The selected Google Place ID is invalid.', 400, 'INVALID_PLACE_ID');
  }
  const cachedLocation = await getCachedLocation(placeId);
  const place = await fetchPlace(placeId, apiKey);
  if (place.businessStatus === 'CLOSED_PERMANENTLY') {
    throw new ImportError('This business is permanently closed. Please choose another place or register manually.', 400, 'PLACE_CLOSED');
  }
  if (!place.id || !place.displayName?.text || !place.formattedAddress) {
    throw new ImportError('Google Maps did not return enough business details. Please register manually.', 502, 'INCOMPLETE_PLACE_DATA');
  }
  const latitude = place.location?.latitude ?? cachedLocation?.latitude;
  const longitude = place.location?.longitude ?? cachedLocation?.longitude;
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new ImportError('Google Maps did not return a valid location. Please register manually.', 502, 'INVALID_PLACE_LOCATION');
  }

  const now = new Date();
  // Places policy permits caching Place IDs and location for 30 days, not the remaining fields.
  await adminDb.collection('place_import_cache').doc(place.id).set({
    placeId: place.id,
    latitude,
    longitude,
    updatedAt: now,
    expiresAt: new Date(now.getTime() + CACHE_TTL_MS),
  });

  const duplicate = await findDuplicate(place, uid);
  return {
    place: {
      ...toMatch(place),
      lat: latitude,
      lng: longitude,
      phone: place.nationalPhoneNumber || '',
      openingHours: (place.regularOpeningHours?.weekdayDescriptions || []).join(' • ').slice(0, 1000),
      nameKn: '',
      needsReview: true,
      duplicate,
    },
  };
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const authorization = request.headers.get('authorization') || '';
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) throw new ApiAuthenticationError('Sign in to import a Google Maps place.', 401, 'UNAUTHORIZED');
    const identity = await adminAuth.verifyIdToken(token, true);

    let parsedBody: unknown;
    try {
      parsedBody = await request.json();
    } catch {
      throw new ImportError('Request body must be valid JSON.', 400, 'INVALID_REQUEST');
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      throw new ImportError('Request body must be a JSON object.', 400, 'INVALID_REQUEST');
    }
    const body = parsedBody as { mapsUrl?: unknown; query?: unknown; placeId?: unknown };
    const mapsUrl = typeof body.mapsUrl === 'string' ? body.mapsUrl.trim() : '';
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const placeId = typeof body.placeId === 'string' ? body.placeId.trim() : '';
    if (!mapsUrl && !query && !placeId) {
      throw new ImportError('Provide a Google Maps link, shop name, or Place ID.', 400, 'INPUT_REQUIRED');
    }
    if (mapsUrl.length > 2048 || query.length > 200 || placeId.length > 300) {
      throw new ImportError('The supplied place lookup input is too long.', 400, 'INPUT_TOO_LONG');
    }
    const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim();
    if (!apiKey) {
      throw new ImportError('Google Maps import is not configured. Continue with manual registration.', 503, 'MAPS_NOT_CONFIGURED');
    }

    try {
      await enforceDailyLimit(identity.uid);
    } catch (error) {
      if (error instanceof ImportError) throw error;
      console.error('Place import rate limit could not be checked');
      throw new ImportError('Place lookup is temporarily unavailable. Please try again later.', 503, 'RATE_LIMIT_UNAVAILABLE');
    }

    if (placeId) {
      return NextResponse.json(await respondWithPlace(placeId, apiKey, identity.uid), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    let searchQuery = query;
    let coordinates = SHIGGAON;
    if (mapsUrl) {
      const resolved = await resolveMapsUrl(mapsUrl);
      if (resolved.placeId) {
        return NextResponse.json(await respondWithPlace(resolved.placeId, apiKey, identity.uid), {
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      searchQuery = extractQuery(resolved.url);
      coordinates = extractCoordinates(resolved.url.href) || SHIGGAON;
    }
    if (!searchQuery) {
      throw new ImportError('No shop name was found in that Maps link. Search by shop name instead.', 400, 'PLACE_NAME_NOT_FOUND');
    }

    const matches = await searchPlaces(searchQuery, coordinates, apiKey);
    if (matches.length && matches.every((place) => place.businessStatus === 'CLOSED_PERMANENTLY')) {
      throw new ImportError('The matching Google Maps business is permanently closed. Choose another place or register manually.', 400, 'PLACE_CLOSED');
    }
    return NextResponse.json(
      { matches: matches.filter((place) => place.businessStatus !== 'CLOSED_PERMANENTLY').map(toMatch) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError || error instanceof ImportError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (error instanceof Error && error.name === 'FirebaseAuthError') {
      return NextResponse.json(
        { error: 'Your sign-in has expired. Sign in again to continue.', code: 'UNAUTHORIZED' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('Unexpected Google Maps place import failure', error);
    return NextResponse.json(
      { error: 'Place lookup failed unexpectedly. Please continue with manual registration.', code: 'INTERNAL_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
