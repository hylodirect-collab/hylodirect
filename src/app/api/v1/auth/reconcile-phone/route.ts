import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireSameOrigin, revokeUserSessions } from '@/lib/api/auth';
import { getClientIp } from '@/lib/api/rate-limit';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  buildPhoneProfileFields,
  findCanonicalAccountByPhone,
} from '@/lib/auth/phone-unification.server';
import { normalizeUserRoles, pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import { recordVerificationAudit } from '@/lib/verification/audit';
import { maskMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function hasRealDisplayName(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 2) return false;
  return !/^(user|hylodirect shopper(?:\s+\d+)?|seller(?:\s+\d+)?)$/i.test(trimmed);
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    requireSameOrigin(req);
    const authHeader = req.headers.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new ApiAuthenticationError('Unauthorized.', 401, 'TOKEN_REQUIRED');
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken, true);
    } catch {
      throw new ApiAuthenticationError('Invalid or expired verification token.', 401, 'TOKEN_INVALID');
    }

    const currentUid = decoded.uid;
    const tokenPhone10 = normalizeIndianMobile(
      typeof decoded.phone_number === 'string' ? decoded.phone_number : ''
    );
    if (!/^[6-9]\d{9}$/.test(tokenPhone10)) {
      return NextResponse.json(
        {
          status: 'skipped',
          uid: currentUid,
          hasStore: false,
          isExistingSeller: false,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const e164 = `+91${tokenPhone10}`;
    const [currentUserSnap, currentStoreSnap, currentOnboardingSnap] = await Promise.all([
      adminDb.collection('users').doc(currentUid).get(),
      adminDb.collection('stores').doc(currentUid).get(),
      adminDb.collection('seller_onboarding').doc(currentUid).get(),
    ]);

    const currentUserData = currentUserSnap.exists ? currentUserSnap.data() || {} : {};
    const currentOnboardingStatus = currentOnboardingSnap.exists
      ? String(currentOnboardingSnap.get('status') || '')
      : null;

    const currentRoles = normalizeUserRoles({
      role: currentUserData.role,
      roles: currentUserData.roles,
      claimRole: decoded.role,
      claimRoles: decoded.roles,
      adminRole: currentUserData.adminRole,
      hasStore: currentStoreSnap.exists,
    });
    const currentIsSeller =
      currentStoreSnap.exists ||
      currentRoles.includes('vendor') ||
      currentRoles.includes('admin') ||
      ['SUBMITTED', 'VERIFIED', 'PENDING_REVIEW'].includes(currentOnboardingStatus || '');

    if (currentStoreSnap.exists || currentIsSeller) {
      const nowIso = new Date().toISOString();
      await adminDb.collection('users').doc(currentUid).set(
        {
          ...buildPhoneProfileFields(tokenPhone10),
          phoneVerified: true,
          verifiedPhoneAt: currentUserData.verifiedPhoneAt || nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
      if (currentStoreSnap.exists) {
        await adminDb.collection('stores').doc(currentUid).set(
          {
            phone: tokenPhone10,
            phoneNormalized: tokenPhone10,
            ownerPhone: tokenPhone10,
            phoneVerified: true,
            phoneVerificationStatus: 'verified',
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }

      return NextResponse.json(
        {
          status: 'canonical',
          uid: currentUid,
          hasStore: currentStoreSnap.exists,
          isExistingSeller: currentIsSeller,
          hasDisplayName: hasRealDisplayName(currentUserData.displayName || currentUserData.name),
          onboardingStatus: currentOnboardingStatus,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const candidate = await findCanonicalAccountByPhone(tokenPhone10, currentUid);
    if (!candidate) {
      return NextResponse.json(
        {
          status: 'new_or_customer',
          uid: currentUid,
          hasStore: false,
          isExistingSeller: false,
          hasDisplayName: hasRealDisplayName(currentUserData.displayName || currentUserData.name),
          onboardingStatus: currentOnboardingStatus,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const canonicalUid = candidate.uid;
    const [canonicalAuthUser, currentAuthUser] = await Promise.all([
      adminAuth.getUser(canonicalUid).catch(() => null),
      adminAuth.getUser(currentUid).catch(() => null),
    ]);

    if (!canonicalAuthUser || !currentAuthUser) {
      return NextResponse.json(
        {
          status: 'new_or_customer',
          uid: currentUid,
          hasStore: false,
          isExistingSeller: false,
          onboardingStatus: currentOnboardingStatus,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (
      canonicalAuthUser.disabled ||
      candidate.userData?.disabled === true ||
      candidate.userData?.isSuspended === true
    ) {
      return NextResponse.json(
        {
          error: 'This account is suspended. Please contact HyloDirect support.',
          code: 'ACCOUNT_SUSPENDED',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const canonicalExistingPhone = normalizeIndianMobile(canonicalAuthUser.phoneNumber || '');
    if (canonicalExistingPhone && canonicalExistingPhone !== tokenPhone10) {
      return NextResponse.json(
        {
          error:
            'This account is already linked to a different verified mobile number. Please sign in with Google or Email.',
          code: 'PHONE_ACCOUNT_CONFLICT',
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const isPurePhoneShell =
      !currentAuthUser.email &&
      currentAuthUser.providerData.every((p) => p.providerId === 'phone') &&
      !currentStoreSnap.exists &&
      !currentOnboardingSnap.exists;

    if (!isPurePhoneShell) {
      return NextResponse.json(
        {
          error:
            'Your seller profile uses Google or Email login. Sign in with Google or Email to link this mobile number cleanly.',
          code: 'USE_PRIMARY_LOGIN_TO_LINK',
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const [ordersSnap, addressesSnap] = await Promise.all([
      adminDb.collection('orders').where('customerUid', '==', currentUid).limit(21).get(),
      adminDb.collection('users').doc(currentUid).collection('addresses').limit(15).get(),
    ]);

    if (ordersSnap.size > 20) {
      return NextResponse.json(
        {
          error:
            'Your seller profile uses Google or Email login. Sign in with Google or Email to link this mobile number without affecting your order history.',
          code: 'USE_PRIMARY_LOGIN_TO_LINK',
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const nowIso = new Date().toISOString();

    if (!ordersSnap.empty || !addressesSnap.empty) {
      const migrationBatch = adminDb.batch();
      for (const orderDoc of ordersSnap.docs) {
        migrationBatch.update(orderDoc.ref, {
          customerUid: canonicalUid,
          updatedAt: nowIso,
        });
      }
      for (const addrDoc of addressesSnap.docs) {
        const destRef = adminDb
          .collection('users')
          .doc(canonicalUid)
          .collection('addresses')
          .doc(addrDoc.id);
        migrationBatch.set(destRef, addrDoc.data(), { merge: true });
        migrationBatch.delete(addrDoc.ref);
      }
      await migrationBatch.commit();
    }

    if (canonicalExistingPhone !== tokenPhone10) {
      await adminAuth.deleteUser(currentUid);
      await adminAuth.updateUser(canonicalUid, { phoneNumber: e164 });
    }

    const existingProviders = Array.isArray(candidate.userData?.authProviders)
      ? candidate.userData.authProviders.filter((p): p is string => typeof p === 'string')
      : [];
    const authProviders = [...new Set([...existingProviders, 'mobile_otp'])];

    const resolvedRoles = sortRoles(
      Array.from(
        new Set([
          ...normalizeUserRoles({
            role: candidate.userData?.role,
            roles: candidate.userData?.roles,
            claimRole: canonicalAuthUser.customClaims?.role,
            claimRoles: canonicalAuthUser.customClaims?.roles,
            adminRole: candidate.userData?.adminRole,
            hasStore: candidate.hasStore,
          }),
          ...(candidate.isSeller ? (['vendor', 'customer'] as const) : (['customer'] as const)),
        ])
      )
    );
    const primaryRole = pickPrimaryRole(resolvedRoles);

    await adminAuth.setCustomUserClaims(canonicalUid, {
      ...canonicalAuthUser.customClaims,
      role: primaryRole,
      roles: resolvedRoles,
      ...(typeof candidate.userData?.approvalStatus === 'string'
        ? { approvalStatus: candidate.userData.approvalStatus }
        : {}),
    });

    await adminDb.collection('users').doc(canonicalUid).set(
      {
        uid: canonicalUid,
        ...buildPhoneProfileFields(tokenPhone10),
        phoneVerified: true,
        phoneVerificationStatus: 'verified',
        verifiedPhoneAt: candidate.userData?.verifiedPhoneAt || nowIso,
        authProviders,
        role: primaryRole,
        roles: resolvedRoles,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    if (candidate.hasStore) {
      await adminDb.collection('stores').doc(canonicalUid).set(
        {
          phone: tokenPhone10,
          phoneNormalized: tokenPhone10,
          ownerPhone: tokenPhone10,
          phoneVerified: true,
          phoneVerificationStatus: 'verified',
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }

    if (currentUserSnap.exists) {
      await adminDb.collection('users').doc(currentUid).delete().catch(() => undefined);
    }
    await revokeUserSessions(currentUid).catch(() => undefined);

    await recordVerificationAudit({
      uid: canonicalUid,
      event: 'PHONE_ACCOUNT_UNIFIED',
      outcome: 'SUCCESS',
      maskedSubject: maskMobile(tokenPhone10),
      source: 'firebase_phone',
      ip,
    });

    const customToken = await adminAuth.createCustomToken(canonicalUid);

    return NextResponse.json(
      {
        status: 'unified',
        uid: canonicalUid,
        customToken,
        hasStore: candidate.hasStore,
        isExistingSeller: candidate.isSeller,
        hasDisplayName: hasRealDisplayName(candidate.userData?.displayName || candidate.userData?.name),
        onboardingStatus: candidate.onboardingStatus,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('[auth/reconcile-phone] error:', error);
    return NextResponse.json(
      { error: 'Could not verify your account profile. Please try again.', code: 'RECONCILE_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
