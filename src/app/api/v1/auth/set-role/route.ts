import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';
import { UserRole } from '@/types/domain';

const ALLOWED_SIGNUP_ROLES: UserRole[] = ['customer', 'vendor'];

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      throw new ApiAuthenticationError('Unauthorized.', 401, 'TOKEN_REQUIRED');
    }

    const idToken = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(idToken, true);
    const body = (await req.json()) as {
      requestedRole?: UserRole;
      profile?: { fullName?: string; phone?: string; pincode?: string };
    };

    const userRef = adminDb.collection('users').doc(decoded.uid);
    const existingSnap = await userRef.get();
    const existingData = existingSnap.exists ? existingSnap.data()! : {};

    const storedRole = existingData.role;
    const role: UserRole =
      typeof storedRole === 'string' &&
      ['customer', 'vendor', 'runner', 'admin'].includes(storedRole)
        ? storedRole as UserRole
        : body.requestedRole && ALLOWED_SIGNUP_ROLES.includes(body.requestedRole)
        ? body.requestedRole
        : 'customer';
    const approvalStatus =
      typeof existingData.approvalStatus === 'string'
        ? existingData.approvalStatus
        : role === 'vendor'
        ? 'PENDING_APPROVAL'
        : 'APPROVED';
    const userRecord = await adminAuth.getUser(decoded.uid);
    await adminAuth.setCustomUserClaims(decoded.uid, {
      ...userRecord.customClaims,
      role,
      approvalStatus,
    });

    const displayName =
      body.profile?.fullName?.trim() ||
      decoded.name ||
      existingData.displayName ||
      decoded.email?.split('@')[0] ||
      'User';
    const phone = body.profile?.phone?.replace(/\D/g, '').slice(-10);
    const pincode = body.profile?.pincode?.trim();
    const profilePatch: Record<string, unknown> = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName,
      role,
      approvalStatus,
      updatedAt: new Date().toISOString(),
    };
    if (!existingSnap.exists) {
      profilePatch.cityId = 'shiggaon';
      profilePatch.createdAt = new Date().toISOString();
      profilePatch.lateCancelCount = 0;
      profilePatch.codRestricted = false;
      profilePatch.walletBalance = 0;
    }
    if (phone && phone.length === 10) profilePatch.phone = phone;
    if (pincode && /^\d{6}$/.test(pincode)) profilePatch.pincode = pincode;

    await userRef.set(profilePatch, { merge: true });

    return NextResponse.json(
      { role, approvalStatus, displayName },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[auth/set-role] Profile update failed:', error);
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}