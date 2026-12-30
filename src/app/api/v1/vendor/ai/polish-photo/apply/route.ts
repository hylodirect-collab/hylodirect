import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import {
  findInlineBase64ImagePath,
  INLINE_BASE64_IMAGE_ERROR,
} from '@/lib/media/image-guard';
import {
  getConfiguredCloudinaryCloudName,
  isTrustedCloudinaryUrl,
} from '@/lib/payments/upi';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const body = (await req.json()) as {
      storeItemId?: unknown;
      polishedUrl?: unknown;
      modeUsed?: unknown;
    };

    const storeItemId = typeof body.storeItemId === 'string' ? body.storeItemId.trim() : '';
    const polishedUrl = typeof body.polishedUrl === 'string' ? body.polishedUrl.trim() : '';
    const modeUsed = body.modeUsed === 'ai' ? 'ai' : 'local';

    if (!storeItemId || storeItemId.includes('/')) {
      return NextResponse.json({ error: 'A valid storeItemId is required.' }, { status: 400 });
    }
    if (findInlineBase64ImagePath(polishedUrl)) {
      return NextResponse.json({ error: INLINE_BASE64_IMAGE_ERROR }, { status: 400 });
    }
    if (!polishedUrl || !isTrustedCloudinaryUrl(polishedUrl, getConfiguredCloudinaryCloudName())) {
      return NextResponse.json(
        { error: 'polishedUrl must be a trusted HyloDirect Cloudinary image URL.' },
        { status: 400 }
      );
    }

    const itemRef = adminDb.collection('store_items').doc(storeItemId);
    const itemSnap = await itemRef.get();
    if (!itemSnap.exists || itemSnap.get('storeId') !== identity.uid) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }

    const existingImages = Array.isArray(itemSnap.get('images'))
      ? (itemSnap.get('images') as unknown[]).filter(
          (u): u is string => typeof u === 'string' && u.trim().length > 0
        )
      : [];
    const nextImages = [polishedUrl, ...existingImages.filter((u) => u !== polishedUrl)].slice(0, 5);
    const nowIso = new Date().toISOString();

    await itemRef.set(
      {
        imageUrl: polishedUrl,
        images: nextImages,
        hasVerifiedImage: true,
        studioPolishMode: modeUsed,
        studioPolishedAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
    const cityId = typeof storeSnap.get('cityId') === 'string' ? (storeSnap.get('cityId') as string) : '';
    await revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      ...(cityId ? [cityCatalogTag(cityId)] : []),
    ]);

    return NextResponse.json({
      ok: true,
      storeItemId,
      imageUrl: polishedUrl,
      images: nextImages,
      modeUsed,
      updatedAt: nowIso,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: 'Could not apply studio photo.' },
      { status: 500 }
    );
  }
}
