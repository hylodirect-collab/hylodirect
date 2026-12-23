import { NextRequest, NextResponse } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  ApiAuthenticationError,
  clampSessionDurationDays,
  CSRF_COOKIE_NAME,
  getCsrfCookieOptions,
  getIdentityExperiences,
  getIdentityRoles,
  getSessionCookieOptions,
  issueApiSession,
  requireApiIdentity,
  requireDoubleSubmitCsrf,
  requireSameOrigin,
  revokeApiSession,
  revokeUserSessions,
  SESSION_COOKIE_NAME,
} from '@/lib/api/auth';
import { normalizeUserRoles, pickPrimaryRole, rolesEqual } from '@/lib/auth/rbac';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { getPlatformSettings } from '@/lib/platform/settings.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authErrorResponse(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  console.error('[auth/session] Session operation failed:', error);
  return NextResponse.json(
    { error: 'Unable to verify your session.', code: 'SESSION_ERROR' },
    { status: 500, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const [profileSnapshot, storeSnapshot] = await Promise.all([
      adminDb.collection('users').doc(identity.uid).get(),
      adminDb.collection('stores').doc(identity.uid).get(),
    ]);
    const profile = profileSnapshot.data() || {};
    const tokenRoles = getIdentityRoles(identity);
    const dbRoles = normalizeUserRoles({
      role: profile.role,
      roles: profile.roles,
      adminRole: profile.adminRole,
      hasStore: storeSnapshot.exists,
    });

    const tokenAdminRole =
      typeof identity.adminRole === 'string' && identity.adminRole.trim()
        ? identity.adminRole.trim()
        : null;
    const dbAdminRole =
      dbRoles.includes('admin') &&
      typeof profile.adminRole === 'string' &&
      profile.adminRole.trim()
        ? profile.adminRole.trim()
        : null;
    const adminRoleDrifted = dbRoles.includes('admin')
      ? tokenAdminRole !== dbAdminRole
      : tokenAdminRole !== null;

    if (profileSnapshot.exists && (!rolesEqual(tokenRoles, dbRoles) || adminRoleDrifted)) {
      const fbUser = await adminAuth.getUser(identity.uid);
      const primaryRole = pickPrimaryRole(dbRoles);
      const nextApprovalStatus = dbRoles.includes('admin')
        ? 'APPROVED'
        : typeof profile.approvalStatus === 'string'
          ? profile.approvalStatus
          : 'APPROVED';
      await adminAuth.setCustomUserClaims(identity.uid, {
        ...fbUser.customClaims,
        role: primaryRole,
        roles: dbRoles,
        adminRole: dbAdminRole,
        approvalStatus: nextApprovalStatus,
      });
      await revokeUserSessions(identity.uid);
      const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
      if (sessionCookie) {
        await revokeApiSession(sessionCookie);
      }
      throw new ApiAuthenticationError(
        'Your permissions were updated. Please sign in again to continue.',
        401,
        'SESSION_CLAIMS_OUTDATED'
      );
    }

    const roles = tokenRoles;
    const experiences = getIdentityExperiences(identity);
    const settings = await getPlatformSettings().catch(() => null);
    const sessionDurationDays = clampSessionDurationDays(settings?.sessionDurationDays);

    return NextResponse.json(
      {
        sessionDurationDays,
        user: {
          uid: identity.uid,
          email: identity.email || profile.email || null,
          emailVerified: Boolean(identity.email_verified || profile.emailVerified),
          displayName: identity.name || profile.displayName || profile.fullName || null,
          phone: typeof profile.phone === 'string' ? profile.phone : null,
          phoneVerified: Boolean(profile.phoneVerified),
          photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : identity.picture || null,
          role: pickPrimaryRole(roles),
          roles,
          experiences,
          hasStore: storeSnapshot.exists,
          adminRole: typeof profile.adminRole === 'string' ? profile.adminRole : null,
          approvalStatus: typeof profile.approvalStatus === 'string' ? profile.approvalStatus : null,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const authorization = req.headers.get('authorization') || '';
    if (!authorization.startsWith('Bearer ')) {
      throw new ApiAuthenticationError('Missing sign-in token.', 401, 'TOKEN_REQUIRED');
    }

    const idToken = authorization.slice('Bearer '.length);
    let identity: DecodedIdToken;
    try {
      identity = await adminAuth.verifyIdToken(idToken, true);
    } catch {
      throw new ApiAuthenticationError('Invalid or expired sign-in token.', 401, 'TOKEN_INVALID');
    }

    const { sessionCookie, csrfToken, sessionExpiresAt, sessionDurationDays } = await issueApiSession(
      idToken,
      identity
    );
    const [profileSnapshot, storeSnapshot] = await Promise.all([
      adminDb.collection('users').doc(identity.uid).get(),
      adminDb.collection('stores').doc(identity.uid).get(),
    ]);
    const profile = profileSnapshot.data() || {};
    const roles = getIdentityRoles(identity);
    const experiences = getIdentityExperiences(identity);
    const response = NextResponse.json(
      {
        csrfToken,
        sessionExpiresAt,
        sessionDurationDays,
        user: {
          uid: identity.uid,
          email: identity.email || profile.email || null,
          emailVerified: Boolean(identity.email_verified || profile.emailVerified),
          displayName: identity.name || (typeof profile.displayName === 'string' ? profile.displayName : profile.fullName) || null,
          phone: typeof profile.phone === 'string' ? profile.phone : null,
          phoneVerified: Boolean(profile.phoneVerified),
          photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : identity.picture || null,
          role: pickPrimaryRole(roles),
          roles,
          experiences,
          hasStore: storeSnapshot.exists,
          adminRole: typeof profile.adminRole === 'string' ? profile.adminRole : null,
          approvalStatus: typeof profile.approvalStatus === 'string' ? profile.approvalStatus : null,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, getSessionCookieOptions(sessionDurationDays));
    response.cookies.set(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(sessionDurationDays));
    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    requireDoubleSubmitCsrf(req);
    const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (sessionCookie) {
      await revokeApiSession(sessionCookie);
    }

    const response = new NextResponse(null, { status: 204 });
    response.cookies.set(SESSION_COOKIE_NAME, '', { ...getSessionCookieOptions(), maxAge: 0 });
    response.cookies.set(CSRF_COOKIE_NAME, '', { ...getCsrfCookieOptions(), maxAge: 0 });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}
