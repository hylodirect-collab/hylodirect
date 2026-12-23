import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import type { SavedAddress } from '@/types/customer';
import { sanitizeDeliveryLocation } from '@/lib/location/delivery-pin';

interface AddressInput {
  label?: unknown;
  recipientName?: unknown;
  phone?: unknown;
  line1?: unknown;
  landmark?: unknown;
  deliveryLocation?: unknown;
  pincode?: unknown;
  cityId?: unknown;
  isDefault?: unknown;
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function validAddress(input: AddressInput): boolean {
  const phone = cleanText(input.phone, 10);
  const pincode = cleanText(input.pincode, 6);
  return Boolean(
    cleanText(input.recipientName, 80) &&
      /^\d{10}$/.test(phone) &&
      cleanText(input.line1, 200) &&
      /^\d{6}$/.test(pincode) &&
      cleanText(input.cityId, 80)
  );
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const snapshot = await adminDb
      .collection('users')
      .doc(identity.uid)
      .collection('addresses')
      .limit(15)
      .get();
    const addresses: SavedAddress[] = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }) as SavedAddress)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    return NextResponse.json({ addresses });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/addresses] Failed to load addresses:', error);
    return NextResponse.json({ error: 'Could not load saved addresses.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Provide a valid address.' }, { status: 400 });
    }
    const input = body as AddressInput;
    if (!validAddress(input)) {
      return NextResponse.json(
        { error: 'Enter a name, 10-digit phone, address, 6-digit pincode, and city.' },
        { status: 400 }
      );
    }

    const addressCollection = adminDb.collection('users').doc(identity.uid).collection('addresses');
    const existing = await addressCollection.limit(15).get();
    if (existing.size >= 10) {
      return NextResponse.json({ error: 'You can save up to 10 addresses.' }, { status: 400 });
    }

    const isDefault = input.isDefault === true || existing.empty;
    const now = new Date().toISOString();
    const addressRef = addressCollection.doc();
    const batch = adminDb.batch();
    if (isDefault) {
      for (const saved of existing.docs) {
        batch.update(saved.ref, { isDefault: false, updatedAt: now });
      }
    }
    const deliveryLocation = sanitizeDeliveryLocation(input.deliveryLocation);
    batch.set(addressRef, {
      label: cleanText(input.label, 40) || 'Home',
      recipientName: cleanText(input.recipientName, 80),
      phone: cleanText(input.phone, 10),
      line1: cleanText(input.line1, 200),
      landmark: cleanText(input.landmark, 120),
      ...(deliveryLocation ? { deliveryLocation } : {}),
      pincode: cleanText(input.pincode, 6),
      cityId: cleanText(input.cityId, 80),
      isDefault,
      createdAt: now,
      updatedAt: now,
    });
    await batch.commit();

    const address: SavedAddress = {
      id: addressRef.id,
      label: cleanText(input.label, 40) || 'Home',
      recipientName: cleanText(input.recipientName, 80),
      phone: cleanText(input.phone, 10),
      line1: cleanText(input.line1, 200),
      landmark: cleanText(input.landmark, 120),
      ...(deliveryLocation ? { deliveryLocation } : {}),
      pincode: cleanText(input.pincode, 6),
      cityId: cleanText(input.cityId, 80),
      isDefault,
      createdAt: now,
      updatedAt: now,
    };
    return NextResponse.json({ address }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/addresses] Failed to save address:', error);
    return NextResponse.json({ error: 'Could not save address.' }, { status: 500 });
  }
}
