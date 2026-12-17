import { NextRequest, NextResponse } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { ApiAuthenticationError, CSRF_COOKIE_NAME, getCsrfCookieOptions, getSessionCookieOptions, issueApiSession, requireApiIdentity, requireDoubleSubmitCsrf, requireSameOrigin, revokeApiSession, SESSION_COOKIE_NAME } from '@/lib/api/auth';
import { adminAuth, adminDb } from '@/lib/firebase/admin';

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
    const profileSnapshot = await adminDb.collection('users').doc(identity.uid).get();
    const profile = profileSnapshot.data() || {};

    if (profile.role === 'admin' && identity.role !== 'admin') {
      const fbUser = await adminAuth.getUser(identity.uid);
      await adminAuth.setCustomUserClaims(identity.uid, {
        ...fbUser.customClaims,
        role: 'admin',
        approvalStatus: 'APPROVED',
      });
      throw new ApiAuthenticationError(
        'Your admin permissions were updated. Please sign in again to refresh your session.',
        401,
        'SESSION_CLAIMS_OUTDATED'
      );
    }

    return NextResponse.json(
      {
        user: {
          uid: identity.uid,
          email: identity.email || profile.email || null,
          emailVerified: Boolean(identity.email_verified || profile.emailVerified),
          displayName: identity.name || profile.displayName || profile.fullName || null,
          phone: typeof profile.phone === 'string' ? profile.phone : null,
          phoneVerified: Boolean(profile.phoneVerified),
          photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : identity.picture || null,
          role: typeof identity.role === 'string' ? identity.role : 'customer',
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

    const { sessionCookie, csrfToken } = await issueApiSession(idToken, identity);
    const profileSnapshot = await adminDb.collection('users').doc(identity.uid).get();
    const profile = profileSnapshot.data() || {};
    const response = NextResponse.json(
      {
        csrfToken,
        user: {
          uid: identity.uid,
          email: identity.email || profile.email || null,
          emailVerified: Boolean(identity.email_verified || profile.emailVerified),
          displayName: identity.name || (typeof profile.displayName === 'string' ? profile.displayName : profile.fullName) || null,
          phone: typeof profile.phone === 'string' ? profile.phone : null,
          phoneVerified: Boolean(profile.phoneVerified),
          photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : identity.picture || null,
          role: typeof identity.role === 'string' ? identity.role : 'customer',
          adminRole: typeof profile.adminRole === 'string' ? profile.adminRole : null,
          approvalStatus: typeof profile.approvalStatus === 'string' ? profile.approvalStatus : null,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, getSessionCookieOptions());
    response.cookies.set(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());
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
