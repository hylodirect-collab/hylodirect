import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';
import { buildPhoneProfileFields } from '@/lib/auth/phone-unification.server';
import { normalizeUserRoles, pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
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
    const [existingSnap, userRecord, storeSnap] = await Promise.all([
      userRef.get(),
      adminAuth.getUser(decoded.uid),
      adminDb.collection('stores').doc(decoded.uid).get(),
    ]);
    const existingData = existingSnap.exists ? existingSnap.data()! : {};
    const hasStore = storeSnap.exists;

    const preservedRoles = normalizeUserRoles({
      role: existingData.role,
      roles: existingData.roles,
      claimRole: userRecord.customClaims?.role ?? decoded.role,
      claimRoles: userRecord.customClaims?.roles ?? decoded.roles,
      adminRole: existingData.adminRole,
      hasStore,
    });

    const rolesSet = new Set<UserRole>(existingSnap.exists || userRecord.customClaims?.role ? preservedRoles : []);

    if (rolesSet.size === 0) {
      const initialRole: UserRole =
        body.requestedRole && ALLOWED_SIGNUP_ROLES.includes(body.requestedRole)
          ? body.requestedRole
          : 'customer';
      rolesSet.add(initialRole);
      if (initialRole === 'vendor') {
        rolesSet.add('customer');
      }
    } else {
      // Explicit Store Owner portal upgrade grants vendor permission alongside existing permissions,
      // while preserving strict Admin-only isolation if admin explicitly opted out of customer.
      if (body.requestedRole === 'vendor' && body.upgradeToVendor === true) {
        rolesSet.add('vendor');
      }
    }

    const roles = sortRoles(Array.from(rolesSet));
    const role = pickPrimaryRole(roles);
    const isAdmin = roles.includes('admin');
    const isVendor = roles.includes('vendor');

    const approvalStatus = isAdmin
      ? 'APPROVED'
      : typeof existingData.approvalStatus === 'string' && !(isVendor && !preservedRoles.includes('vendor'))
        ? existingData.approvalStatus
        : isVendor
          ? 'PENDING_APPROVAL'
          : 'APPROVED';

    await adminAuth.setCustomUserClaims(decoded.uid, {
      ...userRecord.customClaims,
      role,
      roles,
      approvalStatus,
    });

    const signInProvider = decoded.firebase?.sign_in_provider;
    const normalizedProvider =
      signInProvider === 'google.com'
        ? 'google'
        : signInProvider === 'password'
          ? 'email'
          : signInProvider === 'custom' || signInProvider === 'phone'
            ? 'mobile_otp'
            : signInProvider || 'firebase';
    const existingProviders = Array.isArray(existingData.authProviders)
      ? existingData.authProviders.filter((p): p is string => typeof p === 'string')
      : [];
    const authProviders = [...new Set([...existingProviders, normalizedProvider])];

    const tokenPhone10 =
      typeof decoded.phone_number === 'string'
        ? decoded.phone_number.replace(/\D/g, '').slice(-10)
        : '';
    const requestedPhone10 = body.profile?.phone?.replace(/\D/g, '').slice(-10) || '';
    const existingPhoneVerified = existingData.phoneVerified === true;
    const existingPhone10 =
      typeof existingData.phone === 'string'
        ? existingData.phone.replace(/\D/g, '').slice(-10)
        : '';
    const phone =
      requestedPhone10.length === 10
        ? requestedPhone10
        : tokenPhone10.length === 10
          ? tokenPhone10
          : '';
    const pincode = body.profile?.pincode?.trim();
    const displayName =
      body.profile?.fullName?.trim() ||
      decoded.name ||
      (typeof existingData.displayName === 'string' ? existingData.displayName.trim() : '') ||
      (typeof existingData.name === 'string' ? existingData.name.trim() : '') ||
      decoded.email?.split('@')[0] ||
      (roles.includes('vendor') && phone.length === 10
        ? `Seller ${phone.slice(-4)}`
        : typeof existingData.phone === 'string' && roles.includes('vendor')
          ? `Seller ${existingData.phone.slice(-4)}`
          : '');
    const nowIso = new Date().toISOString();
    const gainedVendor = isVendor && !preservedRoles.includes('vendor');
    const profilePatch: Record<string, unknown> = {
      uid: decoded.uid,
      email: decoded.email ?? existingData.email ?? '',
      emailVerified: Boolean(decoded.email_verified || existingData.emailVerified),
      displayName,
      role,
      roles,
      approvalStatus,
      authProviders,
      updatedAt: nowIso,
    };
    if (decoded.picture && !existingData.photoURL) {
      profilePatch.photoURL = decoded.picture;
    }
    if (gainedVendor) {
      profilePatch.upgradedToVendorAt = nowIso;
    }
    if (!existingSnap.exists) {
      profilePatch.cityId = 'shiggaon';
      profilePatch.createdAt = nowIso;
      profilePatch.lateCancelCount = 0;
      profilePatch.codRestricted = false;
      profilePatch.walletBalance = 0;
    }
    if (phone && phone.length === 10) {
      const tokenMatchesPhone =
        tokenPhone10.length === 10 &&
        (signInProvider === 'phone' || tokenPhone10 === phone);
      if (tokenMatchesPhone) {
        const verifiedAt =
          typeof existingData.verifiedPhoneAt === 'string' ? existingData.verifiedPhoneAt : nowIso;
        profilePatch.phone = phone;
        profilePatch.phoneNormalized = phone;
        Object.assign(profilePatch, buildPhoneProfileFields(phone));
        profilePatch.phoneVerified = true;
        profilePatch.verifiedPhoneAt = verifiedAt;
        profilePatch.phoneVerification =
          existingData.phoneVerification || { status: 'verified_otp', verifiedAt };
      } else if (!existingPhoneVerified && (!existingPhone10 || existingPhone10 !== phone)) {
        // Allow saving an unverified contact phone only when no verified phone is on file;
        // never grant or overwrite phoneVerified from untrusted client payloads.
        profilePatch.phone = phone;
        profilePatch.phoneNormalized = phone;
      }
    }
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