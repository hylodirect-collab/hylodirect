import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { resolveServerProductImage } from '@/lib/media/product-images.server';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[vendor/inventory] Request failed:', error);
  return NextResponse.json({ error: 'Could not update store inventory.' }, { status: 500 });
}

async function getOwnerStore(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  if (identity.role !== 'vendor' && identity.role !== 'admin') {
    throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
  }
  const storeRef = adminDb.collection('stores').doc(identity.uid);
  const storeSnapshot = await storeRef.get();
  if (!storeSnapshot.exists) {
    throw new ApiAuthenticationError('Create your store profile first.', 404, 'STORE_REQUIRED');
  }
  return {
    identity,
    store: { id: storeSnapshot.id, ...storeSnapshot.data()! } as {
      id: string;
      cityId?: string;
      searchBoostWeight?: number;
      snapshotLimits?: { maxItems?: unknown };
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const { store } = await getOwnerStore(req);
    const [masterSnapshot, inventorySnapshot] = await Promise.all([
      adminDb.collection('master_items').get(),
      adminDb.collection('store_items').where('storeId', '==', store.id).get(),
    ]);
    return NextResponse.json({
      masterItems: masterSnapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }) as Record<string, unknown>)
        .filter((item) => item.isActive !== false),
      storeItems: inventorySnapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
      snapshotLimits: store.snapshotLimits || null,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { identity, store } = await getOwnerStore(req);
    const body = (await req.json()) as {
      masterItemId?: unknown;
      mrp?: unknown;
      sellingPrice?: unknown;
    };
    const masterItemId = typeof body.masterItemId === 'string' ? body.masterItemId : '';
    const sellingPrice = Number(body.sellingPrice);
    const mrp = Number(body.mrp);
    if (
      !masterItemId ||
      masterItemId.includes('/') ||
      !Number.isFinite(sellingPrice) ||
      sellingPrice <= 0 ||
      !Number.isFinite(mrp) ||
      mrp < sellingPrice
    ) {
      return NextResponse.json({ error: 'Provide a valid product and price.' }, { status: 400 });
    }

    const masterRef = adminDb.collection('master_items').doc(masterItemId);
    const masterSnapshot = await masterRef.get();
    if (!masterSnapshot.exists || masterSnapshot.get('isActive') === false) {
      return NextResponse.json({ error: 'This product is no longer available to list.' }, { status: 404 });
    }

    const inventoryRef = adminDb.collection('store_items').doc(`${store.id}_${masterItemId}`);
    const currentItem = await inventoryRef.get();
    if (!currentItem.exists) {
      const currentItems = await adminDb
        .collection('store_items')
        .where('storeId', '==', store.id)
        .get();
      const maxItems = Math.max(1, Number(store.snapshotLimits?.maxItems || 350));
      if (currentItems.size >= maxItems) {
        return NextResponse.json({ error: `Shelf limit reached (${maxItems} items).` }, { status: 409 });
      }
    }

    const master = masterSnapshot.data()!;
    const payload = {
      storeId: store.id,
      ownerUid: identity.uid,
      cityId: store.cityId,
      masterItemId,
      categoryId: master.categoryId || '',
      name: master.name || { en: 'Item', kn: 'ಉತ್ಪನ್ನ' },
      unit: master.unit || master.packSize || '',
      ...(master.variantGroupId ? { variantGroupId: master.variantGroupId } : {}),
      ...(master.variantLabel ? { variantLabel: master.variantLabel } : {}),
      imageUrl: resolveServerProductImage(
        masterItemId,
        typeof master.imageUrl === 'string' ? master.imageUrl : '',
        'medium'
      ),
      searchTokens: Array.isArray(master.searchTokens) ? master.searchTokens : [],
      mrp,
      sellingPrice,
      isAvailable: true,
      searchBoostWeight: store.searchBoostWeight || 1,
      updatedAt: new Date().toISOString(),
    };
    await inventoryRef.set(payload, { merge: true });
    return NextResponse.json({
      item: { id: inventoryRef.id, ...payload },
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { store } = await getOwnerStore(req);
    const body = (await req.json()) as { storeItemId?: unknown; isAvailable?: unknown };
    if (
      typeof body.storeItemId !== 'string' ||
      body.storeItemId.includes('/') ||
      typeof body.isAvailable !== 'boolean'
    ) {
      return NextResponse.json({ error: 'Provide a valid inventory item and availability.' }, { status: 400 });
    }
    const itemRef = adminDb.collection('store_items').doc(body.storeItemId);
    const item = await itemRef.get();
    if (!item.exists || item.get('storeId') !== store.id) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }
    await itemRef.update({ isAvailable: body.isAvailable, updatedAt: new Date().toISOString() });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { store } = await getOwnerStore(req);
    const itemId = new URL(req.url).searchParams.get('storeItemId') || '';
    if (!itemId || itemId.includes('/')) {
      return NextResponse.json({ error: 'A valid inventory item is required.' }, { status: 400 });
    }
    const itemRef = adminDb.collection('store_items').doc(itemId);
    const item = await itemRef.get();
    if (!item.exists || item.get('storeId') !== store.id) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }
    await itemRef.delete();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
