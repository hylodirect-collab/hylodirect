import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import {
  ApiAuthenticationError,
  requireSameOrigin,
  revokeUserSessions,
} from '@/lib/api/auth';
import {
  ADMIN_RECOVERY_DOC_PATH,
  evaluateBreakGlassIdentity,
} from '@/lib/auth/admin-recovery.server';
import { normalizeUserRoles, pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import { adminAuth, adminDb } from '@/lib/firebase/admin';

const MAX_RECENT_AUTH_AGE_SEC = 15 * 60;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      throw new ApiAuthenticationError('Verified sign-in token is required.', 401, 'TOKEN_REQUIRED');
    }

    const idToken = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(idToken, true);

    const authAgeSec = Math.floor(Date.now() / 1000) - Number(decoded.auth_time || 0);
    if (!decoded.auth_time || authAgeSec > MAX_RECENT_AUTH_AGE_SEC) {
      return NextResponse.json(
        { error: 'Please sign in fresh right now before claiming admin recovery.' },
        { status: 401 }
      );
    }

    const rateKey = createHash('sha256').update(`admin_recovery:${decoded.uid}`).digest('hex').slice(0, 24);
    const rateRef = adminDb.collection('rate_limits').doc(`recovery_${rateKey}`);
    const nowMs = Date.now();
    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(rateRef);
      const data = snap.exists ? snap.data()! : null;
      const windowStart = Number(data?.windowStartMs || 0);
      const count = windowStart && nowMs - windowStart < RATE_LIMIT_WINDOW_MS ? Number(data?.count || 0) : 0;
      if (count >= RATE_LIMIT_MAX_ATTEMPTS) {
        throw new ApiAuthenticationError(
          'Too many recovery attempts. Wait 15 minutes before retrying.',
          429,
          'RATE_LIMITED'
        );
      }
      tx.set(rateRef, {
        windowStartMs: count === 0 ? nowMs : windowStart,
        count: count + 1,
        updatedAt: new Date(nowMs).toISOString(),
        expiresAt: Timestamp.fromMillis(nowMs + Math.max(RATE_LIMIT_WINDOW_MS, 24 * 60 * 60 * 1000)),
      });
    });

    const evalResult = await evaluateBreakGlassIdentity(decoded);
    const nowIso = new Date().toISOString();

    if (!evalResult.authorized || !evalResult.method) {
      await adminDb.collection('admin_role_audit_logs').doc().set({
        action: 'ADMIN_RECOVERY_DENIED',
        targetUid: decoded.uid,
        targetEmail: decoded.email || '',
        reason: evalResult.reason || 'NOT_AUTHORIZED',
        actorUid: decoded.uid,
        actorEmail: decoded.email || '',
        createdAt: nowIso,
      });
      return NextResponse.json(
        { error: 'This signed-in account is not authorized for admin break-glass recovery.' },
        { status: 403 }
      );
    }

    const userRef = adminDb.collection('users').doc(decoded.uid);
    const [fbUser, userSnap, storeSnap] = await Promise.all([
      adminAuth.getUser(decoded.uid),
      userRef.get(),
      adminDb.collection('stores').doc(decoded.uid).get(),
    ]);
    const existing = userSnap.exists ? userSnap.data()! : {};
    const mergedRoles = sortRoles([
      ...normalizeUserRoles({
        role: existing.role,
        roles: existing.roles,
        claimRole: fbUser.customClaims?.role,
        claimRoles: fbUser.customClaims?.roles,
        adminRole: 'super_admin',
        hasStore: storeSnap.exists,
      }),
      'admin',
    ]);
    const primaryRole = pickPrimaryRole(mergedRoles);

    await adminAuth.setCustomUserClaims(decoded.uid, {
      ...(fbUser.customClaims || {}),
      role: primaryRole,
      roles: mergedRoles,
      adminRole: 'super_admin',
      approvalStatus: 'APPROVED',
    });

    await userRef.set(
      {
        uid: decoded.uid,
        email: decoded.email || existing.email || '',
        emailVerified: true,
        displayName: decoded.name || existing.displayName || decoded.email || 'Admin',
        role: primaryRole,
        roles: mergedRoles,
        adminRole: 'super_admin',
        approvalStatus: 'APPROVED',
        updatedAt: nowIso,
      },
      { merge: true }
    );

    await adminDb
      .collection('platform_settings')
      .doc(ADMIN_RECOVERY_DOC_PATH)
      .set(
        {
          lastRecoveryClaimedAt: nowIso,
          lastRecoveryClaimedByUid: decoded.uid,
        },
        { merge: true }
      );

    await revokeUserSessions(decoded.uid);

    await adminDb.collection('admin_role_audit_logs').doc().set({
      action: 'ADMIN_RECOVERY_CLAIMED',
      method: evalResult.method,
      targetUid: decoded.uid,
      targetEmail: decoded.email || '',
      actorUid: decoded.uid,
      actorEmail: decoded.email || '',
      createdAt: nowIso,
    });

    return NextResponse.json({
      ok: true,
      method: evalResult.method,
      message: 'Super Admin access restored. Refreshing secure session...',
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[auth/admin-recovery POST] error:', error);
    return NextResponse.json({ error: 'Unable to process admin recovery request.' }, { status: 500 });
  }
}
