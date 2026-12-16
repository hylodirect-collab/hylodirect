import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';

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
    const snapshot = await adminDb.collection('users').doc(identity.uid).get();
    const profile = snapshot.data() || {};
    return NextResponse.json({
      profile: {
        displayName: typeof profile.displayName === 'string' ? profile.displayName : identity.name || '',
        email: typeof profile.email === 'string' ? profile.email : identity.email || '',
        phone: typeof profile.phone === 'string' ? profile.phone : '',
        pincode: typeof profile.pincode === 'string' ? profile.pincode : '',
        defaultAddress: typeof profile.defaultAddress === 'string' ? profile.defaultAddress : '',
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
      phone?: unknown;
      pincode?: unknown;
      defaultAddress?: unknown;
    };
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };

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

    await adminDb.collection('users').doc(identity.uid).set(patch, { merge: true });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
