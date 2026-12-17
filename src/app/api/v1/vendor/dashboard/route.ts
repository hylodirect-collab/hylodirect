import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[vendor/dashboard] Request failed:', error);
  return NextResponse.json({ error: 'Could not load or update your store.' }, { status: 500 });
}

async function requireVendorOrAdmin(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireStoreOwnerRole(identity);
  return identity;
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireVendorOrAdmin(req);
    const [storeSnapshot, citiesSnapshot] = await Promise.all([
      adminDb.collection('stores').doc(identity.uid).get(),
      adminDb.collection('cities').where('isActive', '==', true).get(),
    ]);

    return NextResponse.json({
      store: storeSnapshot.exists
        ? { id: storeSnapshot.id, ...storeSnapshot.data() }
        : null,
      cities: citiesSnapshot.docs.map((city) => ({ id: city.id, ...city.data() })),
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireVendorOrAdmin(req);
    const body = (await req.json()) as Record<string, unknown>;
    const name =
      typeof body.name === 'object' && body.name !== null
        ? (body.name as { en?: unknown; kn?: unknown })
        : {};
    const cityId = typeof body.cityId === 'string' ? body.cityId.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const upiId = typeof body.upiId === 'string' ? body.upiId.trim() : '';
    const pincodes = Array.isArray(body.pincodes)
      ? body.pincodes.filter((value): value is string => typeof value === 'string').map((value) => value.trim()).filter(Boolean)
      : [];
    const city = cityId ? await adminDb.collection('cities').doc(cityId).get() : null;

    if (
      typeof name.en !== 'string' ||
      !name.en.trim() ||
      typeof name.kn !== 'string' ||
      !phone ||
      !upiId ||
      !city?.exists ||
      city.get('isActive') !== true ||
      pincodes.length === 0 ||
      pincodes.length > 20 ||
      pincodes.some((value) => !/^\d{6}$/.test(value))
    ) {
      return NextResponse.json({ error: 'Provide valid store details and an active city.' }, { status: 400 });
    }

    const numericFields = ['deliveryFee', 'freeDeliveryMinCart', 'minOrderValue', 'pickupPrepMinutes'] as const;
    const numericValues: Record<(typeof numericFields)[number], number> = {
      deliveryFee: Number(body.deliveryFee),
      freeDeliveryMinCart: Number(body.freeDeliveryMinCart),
      minOrderValue: Number(body.minOrderValue),
      pickupPrepMinutes: Number(body.pickupPrepMinutes),
    };
    if (
      numericFields.some((field) => !Number.isFinite(numericValues[field]) || numericValues[field] < 0) ||
      typeof body.hasOwnDelivery !== 'boolean' ||
      typeof body.systemDeliveryEnabled !== 'boolean' ||
      typeof body.selfPickupEnabled !== 'boolean'
    ) {
      return NextResponse.json({ error: 'Provide valid fulfillment settings.' }, { status: 400 });
    }

    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const existing = await storeRef.get();
    const now = new Date().toISOString();
    const placeInput =
      typeof body.place === 'object' && body.place !== null
        ? (body.place as Record<string, unknown>)
        : {};
    const place = {
      addressLine: typeof placeInput.addressLine === 'string' ? placeInput.addressLine.slice(0, 300) : '',
      landmark: typeof placeInput.landmark === 'string' ? placeInput.landmark.slice(0, 200) : '',
      openingHours: typeof placeInput.openingHours === 'string' ? placeInput.openingHours.slice(0, 100) : '',
      googleMapsUrl: typeof placeInput.googleMapsUrl === 'string' ? placeInput.googleMapsUrl.slice(0, 500) : '',
    };
    const payload = {
      ownerUid: identity.uid,
      ownerEmail: identity.email || '',
      name: { en: name.en.trim().slice(0, 100), kn: name.kn.trim().slice(0, 100) },
      phone: phone.slice(0, 30),
      upiId: upiId.slice(0, 100),
      cityId,
      pincodes: [...new Set(pincodes)],
      hasOwnDelivery: body.hasOwnDelivery,
      deliveryFee: body.hasOwnDelivery ? numericValues.deliveryFee : 0,
      freeDeliveryMinCart: body.hasOwnDelivery ? numericValues.freeDeliveryMinCart : 0,
      minOrderValue: numericValues.minOrderValue,
      selfPickupEnabled: body.selfPickupEnabled,
      pickupPrepMinutes: Math.max(1, numericValues.pickupPrepMinutes),
      systemDeliveryEnabled: body.systemDeliveryEnabled,
      closedNote: typeof body.closedNote === 'string' ? body.closedNote.slice(0, 200) : '',
      storeCategory: typeof body.storeCategory === 'string' ? body.storeCategory.slice(0, 60) : existing.get('storeCategory') || 'kirana',
      ...(typeof body.logoUrl === 'string' && body.logoUrl.trim() ? { logoUrl: body.logoUrl.trim().slice(0, 300) } : {}),
      ...(typeof body.bannerUrl === 'string' && body.bannerUrl.trim() ? { bannerUrl: body.bannerUrl.trim().slice(0, 300) } : {}),
      ...(typeof body.bankDetails === 'object' && body.bankDetails !== null
        ? (() => {
            const b = body.bankDetails as Record<string, unknown>;
            const holder = typeof b.accountHolderName === 'string' ? b.accountHolderName.trim().slice(0, 80) : '';
            const acct = typeof b.accountNumber === 'string' ? b.accountNumber.replace(/\D/g, '') : '';
            const ifsc = typeof b.ifsc === 'string' ? b.ifsc.trim().toUpperCase().slice(0, 11) : '';
            if (holder && ifsc && acct.length >= 4) {
              return {
                bankDetails: {
                  accountHolderName: holder,
                  accountNumberMasked: `••••${acct.slice(-4)}`,
                  ifsc,
                  bankName: typeof b.bankName === 'string' ? b.bankName.trim().slice(0, 60) : '',
                },
              };
            }
            return {};
          })()
        : {}),
      place,
      updatedAt: now,
      ...(!existing.exists
        ? {
            isOpen: true,
            isApproved: false,
            approvalStatus: 'ONBOARDING_IN_PROGRESS',
            isPausedForDues: false,
            duesBalance: 0,
            searchBoostWeight: 1,
            createdAt: now,
          }
        : {}),
    };
    await storeRef.set(payload, { merge: true });
    const saved = await storeRef.get();
    return NextResponse.json({ store: { id: saved.id, ...saved.data() } });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireVendorOrAdmin(req);
    const body = (await req.json()) as { isOpen?: unknown; closedNote?: unknown };
    if (typeof body.isOpen !== 'boolean') {
      return NextResponse.json({ error: 'A valid store availability value is required.' }, { status: 400 });
    }

    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const store = await storeRef.get();
    if (!store.exists) return NextResponse.json({ error: 'Store profile not found.' }, { status: 404 });
    await storeRef.update({
      isOpen: body.isOpen,
      closedNote: body.isOpen
        ? ''
        : typeof body.closedNote === 'string'
        ? body.closedNote.slice(0, 200)
        : 'Temporarily closed by store owner',
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
