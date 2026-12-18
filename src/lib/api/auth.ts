import type { DecodedIdToken } from 'firebase-admin/auth';
import type { NextRequest } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  normalizeUserRoles,
  resolveExperienceAccess,
} from '@/lib/auth/rbac';
import type { ExperienceAccess, UserRole } from '@/types/domain';

export const SESSION_COOKIE_NAME = 'hylo_session';
export const CSRF_COOKIE_NAME = 'hylo_csrf';
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const SESSION_ABSOLUTE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;
const SESSION_CACHE_TTL_MS = 30 * 1000;
const SESSION_CACHE_MAX_ENTRIES = 500;
const SESSION_COLLECTION = 'auth_sessions';

interface CachedSessionEntry {
  uid: string;
  createdAt: number;
  lastActivityAt: number;
  absoluteExpiresAt: number;
  csrfHash: string;
  cachedAt: number;
}

const g = globalThis as { __hyloSessionCache?: Map<string, CachedSessionEntry> };
function getSessionCache(): Map<string, CachedSessionEntry> {
  if (!g.__hyloSessionCache) {
    g.__hyloSessionCache = new Map();
  }
  return g.__hyloSessionCache;
}

function setSessionCache(sessionHash: string, entry: CachedSessionEntry): void {
  const cache = getSessionCache();
  if (cache.size >= SESSION_CACHE_MAX_ENTRIES && !cache.has(sessionHash)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(sessionHash, entry);
}

export function evictUserSessionsFromCache(uid: string): void {
  const cache = getSessionCache();
  for (const [key, entry] of cache.entries()) {
    if (entry.uid === uid) {
      cache.delete(key);
    }
  }
}

export class ApiAuthenticationError extends Error {
  constructor(
    message: string,
    public readonly status = 401,
    public readonly code = 'UNAUTHORIZED'
  ) {
    super(message);
    this.name = 'ApiAuthenticationError';
  }
}

export function hashSessionValue(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: Math.floor(SESSION_ABSOLUTE_TIMEOUT_MS / 1000),
  };
}

export function getCsrfCookieOptions() {
  return {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: Math.floor(SESSION_ABSOLUTE_TIMEOUT_MS / 1000),
  };
}

export function requireSameOrigin(req: NextRequest): void {
  const origin = req.headers.get('origin');
  if (!origin) {
    throw new ApiAuthenticationError('Cross-origin request rejected.', 403, 'CSRF_REJECTED');
  }
  const allowedOrigins = new Set<string>([req.nextUrl.origin]);
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (forwardedHost && /^[a-z0-9.-]+(:\d+)?$/i.test(forwardedHost)) {
    allowedOrigins.add(`${forwardedProto}://${forwardedHost}`);
  }
  if (!allowedOrigins.has(origin)) {
    throw new ApiAuthenticationError('Cross-origin request rejected.', 403, 'CSRF_REJECTED');
  }
}

export function requireDoubleSubmitCsrf(req: NextRequest): void {
  requireSameOrigin(req);
  const cookieToken = req.cookies.get(CSRF_COOKIE_NAME)?.value || '';
  const headerToken = req.headers.get('x-csrf-token') || '';
  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);
  if (
    !cookieToken ||
    cookieBuffer.length !== headerBuffer.length ||
    !timingSafeEqual(cookieBuffer, headerBuffer)
  ) {
    throw new ApiAuthenticationError('Invalid CSRF token.', 403, 'CSRF_REJECTED');
  }
}

export async function issueApiSession(
  idToken: string,
  identity: DecodedIdToken
): Promise<{ sessionCookie: string; csrfToken: string }> {
  const sessionCookie = await adminAuth.createSessionCookie(idToken, {
    expiresIn: SESSION_ABSOLUTE_TIMEOUT_MS,
  });
  const csrfToken = hashSessionValue(`${sessionCookie}:csrf`);
  const sessionHash = hashSessionValue(sessionCookie);
  const csrfHash = hashSessionValue(csrfToken);
  const now = Date.now();
  const sessionRef = adminDb.collection(SESSION_COLLECTION).doc(sessionHash);

  const existing = await sessionRef.get();
  if (existing.exists) {
    if (existing.data()?.uid !== identity.uid) {
      throw new ApiAuthenticationError('Session identity mismatch.', 401, 'SESSION_INVALID');
    }
  } else {
    await sessionRef.set({
      uid: identity.uid,
      createdAt: now,
      lastActivityAt: now,
      absoluteExpiresAt: now + SESSION_ABSOLUTE_TIMEOUT_MS,
      csrfHash,
    });
  }

  setSessionCache(sessionHash, {
    uid: identity.uid,
    createdAt: Number(existing.data()?.createdAt || now),
    lastActivityAt: Number(existing.data()?.lastActivityAt || now),
    absoluteExpiresAt: Number(existing.data()?.absoluteExpiresAt || now + SESSION_ABSOLUTE_TIMEOUT_MS),
    csrfHash,
    cachedAt: now,
  });

  return { sessionCookie, csrfToken };
}

export async function revokeApiSession(sessionCookie?: string): Promise<void> {
  if (!sessionCookie) return;
  const sessionHash = hashSessionValue(sessionCookie);
  getSessionCache().delete(sessionHash);
  await adminDb
    .collection(SESSION_COLLECTION)
    .doc(sessionHash)
    .delete()
    .catch(() => undefined);
}

async function resolveVerifiedSession(
  sessionCookie: string,
  uid: string,
  csrfHashRequired?: string
): Promise<boolean> {
  const sessionHash = hashSessionValue(sessionCookie);
  const now = Date.now();
  const cache = getSessionCache();
  let session = cache.get(sessionHash);

  if (!session || now - session.cachedAt > SESSION_CACHE_TTL_MS) {
    const sessionRef = adminDb.collection(SESSION_COLLECTION).doc(sessionHash);
    const snapshot = await sessionRef.get();
    if (!snapshot.exists) {
      cache.delete(sessionHash);
      return false;
    }
    const raw = snapshot.data()!;
    session = {
      uid: String(raw.uid || ''),
      createdAt: Number(raw.createdAt || 0),
      lastActivityAt: Number(raw.lastActivityAt || 0),
      absoluteExpiresAt: Number(raw.absoluteExpiresAt || 0),
      csrfHash: String(raw.csrfHash || ''),
      cachedAt: now,
    };
    setSessionCache(sessionHash, session);
  }

  if (
    session.uid !== uid ||
    session.absoluteExpiresAt <= now ||
    now - session.lastActivityAt > SESSION_IDLE_TIMEOUT_MS
  ) {
    cache.delete(sessionHash);
    return false;
  }

  if (csrfHashRequired && session.csrfHash !== csrfHashRequired) {
    return false;
  }

  // Throttle activity timestamp writes to at most once every 5 minutes instead of every request
  if (now - session.lastActivityAt >= SESSION_TOUCH_INTERVAL_MS) {
    session.lastActivityAt = now;
    session.cachedAt = now;
    setSessionCache(sessionHash, session);
    void adminDb
      .collection(SESSION_COLLECTION)
      .doc(sessionHash)
      .update({ lastActivityAt: now })
      .catch(() => undefined);
  }

  return true;
}

export async function requireApiIdentity(req: NextRequest): Promise<DecodedIdToken> {
  const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) {
    throw new ApiAuthenticationError('Unauthorized.', 401, 'SESSION_REQUIRED');
  }

  const unsafeMethod = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
  if (unsafeMethod) requireDoubleSubmitCsrf(req);

  let identity: DecodedIdToken;
  try {
    identity = await adminAuth.verifySessionCookie(sessionCookie, true);
  } catch {
    throw new ApiAuthenticationError('Your session has expired. Please sign in again.', 401, 'SESSION_INVALID');
  }

  const csrfCookie = req.cookies.get(CSRF_COOKIE_NAME)?.value || '';
  const sessionIsValid = await resolveVerifiedSession(
    sessionCookie,
    identity.uid,
    hashSessionValue(csrfCookie)
  );

  if (!sessionIsValid) {
    throw new ApiAuthenticationError('Your session has expired. Please sign in again.', 401, 'SESSION_EXPIRED');
  }

  return identity;
}

export async function getOptionalApiIdentity(req: NextRequest): Promise<DecodedIdToken | null> {
  const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) return null;
  try {
    const identity = await adminAuth.verifySessionCookie(sessionCookie, false);
    const valid = await resolveVerifiedSession(sessionCookie, identity.uid);
    return valid ? identity : null;
  } catch {
    return null;
  }
}

export function getIdentityRoles(identity: DecodedIdToken): UserRole[] {
  return normalizeUserRoles({
    claimRole: identity.role,
    claimRoles: identity.roles,
  });
}

export function getIdentityExperiences(identity: DecodedIdToken): ExperienceAccess {
  return resolveExperienceAccess(getIdentityRoles(identity));
}

export function requireAnyRole(identity: DecodedIdToken, allowedRoles: readonly UserRole[]): void {
  const roles = getIdentityRoles(identity);
  if (!allowedRoles.some((role) => roles.includes(role))) {
    throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
  }
}

export function requireCustomerRole(identity: DecodedIdToken): void {
  if (!getIdentityRoles(identity).includes('customer')) {
    throw new ApiAuthenticationError('Customer access is required for this action.', 403, 'FORBIDDEN');
  }
}

export function requireStoreOwnerRole(identity: DecodedIdToken): void {
  if (!getIdentityRoles(identity).includes('vendor')) {
    throw new ApiAuthenticationError('Store Owner permission is required for this action.', 403, 'FORBIDDEN');
  }
}

export function requireAdminRole(identity: DecodedIdToken): void {
  if (!getIdentityRoles(identity).includes('admin')) {
    throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
  }
}
