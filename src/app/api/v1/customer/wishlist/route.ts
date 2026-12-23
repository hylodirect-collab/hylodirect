import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import type { WishlistEntry } from '@/types/customer';

const MAX_WISHLIST_ITEMS = 200;

function isDocumentId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 150 && !value.includes('/');
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const snapshot = await adminDb
      .collection('users')
      .doc(identity.uid)
      .collection('wishlist')
      .limit(MAX_WISHLIST_ITEMS)
      .get();
    const items: WishlistEntry[] = snapshot.docs.map((item) => ({
      storeItemId: item.id,
      storeId: String(item.get('storeId') || ''),
      addedAt: String(item.get('addedAt') || ''),
    }));

    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/wishlist] Failed to load wishlist:', error);
    return NextResponse.json({ error: 'Could not load wishlist.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const body: unknown = await req.json();
    const itemIds = (body as { itemIds?: unknown } | null)?.itemIds;
    if (
      !Array.isArray(itemIds) ||
      itemIds.length === 0 ||
      itemIds.length > MAX_WISHLIST_ITEMS ||
      itemIds.some((itemId) => !isDocumentId(itemId))
    ) {
      return NextResponse.json({ error: 'Provide valid wishlist item IDs.' }, { status: 400 });
    }

    const wishlist = adminDb.collection('users').doc(identity.uid).collection('wishlist');
    const existing = await wishlist.limit(MAX_WISHLIST_ITEMS).get();
    const existingIds = new Set(existing.docs.map((item) => item.id));
    const requestedIds = [...new Set(itemIds as string[])];
    const newIds = requestedIds.filter((itemId) => !existingIds.has(itemId));
    const allowedNewIds = newIds.slice(0, Math.max(0, MAX_WISHLIST_ITEMS - existingIds.size));
    const itemSnapshots: FirebaseFirestore.DocumentSnapshot[] = [];
    for (let i = 0; i < allowedNewIds.length; i += 30) {
      const refs = allowedNewIds.slice(i, i + 30).map((id) => adminDb.collection('store_items').doc(id));
      if (refs.length > 0) {
        itemSnapshots.push(...(await adminDb.getAll(...refs)));
      }
    }

    const batch = adminDb.batch();
    const addedAt = new Date().toISOString();
    for (const item of itemSnapshots) {
      if (!item.exists) continue;
      batch.set(wishlist.doc(item.id), {
        storeId: String(item.get('storeId') || ''),
        addedAt,
      });
    }
    await batch.commit();

    return NextResponse.json({
      success: true,
      count: existingIds.size + itemSnapshots.filter((item) => item.exists).length,
      truncated: newIds.length > allowedNewIds.length,
      skippedItemCount: itemSnapshots.filter((item) => !item.exists).length,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/wishlist] Failed to update wishlist:', error);
    return NextResponse.json({ error: 'Could not update wishlist.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const itemId = new URL(req.url).searchParams.get('itemId');
    if (!isDocumentId(itemId)) {
      return NextResponse.json({ error: 'A valid itemId is required.' }, { status: 400 });
    }

    await adminDb
      .collection('users')
      .doc(identity.uid)
      .collection('wishlist')
      .doc(itemId)
      .delete();
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/wishlist] Failed to remove wishlist item:', error);
    return NextResponse.json({ error: 'Could not remove wishlist item.' }, { status: 500 });
  }
}
