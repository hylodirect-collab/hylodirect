import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Pre-OTP duplicate phone check (authenticated).
 * Prevents sending Firebase SMS OTPs for numbers already linked to another account.
 * Never returns the conflicting user's UID, email, or profile details.
 */
export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json().catch(() => null)) as {
      phone?: unknown;
      portal?: unknown;
    } | null;

    const cleanPhone = normalizeIndianMobile(typeof body?.phone === 'string' ? body.phone : '');
    if (!isValidIndianMobile(cleanPhone)) {
      return NextResponse.json(
        { available: false, conflict: false, error: 'Enter a valid 10-digit Indian mobile number.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const portal: 'customer' | 'seller' = body?.portal === 'seller' ? 'seller' : 'customer';
    const e164 = `+91${cleanPhone}`;

    // 1. Check Firebase Auth (authoritative phone_number uniqueness)
    const authUser = await adminAuth.getUserByPhoneNumber(e164).catch(() => null);
    if (authUser && authUser.uid !== identity.uid) {
      return NextResponse.json(
        {
          available: false,
          conflict: true,
          code: 'PHONE_ALREADY_LINKED',
          message:
            portal === 'seller'
              ? 'This mobile number is already linked to another seller account. Sign in with Mobile OTP instead, or use another number.'
              : 'This mobile number is already linked to another account. Sign in with Mobile OTP instead, or use another number.',
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2. Check Firestore verified users collection
    const usersSnap = await adminDb
      .collection('users')
      .where('phone', '==', cleanPhone)
      .where('phoneVerified', '==', true)
      .limit(5)
      .get();
    const userConflict = usersSnap.docs.find((d) => d.id !== identity.uid);
    if (userConflict) {
      return NextResponse.json(
        {
          available: false,
          conflict: true,
          code: 'PHONE_ALREADY_LINKED',
          message:
            portal === 'seller'
              ? 'This mobile number is already linked to another seller account. Sign in with Mobile OTP instead, or use another number.'
              : 'This mobile number is already linked to another account. Sign in with Mobile OTP instead, or use another number.',
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 3. For sellers, also check seller_onboarding verifiedPhone
    if (portal === 'seller') {
      const onboardingSnap = await adminDb
        .collection('seller_onboarding')
        .where('verifiedPhone', '==', cleanPhone)
        .limit(5)
        .get();
      const onboardingConflict = onboardingSnap.docs.find((d) => d.id !== identity.uid);
      if (onboardingConflict) {
        return NextResponse.json(
          {
            available: false,
            conflict: true,
            code: 'PHONE_ALREADY_LINKED',
            message:
              'This mobile number is already linked to another seller account. Sign in with Mobile OTP instead, or use another number.',
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    return NextResponse.json(
      { available: true, conflict: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { available: false, conflict: false, error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { available: false, conflict: false, error: 'Could not verify mobile number right now.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
