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
      upgradeToVendor?: boolean;
      profile?: { fullName?: string; phone?: string; pincode?: string };
    };

    const userRef = adminDb.collection('users').doc(decoded.uid);
    const [existingSnap, userRecord] = await Promise.all([
      userRef.get(),
      adminAuth.getUser(decoded.uid),
    ]);
    const existingData = existingSnap.exists ? existingSnap.data()! : {};

    const isExistingAdmin =
      existingData.role === 'admin' ||
      userRecord.customClaims?.role === 'admin' ||
      decoded.role === 'admin' ||
      (typeof existingData.adminRole === 'string' && existingData.adminRole.trim().length > 0);

    const storedRole = isExistingAdmin ? 'admin' : existingData.role;
    const canUpgradeCustomerToVendor =
      !isExistingAdmin &&
      storedRole === 'customer' &&
      body.requestedRole === 'vendor' &&
      body.upgradeToVendor === true;

    const role: UserRole = isExistingAdmin
      ? 'admin'
      : canUpgradeCustomerToVendor
        ? 'vendor'
        : typeof storedRole === 'string' &&
            ['customer', 'vendor', 'runner', 'admin'].includes(storedRole)
          ? (storedRole as UserRole)
          : body.requestedRole && ALLOWED_SIGNUP_ROLES.includes(body.requestedRole)
            ? body.requestedRole
            : 'customer';
    const approvalStatus = isExistingAdmin
      ? 'APPROVED'
      : typeof existingData.approvalStatus === 'string' && !canUpgradeCustomerToVendor
        ? existingData.approvalStatus
        : role === 'vendor'
          ? 'PENDING_APPROVAL'
          : 'APPROVED';
    await adminAuth.setCustomUserClaims(decoded.uid, {
      ...userRecord.customClaims,
      role,
      approvalStatus,
    });

    const signInProvider = decoded.firebase?.sign_in_provider;
    const normalizedProvider =
      signInProvider === 'google.com'
        ? 'google'
        : signInProvider === 'password'
          ? 'email'
          : signInProvider === 'custom'
            ? 'mobile_otp'
            : signInProvider || 'firebase';
    const existingProviders = Array.isArray(existingData.authProviders)
      ? existingData.authProviders.filter((p): p is string => typeof p === 'string')
      : [];
    const authProviders = [...new Set([...existingProviders, normalizedProvider])];

    const displayName =
      body.profile?.fullName?.trim() ||
      decoded.name ||
      existingData.displayName ||
      decoded.email?.split('@')[0] ||
      (typeof existingData.phone === 'string' ? `Seller ${existingData.phone.slice(-4)}` : 'User');
    const phone = body.profile?.phone?.replace(/\D/g, '').slice(-10);
    const pincode = body.profile?.pincode?.trim();
    const nowIso = new Date().toISOString();
    const profilePatch: Record<string, unknown> = {
      uid: decoded.uid,
      email: decoded.email ?? existingData.email ?? '',
      emailVerified: Boolean(decoded.email_verified || existingData.emailVerified),
      displayName,
      role,
      approvalStatus,
      authProviders,
      updatedAt: nowIso,
    };
    if (isExistingAdmin && typeof existingData.adminRole !== 'string') {
      profilePatch.adminRole = 'super_admin';
    }
    if (decoded.picture && !existingData.photoURL) {
      profilePatch.photoURL = decoded.picture;
    }
    if (canUpgradeCustomerToVendor) {
      profilePatch.upgradedToVendorAt = nowIso;
    }
    if (!existingSnap.exists) {
      profilePatch.cityId = 'shiggaon';
      profilePatch.createdAt = nowIso;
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