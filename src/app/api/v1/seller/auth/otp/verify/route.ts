import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireSameOrigin } from '@/lib/api/auth';
import { normalizeUserRoles, pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { recordVerificationAudit } from '@/lib/verification/audit';
import { maskMobile } from '@/lib/verification/indian-tax';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function hashOtp(salt: string, otp: string): string {
  return createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

async function findExistingSellerUidByPhone(phone10: string): Promise<string | null> {
  const onboardingMatch = await adminDb
    .collection('seller_onboarding')
    .where('verifiedPhone', '==', phone10)
    .limit(5)
    .get();
  if (!onboardingMatch.empty) {
    const submitted = onboardingMatch.docs.find((doc) =>
      ['SUBMITTED', 'VERIFIED', 'PENDING_REVIEW'].includes(String(doc.get('status') || ''))
    );
    return (submitted || onboardingMatch.docs[0]).id;
  }

  const verifiedUsers = await adminDb
    .collection('users')
    .where('phone', '==', phone10)
    .limit(10)
    .get();
  if (!verifiedUsers.empty) {
    const vendorVerified = verifiedUsers.docs.find(
      (doc) => doc.get('role') === 'vendor' && doc.get('phoneVerified') === true
    );
    if (vendorVerified) return vendorVerified.id;

    const anyVerified = verifiedUsers.docs.find((doc) => doc.get('phoneVerified') === true);
    if (anyVerified) return anyVerified.id;

    const vendorUnverified = verifiedUsers.docs.find((doc) => doc.get('role') === 'vendor');
    if (vendorUnverified) return vendorUnverified.id;
  }

  return null;
}

async function findExistingCustomerUidByPhone(phone10: string): Promise<string | null> {
  const verifiedUsers = await adminDb
    .collection('users')
    .where('phone', '==', phone10)
    .limit(10)
    .get();
  if (!verifiedUsers.empty) {
    const verifiedMatch = verifiedUsers.docs.find((doc) => doc.get('phoneVerified') === true);
    if (verifiedMatch) return verifiedMatch.id;
    return verifiedUsers.docs[0].id;
  }
  return null;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    requireSameOrigin(req);
    const body = (await req.json()) as {
      challengeId?: unknown;
      otp?: unknown;
      linkToCurrentSession?: unknown;
      firebasePhoneIdToken?: unknown;
    };

    if (
      body.linkToCurrentSession === true &&
      typeof body.firebasePhoneIdToken === 'string' &&
      body.firebasePhoneIdToken.trim()
    ) {
      const identity = await requireApiIdentity(req);
      let decodedPhoneToken;
      try {
        decodedPhoneToken = await adminAuth.verifyIdToken(body.firebasePhoneIdToken.trim(), true);
      } catch {
        return NextResponse.json(
          { error: 'Phone verification token expired. Please request a fresh OTP.', code: 'PHONE_TOKEN_INVALID' },
          { status: 401, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const tokenPhone10 =
        typeof decodedPhoneToken.phone_number === 'string'
          ? decodedPhoneToken.phone_number.replace(/\D/g, '').slice(-10)
          : '';
      if (tokenPhone10.length !== 10) {
        return NextResponse.json(
          { error: 'Verified Firebase phone number is missing.', code: 'INVALID_PHONE_TOKEN' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const existingOwnerUid = await findExistingSellerUidByPhone(tokenPhone10);
      if (existingOwnerUid && existingOwnerUid !== identity.uid) {
        await recordVerificationAudit({
          uid: identity.uid,
          event: 'PHONE_LINK_CONFLICT',
          outcome: 'BLOCKED',
          maskedSubject: maskMobile(tokenPhone10),
          ip,
        });
        return NextResponse.json(
          {
            error:
              'This mobile number is already linked to another seller account. Sign in with Mobile OTP instead, or use a different mobile number.',
            code: 'PHONE_ALREADY_LINKED',
          },
          { status: 409, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const nowIso = new Date().toISOString();
      await adminDb.collection('users').doc(identity.uid).set(
        {
          phone: tokenPhone10,
          phoneVerified: true,
          verifiedPhoneAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      const onboardingRef = adminDb.collection('seller_onboarding').doc(identity.uid);
      const onboardingSnap = await onboardingRef.get();
      const existingStep = Number(onboardingSnap.get('currentStep') || 1);
      await onboardingRef.set(
        {
          uid: identity.uid,
          verifiedPhone: tokenPhone10,
          phoneVerifiedAt: nowIso,
          status: onboardingSnap.exists ? onboardingSnap.get('status') || 'IN_PROGRESS' : 'IN_PROGRESS',
          currentStep: existingStep < 2 ? 2 : existingStep,
          updatedAt: nowIso,
          ...(onboardingSnap.exists ? {} : { createdAt: nowIso }),
        },
        { merge: true }
      );

      await recordVerificationAudit({
        uid: identity.uid,
        event: 'PHONE_LINKED',
        outcome: 'SUCCESS',
        maskedSubject: maskMobile(tokenPhone10),
        source: 'firebase_phone',
        ip,
      });

      return NextResponse.json(
        {
          mode: 'linked',
          verifiedPhone: tokenPhone10,
          maskedPhone: maskMobile(tokenPhone10),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const otp = typeof body.otp === 'string' ? body.otp.replace(/\D/g, '') : '';

    if (!challengeId || otp.length !== 6) {
      return NextResponse.json(
        { error: 'Please enter the 6-digit verification code.', code: 'INVALID_OTP_INPUT' },
        { status: 400 }
      );
    }

    await enforceRateLimit({
      scope: 'seller_otp_verify_ip',
      key: ip,
      limit: 25,
      windowMs: 15 * 60 * 1000,
      errorMessage: 'Too many verification attempts. Please wait a few minutes and try again.',
    });

    const challengeRef = adminDb.collection('seller_otp_challenges').doc(challengeId);
    const verifyResult = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) {
        return { ok: false as const, code: 'CHALLENGE_NOT_FOUND', status: 404, message: 'Verification session expired. Please request a new OTP.' };
      }
      const data = snap.data()!;
      const now = Date.now();
      if (data.consumedAtMs) {
        return { ok: false as const, code: 'OTP_ALREADY_USED', status: 400, message: 'This code was already used. Please request a new OTP.' };
      }
      if (Number(data.expiresAtMs || 0) <= now) {
        return { ok: false as const, code: 'OTP_EXPIRED', status: 400, message: 'Your OTP has expired. Please tap Resend OTP to get a new code.' };
      }
      const attempts = Number(data.attempts || 0);
      const maxAttempts = Number(data.maxAttempts || 5);
      if (attempts >= maxAttempts) {
        return { ok: false as const, code: 'OTP_MAX_ATTEMPTS', status: 429, message: 'Too many incorrect attempts. Please request a new OTP.' };
      }

      const expectedHash = String(data.otpHash || '');
      const candidateHash = hashOtp(String(data.salt || ''), otp);
      const a = Buffer.from(expectedHash);
      const b = Buffer.from(candidateHash);
      const matches = a.length === b.length && timingSafeEqual(a, b);

      if (!matches) {
        const nextAttempts = attempts + 1;
        tx.update(challengeRef, { attempts: nextAttempts });
        const remaining = Math.max(0, maxAttempts - nextAttempts);
        return {
          ok: false as const,
          code: 'INVALID_OTP',
          status: 400,
          message:
            remaining > 0
              ? `Incorrect code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
              : 'Incorrect code. Maximum attempts reached — please request a new OTP.',
        };
      }

      tx.update(challengeRef, { consumedAtMs: now });
      const portal: 'customer' | 'seller' = data.portal === 'customer' ? 'customer' : 'seller';
      return { ok: true as const, phone10: String(data.phone10 || ''), portal };
    });

    if (!verifyResult.ok) {
      await recordVerificationAudit({
        event: 'OTP_FAILED',
        outcome: 'FAILED',
        ip,
        details: { code: verifyResult.code },
      });
      return NextResponse.json(
        { error: verifyResult.message, code: verifyResult.code },
        { status: verifyResult.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const phone10 = verifyResult.phone10;
    const portal = verifyResult.portal;
    const nowIso = new Date().toISOString();

    if (body.linkToCurrentSession === true) {
      const identity = await requireApiIdentity(req);
      const existingOwnerUid = await findExistingSellerUidByPhone(phone10);
      if (existingOwnerUid && existingOwnerUid !== identity.uid) {
        await recordVerificationAudit({
          uid: identity.uid,
          event: 'PHONE_LINK_CONFLICT',
          outcome: 'BLOCKED',
          maskedSubject: maskMobile(phone10),
          ip,
        });
        return NextResponse.json(
          {
            error:
              'This mobile number is already linked to another seller account. Sign in with Mobile OTP instead, or use a different mobile number.',
            code: 'PHONE_ALREADY_LINKED',
          },
          { status: 409, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      await adminDb.collection('users').doc(identity.uid).set(
        {
          phone: phone10,
          phoneVerified: true,
          verifiedPhoneAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      const onboardingRef = adminDb.collection('seller_onboarding').doc(identity.uid);
      const onboardingSnap = await onboardingRef.get();
      const existingStep = Number(onboardingSnap.get('currentStep') || 1);
      await onboardingRef.set(
        {
          uid: identity.uid,
          verifiedPhone: phone10,
          phoneVerifiedAt: nowIso,
          status: onboardingSnap.exists ? onboardingSnap.get('status') || 'IN_PROGRESS' : 'IN_PROGRESS',
          currentStep: existingStep < 2 ? 2 : existingStep,
          updatedAt: nowIso,
          ...(onboardingSnap.exists ? {} : { createdAt: nowIso }),
        },
        { merge: true }
      );

      await recordVerificationAudit({
        uid: identity.uid,
        event: 'PHONE_LINKED',
        outcome: 'SUCCESS',
        maskedSubject: maskMobile(phone10),
        ip,
      });

      return NextResponse.json(
        {
          mode: 'linked',
          verifiedPhone: phone10,
          maskedPhone: maskMobile(phone10),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    let uid =
      portal === 'customer'
        ? await findExistingCustomerUidByPhone(phone10)
        : await findExistingSellerUidByPhone(phone10);
    let isNewAccount = false;

    if (!uid) {
      const e164 = `+91${phone10}`;
      try {
        const fbByPhone = await adminAuth.getUserByPhoneNumber(e164);
        uid = fbByPhone.uid;
      } catch {
        const created = await adminAuth.createUser({
          phoneNumber: e164,
          displayName:
            portal === 'customer'
              ? `HyloDirect Shopper ${phone10.slice(-4)}`
              : `Seller ${phone10.slice(-4)}`,
        });
        uid = created.uid;
        isNewAccount = true;
      }
    }

    const userRef = adminDb.collection('users').doc(uid);
    const [userSnap, onboardingSnap, storeSnap, fbUser] = await Promise.all([
      userRef.get(),
      portal === 'seller'
        ? adminDb.collection('seller_onboarding').doc(uid).get()
        : Promise.resolve(null),
      adminDb.collection('stores').doc(uid).get(),
      adminAuth.getUser(uid),
    ]);

    const userData = userSnap.exists ? userSnap.data()! : {};
    const preserved = userSnap.exists
      ? normalizeUserRoles({
          role: userData.role,
          roles: userData.roles,
          claimRole: fbUser.customClaims?.role,
          claimRoles: fbUser.customClaims?.roles,
          adminRole: userData.adminRole,
          hasStore: storeSnap.exists,
        })
      : [];
    const roles =
      portal === 'customer'
        ? sortRoles([...preserved, 'customer'])
        : sortRoles([...preserved, 'vendor']);
    const existingRole = pickPrimaryRole(roles);
    const isExistingAdmin = roles.includes('admin');
    const approvalStatus = isExistingAdmin
      ? 'APPROVED'
      : portal === 'customer' && !roles.includes('vendor')
        ? 'APPROVED'
        : typeof userData.approvalStatus === 'string'
          ? userData.approvalStatus
          : 'PENDING_APPROVAL';

    const existingProviders = Array.isArray(userData.authProviders)
      ? userData.authProviders.filter((p): p is string => typeof p === 'string')
      : [];

    await userRef.set(
      {
        uid,
        phone: phone10,
        phoneVerified: true,
        verifiedPhoneAt: userData.verifiedPhoneAt || nowIso,
        role: existingRole,
        roles,
        approvalStatus,
        authProviders: [...new Set([...existingProviders, 'mobile_otp'])],
        displayName:
          userData.displayName ||
          (portal === 'customer'
            ? `HyloDirect Shopper ${phone10.slice(-4)}`
            : `Seller ${phone10.slice(-4)}`),
        updatedAt: nowIso,
        ...(!userSnap.exists
          ? {
              email: '',
              cityId: 'shiggaon',
              createdAt: nowIso,
              lateCancelCount: 0,
              codRestricted: false,
              walletBalance: 0,
            }
          : {}),
      },
      { merge: true }
    );

    await adminAuth.setCustomUserClaims(uid, {
      ...fbUser.customClaims,
      role: existingRole,
      roles,
      approvalStatus,
    });

    if (portal === 'seller' && onboardingSnap) {
      if (!onboardingSnap.exists) {
        await adminDb.collection('seller_onboarding').doc(uid).set({
          uid,
          status: storeSnap.exists ? 'SUBMITTED' : 'IN_PROGRESS',
          currentStep: storeSnap.exists ? 5 : 2,
          verifiedPhone: phone10,
          phoneVerifiedAt: nowIso,
          ownerName: userData.displayName || '',
          ownerEmail: userData.email || '',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      } else if (!onboardingSnap.get('verifiedPhone')) {
        await adminDb.collection('seller_onboarding').doc(uid).set(
          {
            verifiedPhone: phone10,
            phoneVerifiedAt: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }
    }

    const onboardingStatus =
      portal === 'seller' && onboardingSnap
        ? String(
            onboardingSnap.exists
              ? onboardingSnap.get('status') || 'IN_PROGRESS'
              : storeSnap.exists
                ? 'SUBMITTED'
                : 'IN_PROGRESS'
          )
        : 'NONE';
    const currentStep =
      portal === 'seller' && onboardingSnap
        ? Number(
            onboardingSnap.exists ? onboardingSnap.get('currentStep') || 2 : storeSnap.exists ? 5 : 2
          )
        : 1;
    const isExistingSeller =
      storeSnap.exists ||
      ['SUBMITTED', 'VERIFIED', 'PENDING_REVIEW'].includes(onboardingStatus);

    const customToken = await adminAuth.createCustomToken(uid, {
      role: existingRole,
      approvalStatus,
    });

    await recordVerificationAudit({
      uid,
      event: 'OTP_VERIFIED',
      outcome: 'SUCCESS',
      maskedSubject: maskMobile(phone10),
      ip,
      details: { isNewAccount, isExistingSeller },
    });

    return NextResponse.json(
      {
        mode: 'authenticated',
        customToken,
        uid,
        verifiedPhone: phone10,
        maskedPhone: maskMobile(phone10),
        isNewAccount,
        isExistingSeller,
        hasStore: storeSnap.exists,
        onboardingStatus,
        currentStep,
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
    console.error('[seller/auth/otp/verify] Error:', error);
    return NextResponse.json(
      { error: 'Unable to verify OTP. Please try again.', code: 'OTP_VERIFY_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
