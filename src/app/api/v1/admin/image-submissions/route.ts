import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  queryCollectionCursorPage,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { getConfiguredCloudinaryCloudName, isTrustedCloudinaryUrl } from '@/lib/payments/upi';
import { resolveProductImage } from '@/lib/media/product-images';
import type { ImageSubmissionStatus, SubmittedProductImages } from '@/types/inventory';

async function requireImageReviewAdmin(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireAdminRole(identity);
  const { subRole, permissions } = await getCallerAdminPermissions(identity);
  if (
    !permissions.canModerateProducts &&
    !permissions.canManageMasterCatalog &&
    !permissions.canApproveStores
  ) {
    throw new ApiAuthenticationError(
      `Your admin role (${subRole}) does not have permission to review product image submissions.`,
      403,
      'ADMIN_PERMISSION_DENIED'
    );
  }
  return { identity, subRole, permissions };
}

function sanitizeOptionalStudioUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!isTrustedCloudinaryUrl(trimmed, getConfiguredCloudinaryCloudName())) {
    throw new ApiAuthenticationError(
      'Studio image URL must be a trusted Cloudinary URL uploaded through HyloDirect.',
      400,
      'INVALID_STUDIO_URL'
    );
  }
  return resolveProductImage(trimmed, 'detail');
}

function buildOrderedImages(
  slots: SubmittedProductImages,
  studioOverrides: SubmittedProductImages
): string[] {
  const ordered = [
    studioOverrides.front || slots.front,
    studioOverrides.back || slots.back,
    studioOverrides.detail || slots.detail,
  ].filter((u): u is string => typeof u === 'string' && Boolean(u.trim()));

  return Array.from(new Set(ordered)).slice(0, 3);
}

export async function GET(req: NextRequest) {
  try {
    await requireImageReviewAdmin(req);

    const statusRaw = (req.nextUrl.searchParams.get('status') || 'PENDING').trim().toUpperCase();
    const validStatuses: ImageSubmissionStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
    const statusFilter = validStatuses.includes(statusRaw as ImageSubmissionStatus)
      ? (statusRaw as ImageSubmissionStatus)
      : 'PENDING';
    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;
    const pageSize = clampPageSize(req.nextUrl.searchParams.get('limit'), 20, 5, 40);

    const page = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
      collectionName: 'store_items',
      baseQuery: adminDb
        .collection('store_items')
        .where('imageSubmissionStatus', '==', statusFilter),
      pageSize,
      cursor,
      useDocumentIdOrder: true,
    });

    const items = page.items.filter((i) => i.isDeleted !== true);
    const uniqueStoreIds = Array.from(
      new Set(
        items
          .map((i) => String(i.storeId || '').trim())
          .filter((sid) => Boolean(sid) && !sid.includes('/'))
      )
    ).slice(0, 30);

    const storeNameMap = new Map<string, string>();
    if (uniqueStoreIds.length > 0) {
      const snaps = await adminDb.getAll(
        ...uniqueStoreIds.map((sid) => adminDb.collection('stores').doc(sid))
      );
      for (const s of snaps) {
        if (!s.exists) continue;
        const name = s.get('name') as { en?: string } | undefined;
        storeNameMap.set(s.id, String(name?.en || s.id));
      }
    }

    return NextResponse.json(
      {
        items: items.map((item) => ({
          id: item.id,
          storeId: String(item.storeId || ''),
          storeName: storeNameMap.get(String(item.storeId || '')) || String(item.storeId || ''),
          cityId: String(item.cityId || 'shiggaon'),
          masterItemId: String(item.masterItemId || ''),
          name: item.name || { en: item.id, kn: '' },
          unit: String(item.unit || ''),
          imageUrl: String(item.imageUrl || ''),
          images: Array.isArray(item.images) ? item.images : [],
          submittedImages: (item.submittedImages || {}) as SubmittedProductImages,
          imageSubmissionStatus: String(item.imageSubmissionStatus || statusFilter),
          imageSubmissionNote: String(item.imageSubmissionNote || ''),
          imageSubmissionUpdatedAt: String(item.imageSubmissionUpdatedAt || item.updatedAt || ''),
        })),
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/image-submissions GET] error:', error);
    return NextResponse.json({ error: 'Could not load image submissions.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { identity, permissions } = await requireImageReviewAdmin(req);

    const body = (await req.json()) as {
      storeItemId?: unknown;
      action?: 'APPROVE_STORE' | 'PROMOTE_TO_MASTER' | 'REJECT';
      note?: unknown;
      studioUrls?: Record<string, unknown>;
    };

    const storeItemId = typeof body.storeItemId === 'string' ? body.storeItemId.trim() : '';
    const action = body.action;
    if (!storeItemId || storeItemId.includes('/') || !action) {
      return NextResponse.json({ error: 'Valid storeItemId and action are required.' }, { status: 400 });
    }
    if (!['APPROVE_STORE', 'PROMOTE_TO_MASTER', 'REJECT'].includes(action)) {
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }
    if (action === 'PROMOTE_TO_MASTER' && !permissions.canManageMasterCatalog && !permissions.canApproveStores && !permissions.canModerateProducts) {
      return NextResponse.json(
        { error: 'Insufficient permissions to promote images to Master Library.' },
        { status: 403 }
      );
    }

    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
    const studioOverrides: SubmittedProductImages = {};
    if (body.studioUrls && typeof body.studioUrls === 'object') {
      const sFront = sanitizeOptionalStudioUrl(body.studioUrls.front);
      const sBack = sanitizeOptionalStudioUrl(body.studioUrls.back);
      const sDetail = sanitizeOptionalStudioUrl(body.studioUrls.detail);
      if (sFront) studioOverrides.front = sFront;
      if (sBack) studioOverrides.back = sBack;
      if (sDetail) studioOverrides.detail = sDetail;
    }

    const itemRef = adminDb.collection('store_items').doc(storeItemId);
    const nowIso = new Date().toISOString();

    const txResult = await adminDb.runTransaction(async (tx) => {
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists) {
        throw new ApiAuthenticationError('Store item not found.', 404, 'ITEM_NOT_FOUND');
      }
      const itemData = itemSnap.data() || {};
      const storeId = String(itemData.storeId || '');
      const cityId = String(itemData.cityId || 'shiggaon');
      const masterItemId = String(itemData.masterItemId || '').trim();
      const submitted = (itemData.submittedImages || {}) as SubmittedProductImages;

      if (action === 'REJECT') {
        tx.update(itemRef, {
          imageSubmissionStatus: 'REJECTED',
          imageSubmissionNote: note || 'Please retake with clear daylight lighting and visible front label.',
          imageSubmissionUpdatedAt: nowIso,
          updatedAt: nowIso,
        });
        return { action, storeId, cityId, masterItemId, promotedToMaster: false, imageUrl: '' };
      }

      const orderedImages = buildOrderedImages(submitted, studioOverrides);
      if (orderedImages.length === 0) {
        throw new ApiAuthenticationError('No submitted image URLs available to approve.', 400, 'NO_IMAGES');
      }
      const primaryUrl = orderedImages[0];

      const mergedSubmitted: SubmittedProductImages = {
        ...submitted,
        ...studioOverrides,
      };

      let promotedToMaster = false;
      if (action === 'PROMOTE_TO_MASTER' && masterItemId && !masterItemId.includes('/')) {
        const masterRef = adminDb.collection('master_items').doc(masterItemId);
        const masterSnap = await tx.get(masterRef);
        if (masterSnap.exists) {
          tx.update(masterRef, {
            imageUrl: primaryUrl,
            images: orderedImages,
            imageSource: 'seller_upload',
            updatedAt: nowIso,
          });
          promotedToMaster = true;
        }
      }

      tx.update(itemRef, {
        imageUrl: primaryUrl,
        images: orderedImages,
        hasVerifiedImage: true,
        submittedImages: mergedSubmitted,
        imageSubmissionStatus: 'APPROVED',
        imageSubmissionNote: note || (promotedToMaster ? 'Approved and promoted to Master Library.' : 'Approved for your store.'),
        imageSubmissionUpdatedAt: nowIso,
        updatedAt: nowIso,
      });

      return { action, storeId, cityId, masterItemId, promotedToMaster, imageUrl: primaryUrl };
    });

    await adminDb.collection('admin_audit_logs').add({
      action: `IMAGE_SUBMISSION_${action}`,
      storeItemId,
      storeId: txResult.storeId,
      masterItemId: txResult.masterItemId,
      promotedToMaster: txResult.promotedToMaster,
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      note,
      createdAt: nowIso,
    });

    revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      cityCatalogTag(txResult.cityId),
      ...(txResult.storeId ? [storeTag(txResult.storeId)] : []),
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);

    return NextResponse.json({ ok: true, result: txResult });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/image-submissions PATCH] error:', error);
    return NextResponse.json({ error: 'Could not update image submission.' }, { status: 500 });
  }
}
