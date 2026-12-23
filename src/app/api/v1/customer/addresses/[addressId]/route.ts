import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { sanitizeDeliveryLocation } from '@/lib/location/delivery-pin';

interface RouteContext {
  params: Promise<{ addressId: string }>;
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const { addressId } = await context.params;
    if (!addressId || addressId.includes('/')) {
      return NextResponse.json({ error: 'A valid addressId is required.' }, { status: 400 });
    }

    const addresses = adminDb.collection('users').doc(identity.uid).collection('addresses');
    const target = addresses.doc(addressId);
    const targetSnapshot = await target.get();
    if (!targetSnapshot.exists) {
      return NextResponse.json({ error: 'Saved address not found.' }, { status: 404 });
    }

    const snapshot = await addresses.get();
    const now = new Date().toISOString();
    const batch = adminDb.batch();
    for (const address of snapshot.docs) {
      batch.update(address.ref, {
        isDefault: address.id === addressId,
        updatedAt: now,
      });
    }
    await batch.commit();
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/addresses] Failed to set default address:', error);
    return NextResponse.json({ error: 'Could not update saved address.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, context: RouteContext) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const { addressId } = await context.params;
    if (!addressId || addressId.includes('/')) {
      return NextResponse.json({ error: 'A valid addressId is required.' }, { status: 400 });
    }

    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Provide a valid address.' }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    const clean = (val: unknown, max: number) =>
      typeof val === 'string' ? val.trim().slice(0, max) : '';

    const label = clean(input.label, 40) || 'Home';
    const recipientName = clean(input.recipientName, 80);
    const phone = clean(input.phone, 10);
    const line1 = clean(input.line1, 200);
    const landmark = clean(input.landmark, 120);
    const pincode = clean(input.pincode, 6);
    const cityId = clean(input.cityId, 80);

    if (!recipientName || !/^\d{10}$/.test(phone) || !line1 || !/^\d{6}$/.test(pincode) || !cityId) {
      return NextResponse.json(
        { error: 'Enter a name, 10-digit phone, address, 6-digit pincode, and city.' },
        { status: 400 }
      );
    }

    const addresses = adminDb.collection('users').doc(identity.uid).collection('addresses');
    const target = addresses.doc(addressId);
    const targetSnapshot = await target.get();
    if (!targetSnapshot.exists) {
      return NextResponse.json({ error: 'Saved address not found.' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const makeDefault = input.isDefault === true;
    const batch = adminDb.batch();
    if (makeDefault) {
      const all = await addresses.get();
      for (const docSnap of all.docs) {
        if (docSnap.id !== addressId) {
          batch.update(docSnap.ref, { isDefault: false, updatedAt: now });
        }
      }
    }

    const deliveryLocation = sanitizeDeliveryLocation(input.deliveryLocation);
    const patch = {
      label,
      recipientName,
      phone,
      line1,
      landmark,
      ...(deliveryLocation ? { deliveryLocation } : {}),
      pincode,
      cityId,
      isDefault: makeDefault || targetSnapshot.get('isDefault') === true,
      updatedAt: now,
    };
    batch.update(target, patch);
    await batch.commit();

    return NextResponse.json({
      address: {
        id: addressId,
        ...patch,
        createdAt: String(targetSnapshot.get('createdAt') || now),
      },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/addresses] Failed to edit address:', error);
    return NextResponse.json({ error: 'Could not update saved address.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const { addressId } = await context.params;
    if (!addressId || addressId.includes('/')) {
      return NextResponse.json({ error: 'A valid addressId is required.' }, { status: 400 });
    }

    const addresses = adminDb.collection('users').doc(identity.uid).collection('addresses');
    const target = addresses.doc(addressId);
    const targetSnapshot = await target.get();
    if (!targetSnapshot.exists) {
      return NextResponse.json({ error: 'Saved address not found.' }, { status: 404 });
    }

    const wasDefault = targetSnapshot.get('isDefault') === true;
    const remaining = await addresses.get();
    const nextDefault = remaining.docs.find((item) => item.id !== addressId);
    const batch = adminDb.batch();
    batch.delete(target);
    if (wasDefault && nextDefault) {
      batch.update(nextDefault.ref, { isDefault: true, updatedAt: new Date().toISOString() });
    }
    await batch.commit();
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/addresses] Failed to delete address:', error);
    return NextResponse.json({ error: 'Could not delete saved address.' }, { status: 500 });
  }
}
