import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  queryCollectionCursorPage,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4, storeBundlesTag } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { resolveServerProductImage } from '@/lib/media/product-images.server';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { sanitizeSafeImageUrl, sanitizeSafeText } from '@/lib/store/theme-guardrails';
import type { BundleConstituent, StoreBundle, StoreBundleModerationStatus } from '@/types/phase4';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[vendor/bundles] Request failed:', error);
  return NextResponse.json({ error: 'Could not manage store bundles.' }, { status: 500 });
}

async function getOwnerStore(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireStoreOwnerRole(identity);
  const snap = await adminDb.collection('stores').doc(identity.uid).get();
  if (!snap.exists) {
    throw new ApiAuthenticationError('Create your store profile first.', 404, 'STORE_REQUIRED');
  }
  return {
    identity,
    store: { id: snap.id, ...snap.data()! } as {
      id: string;
      name?: { en?: string; kn?: string };
      cityId?: string;
    },
  };
}

function computeBundleAvailableStock(
  constituents: BundleConstituent[],
  itemMap: Map<string, Record<string, unknown>>
): number {
  if (constituents.length === 0) return 0;
  let minAvailable = Infinity;
  for (const c of constituents) {
    const doc = itemMap.get(c.storeItemId);
    if (!doc || doc.isAvailable === false || doc.isDeleted === true) {
      return 0;
    }
    const stock = typeof doc.stockQty === 'number' ? Math.max(0, Math.floor(doc.stockQty)) : 50;
    const possibleBundles = Math.floor(stock / Math.max(1, c.qtyPerBundle));
    if (possibleBundles < minAvailable) {
      minAvailable = possibleBundles;
    }
  }
  return Number.isFinite(minAvailable) ? minAvailable : 0;
}

export async function GET(req: NextRequest) {
  try {
    const { store } = await getOwnerStore(req);
    const limit = clampPageSize(req.nextUrl.searchParams.get('limit'), 20, 1, 50);
    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;

    const page = await queryCollectionCursorPage<StoreBundle>({
      collectionName: 'store_bundles',
      baseQuery: adminDb.collection('store_bundles').where('storeId', '==', store.id),
      pageSize: limit,
      cursor,
    });

    const rawBundles = page.items.filter((b) => !b.isDeleted);
    const refIds = Array.from(
      new Set(rawBundles.flatMap((b) => (b.constituents || []).map((c) => c.storeItemId)).filter(Boolean))
    );
    const itemMap = new Map<string, Record<string, unknown>>();
    if (refIds.length > 0) {
      const refs = refIds.map((id) => adminDb.collection('store_items').doc(id));
      const snaps = await adminDb.getAll(...refs);
      for (const s of snaps) {
        if (s.exists) itemMap.set(s.id, s.data()!);
      }
    }

    const bundles = rawBundles
      .map((b) => ({
        ...b,
        availableStock: computeBundleAvailableStock(b.constituents || [], itemMap),
      }))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    return NextResponse.json({
      bundles,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { identity, store } = await getOwnerStore(req);
    const settings = await getPlatformSettings();
    const requireApproval = Boolean(settings.requireProductApproval);

    const body = (await req.json()) as Record<string, unknown>;
    const bundleId =
      typeof body.id === 'string' && body.id.trim() && !body.id.includes('/')
        ? body.id.trim()
        : `bnd_${store.id.slice(0, 10)}_${Date.now().toString(36)}`;

    const docRef = adminDb.collection('store_bundles').doc(bundleId);
    const existingSnap = await docRef.get();
    if (existingSnap.exists && String(existingSnap.data()?.storeId || '') !== store.id) {
      return NextResponse.json({ error: 'Forbidden bundle access.' }, { status: 403 });
    }

    const nameEn = sanitizeSafeText(body.nameEn, 80);
    const nameKn = sanitizeSafeText(body.nameKn, 80) || nameEn;
    const description = sanitizeSafeText(body.description, 280);
    const categoryId = sanitizeSafeText(body.categoryId, 48) || 'bundles';
    const bundlePrice = Math.round(Number(body.bundlePrice || 0));
    const intent = body.intent === 'draft' ? 'draft' : 'publish';

    if (nameEn.length < 3) {
      return NextResponse.json({ error: 'Bundle name must be at least 3 characters.' }, { status: 400 });
    }
    if (!Number.isFinite(bundlePrice) || bundlePrice <= 0) {
      return NextResponse.json({ error: 'Bundle price must be greater than ₹0.' }, { status: 400 });
    }

    const rawConstituents = Array.isArray(body.constituents) ? body.constituents : [];
    const qtyByItem = new Map<string, number>();
    for (const c of rawConstituents) {
      const obj = typeof c === 'object' && c !== null ? (c as Record<string, unknown>) : null;
      const storeItemId = typeof obj?.storeItemId === 'string' ? obj.storeItemId.trim() : '';
      const qtyPerBundle = Math.max(1, Math.min(20, Math.floor(Number(obj?.qtyPerBundle || 1))));
      if (!storeItemId || storeItemId.includes('/')) continue;
      qtyByItem.set(storeItemId, qtyPerBundle);
    }

    if (qtyByItem.size < 2) {
      return NextResponse.json(
        { error: 'A bundle must combine at least 2 distinct items from your store shelf.' },
        { status: 400 }
      );
    }
    if (qtyByItem.size > 12) {
      return NextResponse.json({ error: 'Maximum 12 items per bundle.' }, { status: 400 });
    }

    const refs = [...qtyByItem.keys()].map((id) => adminDb.collection('store_items').doc(id));
    const snaps = await adminDb.getAll(...refs);
    const itemMap = new Map<string, Record<string, unknown>>();
    const constituents: BundleConstituent[] = [];
    let calculatedCompareAtMrp = 0;

    for (const snap of snaps) {
      if (!snap.exists) {
        return NextResponse.json({ error: 'One or more selected shelf items no longer exist.' }, { status: 400 });
      }
      const d = snap.data()!;
      if (String(d.storeId || '') !== store.id || d.isDeleted === true) {
        return NextResponse.json({ error: 'Bundles can only include items from your own store.' }, { status: 403 });
      }
      itemMap.set(snap.id, d);
      const qtyPerBundle = qtyByItem.get(snap.id) || 1;
      const itemUnitPrice = Number(d.sellingPrice || 0);
      const itemMrp = Number(d.mrp || itemUnitPrice);
      calculatedCompareAtMrp += Math.max(itemMrp, itemUnitPrice) * qtyPerBundle;

      constituents.push({
        storeItemId: snap.id,
        masterItemId: String(d.masterItemId || snap.id),
        name: {
          en: String(d.name?.en || snap.id),
          kn: String(d.name?.kn || d.name?.en || snap.id),
        },
        unit: String(d.unit || ''),
        qtyPerBundle,
        unitPriceSnapshot: itemUnitPrice,
        imageUrl: resolveServerProductImage(String(d.masterItemId || snap.id), String(d.imageUrl || ''), 'thumbnail'),
      });
    }

    const mrp = Math.max(bundlePrice, Math.round(Number(body.mrp || calculatedCompareAtMrp || bundlePrice)));
    if (bundlePrice > mrp) {
      return NextResponse.json({ error: 'Bundle price cannot exceed combined MRP.' }, { status: 400 });
    }

    const customImage = sanitizeSafeImageUrl(body.imageUrl);
    const imageUrl = customImage || constituents[0]?.imageUrl || '/images/hylo-fallback.png';
    const availableStock = computeBundleAvailableStock(constituents, itemMap);

    const status: StoreBundleModerationStatus =
      intent === 'draft'
        ? 'DRAFT'
        : requireApproval
          ? 'PENDING_APPROVAL'
          : 'APPROVED';

    const nowIso = new Date().toISOString();
    const existingData = existingSnap.exists ? existingSnap.data()! : null;
    const bundlePayload: StoreBundle = {
      id: bundleId,
      storeId: store.id,
      ownerUid: identity.uid,
      cityId: String(store.cityId || 'shiggaon').toLowerCase(),
      storeNameEn: String(store.name?.en || store.id),
      categoryId,
      name: { en: nameEn, kn: nameKn },
      ...(description ? { description } : {}),
      imageUrl,
      images: [imageUrl, ...constituents.map((c) => c.imageUrl || '').filter(Boolean)].slice(0, 5),
      constituents,
      mrp,
      bundlePrice,
      savingsInr: Math.max(0, mrp - bundlePrice),
      isAvailable: intent === 'publish' ? body.isAvailable !== false : false,
      status,
      availableStock,
      createdAt: String(existingData?.createdAt || nowIso),
      updatedAt: nowIso,
    };

    await docRef.set(bundlePayload, { merge: true });
    await adminDb.collection('store_audit_logs').add({
      storeId: store.id,
      actorUid: identity.uid,
      actorRole: identity.role,
      action: existingSnap.exists ? 'BUNDLE_UPDATED' : 'BUNDLE_CREATED',
      bundleId,
      status,
      createdAt: nowIso,
    });

    revalidateCacheTags([
      CACHE_TAGS_P4.STORE_BUNDLES,
      storeBundlesTag(store.id),
      cityCatalogTag(bundlePayload.cityId),
      CACHE_TAGS.CITY_CATALOG,
    ]);

    return NextResponse.json({
      bundle: bundlePayload,
      message:
        status === 'PENDING_APPROVAL'
          ? 'Combo saved and submitted for Admin approval.'
          : status === 'APPROVED'
            ? 'Combo published to your storefront!'
            : 'Combo saved as draft.',
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { identity, store } = await getOwnerStore(req);
    const body = (await req.json()) as {
      bundleId?: string;
      action?: 'PAUSE' | 'RESUME' | 'DELETE';
    };

    const bundleId = typeof body.bundleId === 'string' ? body.bundleId.trim() : '';
    if (!bundleId || bundleId.includes('/')) {
      return NextResponse.json({ error: 'Invalid bundle ID.' }, { status: 400 });
    }

    const ref = adminDb.collection('store_bundles').doc(bundleId);
    const snap = await ref.get();
    if (!snap.exists || String(snap.data()?.storeId || '') !== store.id) {
      return NextResponse.json({ error: 'Bundle not found.' }, { status: 404 });
    }

    const current = snap.data() as StoreBundle;
    const nowIso = new Date().toISOString();
    const update: Record<string, unknown> = { updatedAt: nowIso };

    if (body.action === 'PAUSE') {
      update.isAvailable = false;
    } else if (body.action === 'RESUME') {
      update.isAvailable = true;
    } else if (body.action === 'DELETE') {
      update.isAvailable = false;
      update.isDeleted = true;
      update.deletedAt = nowIso;
    } else {
      return NextResponse.json({ error: 'Unsupported bundle action.' }, { status: 400 });
    }

    await ref.update(update);
    await adminDb.collection('store_audit_logs').add({
      storeId: store.id,
      actorUid: identity.uid,
      actorRole: identity.role,
      action: `BUNDLE_${body.action}`,
      bundleId,
      createdAt: nowIso,
    });

    revalidateCacheTags([
      CACHE_TAGS_P4.STORE_BUNDLES,
      storeBundlesTag(store.id),
      cityCatalogTag(current.cityId || 'shiggaon'),
      CACHE_TAGS.CITY_CATALOG,
    ]);

    return NextResponse.json({ ok: true, bundleId, ...update });
  } catch (error) {
    return failure(error);
  }
}
