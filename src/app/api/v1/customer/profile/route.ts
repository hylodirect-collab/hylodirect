import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { getCachedReferralConfig } from '@/lib/platform/referrals.server';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[customer/profile] Request failed:', error);
  return NextResponse.json({ error: 'Could not load or update your profile.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const [snapshot, referralConfig] = await Promise.all([
      adminDb.collection('users').doc(identity.uid).get(),
      getCachedReferralConfig(),
    ]);
    const profile = snapshot.data() || {};
    return NextResponse.json({
      profile: {
        displayName: typeof profile.displayName === 'string' ? profile.displayName : identity.name || '',
        email: typeof profile.email === 'string' ? profile.email : identity.email || '',
        phone: typeof profile.phone === 'string' ? profile.phone : '',
        pincode: typeof profile.pincode === 'string' ? profile.pincode : '',
        defaultAddress: typeof profile.defaultAddress === 'string' ? profile.defaultAddress : '',
        walletBalance: Math.max(0, Number(profile.walletBalance || 0)),
        referralRules: {
          isActive: referralConfig.isActive,
          minOrderInr: Math.max(149, Number(referralConfig.minOrderInr ?? 149)),
          maxPerOrderInr: Math.max(0, Number(referralConfig.maxPerOrderInr ?? 50)),
          maxPercent: 20,
        },
      },
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json()) as {
      displayName?: unknown;
      phone?: unknown;
      pincode?: unknown;
      defaultAddress?: unknown;
      phoneVerification?: unknown;
    };
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = { updatedAt: nowIso };
    let nextDisplayName: string | undefined;

    if (body.displayName !== undefined) {
      const cleanedName =
        typeof body.displayName === 'string'
          ? body.displayName.replace(/\s+/g, ' ').trim()
          : '';
      if (cleanedName.length < 2 || cleanedName.length > 80) {
        return NextResponse.json(
          { error: 'Please enter your full name (2 to 80 characters).' },
          { status: 400 }
        );
      }
      patch.displayName = cleanedName;
      patch.name = cleanedName;
      nextDisplayName = cleanedName;
    }

    if (body.phone !== undefined) {
      const phone = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '') : '';
      if (!/^\d{10}$/.test(phone)) {
        return NextResponse.json({ error: 'Provide a valid 10-digit phone number.' }, { status: 400 });
      }
      patch.phone = phone;
    }
    if (body.pincode !== undefined) {
      const pincode = typeof body.pincode === 'string' ? body.pincode.trim() : '';
      if (!/^\d{6}$/.test(pincode)) {
        return NextResponse.json({ error: 'Provide a valid 6-digit pincode.' }, { status: 400 });
      }
      patch.pincode = pincode;
    }
    if (body.defaultAddress !== undefined) {
      if (typeof body.defaultAddress !== 'string' || body.defaultAddress.length > 500) {
        return NextResponse.json({ error: 'Provide a valid default address.' }, { status: 400 });
      }
      patch.defaultAddress = body.defaultAddress.trim();
    }
    if (
      body.phoneVerification &&
      typeof body.phoneVerification === 'object' &&
      !Array.isArray(body.phoneVerification)
    ) {
      const pv = body.phoneVerification as { status?: unknown; verifiedAt?: unknown };
      if (pv.status === 'verified_otp') {
        patch.phoneVerification = {
          status: 'verified_otp',
          verifiedAt:
            typeof pv.verifiedAt === 'string' && pv.verifiedAt.trim()
              ? pv.verifiedAt.trim()
              : nowIso,
        };
      }
    }

    await adminDb.collection('users').doc(identity.uid).set(patch, { merge: true });
    if (nextDisplayName) {
      await adminAuth.updateUser(identity.uid, { displayName: nextDisplayName }).catch(() => undefined);
    }
    return NextResponse.json({ ok: true, ...(nextDisplayName ? { displayName: nextDisplayName } : {}) });
  } catch (error) {
    return failure(error);
  }
}
