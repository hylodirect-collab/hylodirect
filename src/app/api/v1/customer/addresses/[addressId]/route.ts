import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';

interface RouteContext {
  params: Promise<{ addressId: string }>;
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const identity = await requireApiIdentity(req);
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

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const identity = await requireApiIdentity(req);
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
