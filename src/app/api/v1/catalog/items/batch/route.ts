import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { resolveServerProductImage } from '@/lib/media/product-images.server';

const MAX_BATCH_IDS = 25;

function isValidItemId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.trim().length > 0 &&
    id.trim().length <= 150 &&
    !id.includes('/')
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { itemIds?: unknown } | null;
    if (!body || !Array.isArray(body.itemIds)) {
      return NextResponse.json({ error: 'Provide an itemIds array.' }, { status: 400 });
    }

    const uniqueIds = Array.from(
      new Set(body.itemIds.filter(isValidItemId).map((id) => id.trim()))
    ).slice(0, MAX_BATCH_IDS);

    if (uniqueIds.length === 0) {
      return NextResponse.json(
        { items: [] },
        { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } }
      );
    }

    const itemSnaps = await adminDb.getAll(
      ...uniqueIds.map((id) => adminDb.collection('store_items').doc(id))
    );
    const activeItems = itemSnaps.filter((snap) => {
      if (!snap.exists) return false;
      const d = snap.data()!;
      if (d.isDeleted === true) return false;
      if (d.status && d.status !== 'APPROVED') return false;
      return Boolean(d.storeId);
    });

    const storeIds = Array.from(
      new Set(
        activeItems
          .map((snap) => String(snap.get('storeId') || '').trim())
          .filter((id) => Boolean(id) && !id.includes('/'))
      )
    ).slice(0, MAX_BATCH_IDS);

    const storeSnaps =
      storeIds.length > 0
        ? await adminDb.getAll(...storeIds.map((id) => adminDb.collection('stores').doc(id)))
        : [];
    const approvedStoreIds = new Set(
      storeSnaps
        .filter(
          (s) =>
            s.exists &&
            s.get('isApproved') === true &&
            s.get('isPausedForDues') !== true &&
            s.get('isDeleted') !== true &&
            s.get('isActive') !== false
        )
        .map((s) => s.id)
    );

    const items = activeItems
      .filter((snap) => approvedStoreIds.has(String(snap.get('storeId') || '')))
      .map((snap) => {
        const d = snap.data()!;
        const masterOrItemId =
          typeof d.masterItemId === 'string' && d.masterItemId ? d.masterItemId : snap.id;
        return {
          id: snap.id,
          storeId: String(d.storeId || ''),
          masterItemId: typeof d.masterItemId === 'string' ? d.masterItemId : undefined,
          categoryId: typeof d.categoryId === 'string' ? d.categoryId : '',
          brand: typeof d.brand === 'string' ? d.brand : undefined,
          name: (d.name as { en: string; kn: string }) || { en: 'Item', kn: 'ಉತ್ಪನ್ನ' },
          unit: typeof d.unit === 'string' ? d.unit : '',
          variantGroupId: typeof d.variantGroupId === 'string' ? d.variantGroupId : undefined,
          variantLabel:
            d.variantLabel && typeof d.variantLabel === 'object' ? d.variantLabel : undefined,
          imageUrl: resolveServerProductImage(
            masterOrItemId,
            typeof d.imageUrl === 'string' ? d.imageUrl : '',
            'medium'
          ),
          mrp: Number(d.mrp ?? d.sellingPrice ?? 0),
          sellingPrice: Number(d.sellingPrice ?? 0),
          stockQty: typeof d.stockQty === 'number' ? d.stockQty : undefined,
          isAvailable: d.isAvailable !== false,
        };
      });

    return NextResponse.json(
      { items },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } }
    );
  } catch (error) {
    console.error('[catalog/items/batch] error:', error);
    return NextResponse.json({ error: 'Could not load requested items.' }, { status: 500 });
  }
}
