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
const SESSION_COLLECTION = 'auth_sessions';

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
  const now = Date.now();
  const sessionRef = adminDb.collection(SESSION_COLLECTION).doc(hashSessionValue(sessionCookie));

  await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(sessionRef);
    if (snapshot.exists) {
      if (snapshot.data()?.uid !== identity.uid) {
        throw new ApiAuthenticationError('Session identity mismatch.', 401, 'SESSION_INVALID');
      }
      return;
    }

    transaction.create(sessionRef, {
      uid: identity.uid,
      createdAt: now,
      lastActivityAt: now,
      absoluteExpiresAt: now + SESSION_ABSOLUTE_TIMEOUT_MS,
      csrfHash: hashSessionValue(csrfToken),
    });
  });

  return { sessionCookie, csrfToken };
}

export async function revokeApiSession(sessionCookie?: string): Promise<void> {
  if (!sessionCookie) return;
  await adminDb
    .collection(SESSION_COLLECTION)
    .doc(hashSessionValue(sessionCookie))
    .delete();
}

export async function requireApiIdentity(req: NextRequest): Promise<DecodedIdToken> {
  const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) {
    throw new ApiAuthenticationError('Unauthorized.', 401, 'SESSION_REQUIRED');
  }

  let identity: DecodedIdToken;
  try {
    identity = await adminAuth.verifySessionCookie(sessionCookie, true);
  } catch {
    throw new ApiAuthenticationError('Your session has expired. Please sign in again.', 401, 'SESSION_INVALID');
  }

  const sessionRef = adminDb.collection(SESSION_COLLECTION).doc(hashSessionValue(sessionCookie));
  const now = Date.now();
  const csrfCookie = req.cookies.get(CSRF_COOKIE_NAME)?.value || '';
  const unsafeMethod = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
  if (unsafeMethod) requireDoubleSubmitCsrf(req);

  const sessionIsValid = await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(sessionRef);
    if (!snapshot.exists) return false;
    const session = snapshot.data()!;
    if (
      session.uid !== identity.uid ||
      session.absoluteExpiresAt <= now ||
      now - session.lastActivityAt > SESSION_IDLE_TIMEOUT_MS ||
      session.csrfHash !== hashSessionValue(csrfCookie)
    ) {
      return false;
    }

    transaction.update(sessionRef, { lastActivityAt: now });
    return true;
  });

  if (!sessionIsValid) {
    throw new ApiAuthenticationError('Your session has expired. Please sign in again.', 401, 'SESSION_EXPIRED');
  }

  return identity;
}

export async function getOptionalApiIdentity(req: NextRequest): Promise<DecodedIdToken | null> {
  const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) return null;
  try {
    const identity = await adminAuth.verifySessionCookie(sessionCookie, true);
    const sessionRef = adminDb.collection(SESSION_COLLECTION).doc(hashSessionValue(sessionCookie));
    const snapshot = await sessionRef.get();
    if (!snapshot.exists) return null;
    const session = snapshot.data()!;
    const now = Date.now();
    if (
      session.uid !== identity.uid ||
      session.absoluteExpiresAt <= now ||
      now - session.lastActivityAt > SESSION_IDLE_TIMEOUT_MS
    ) {
      return null;
    }
    return identity;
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
