import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { getClientIp } from '@/lib/api/rate-limit';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { buildPhoneProfileFields } from '@/lib/auth/phone-unification.server';
import { recordVerificationAudit } from '@/lib/verification/audit';
import { maskMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function findPhoneConflictUid(
  phone10: string,
  portal: 'customer' | 'seller',
  currentUid: string
): Promise<string | null> {
  if (portal === 'seller') {
    const onboardingSnap = await adminDb
      .collection('seller_onboarding')
      .where('verifiedPhone', '==', phone10)
      .limit(5)
      .get();
    const onboardingConflict = onboardingSnap.docs.find((d) => d.id !== currentUid);
    if (onboardingConflict) return onboardingConflict.id;
  }

  const usersSnap = await adminDb
    .collection('users')
    .where('phone', '==', phone10)
    .where('phoneVerified', '==', true)
    .limit(5)
    .get();
  const userConflict = usersSnap.docs.find((d) => d.id !== currentUid);
  return userConflict ? userConflict.id : null;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json().catch(() => null)) as {
      firebasePhoneIdToken?: unknown;
      portal?: unknown;
    } | null;

    const rawToken =
      typeof body?.firebasePhoneIdToken === 'string' ? body.firebasePhoneIdToken.trim() : '';
    if (!rawToken) {
      return NextResponse.json(
        { error: 'Firebase phone verification token is required.', code: 'PHONE_TOKEN_REQUIRED' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    let decodedPhoneToken;
    try {
      decodedPhoneToken = await adminAuth.verifyIdToken(rawToken, true);
    } catch {
      return NextResponse.json(
        { error: 'Phone verification token expired. Please request a fresh OTP.', code: 'PHONE_TOKEN_INVALID' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const tokenPhone10 = normalizeIndianMobile(
      typeof decodedPhoneToken.phone_number === 'string' ? decodedPhoneToken.phone_number : ''
    );
    if (!/^[6-9]\d{9}$/.test(tokenPhone10)) {
      return NextResponse.json(
        { error: 'Verified Firebase Indian mobile number is missing.', code: 'INVALID_PHONE_TOKEN' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const portal: 'customer' | 'seller' = body?.portal === 'seller' ? 'seller' : 'customer';
    const conflictUid = await findPhoneConflictUid(tokenPhone10, portal, identity.uid);
    if (conflictUid) {
      await recordVerificationAudit({
        uid: identity.uid,
        event: 'PHONE_LINK_CONFLICT',
        outcome: 'BLOCKED',
        maskedSubject: maskMobile(tokenPhone10),
        source: 'firebase_phone',
        ip,
      });
      return NextResponse.json(
        {
          error:
            portal === 'seller'
              ? 'This mobile number is already linked to another seller account. Sign in with Mobile OTP instead, or use another number.'
              : 'This mobile number is already linked to another HyloDirect account. Sign in with Mobile OTP instead, or use another number.',
          code: 'PHONE_ALREADY_LINKED',
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const nowIso = new Date().toISOString();
    await adminDb.collection('users').doc(identity.uid).set(
      {
        ...buildPhoneProfileFields(tokenPhone10),
        phoneVerified: true,
        verifiedPhoneAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    if (portal === 'seller') {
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
    }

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
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Unable to link mobile number right now.', code: 'PHONE_LINK_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
