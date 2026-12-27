import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAnyRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { getConfiguredCloudinaryCloudName, isTrustedCloudinaryUrl } from '@/lib/payments/upi';
import { resolveProductImage } from '@/lib/media/product-images';
import type { SubmittedProductImages } from '@/types/inventory';

function sanitizeSubmittedUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!isTrustedCloudinaryUrl(trimmed, getConfiguredCloudinaryCloudName())) {
    throw new ApiAuthenticationError(
      'Submitted product photos must be uploaded via HyloDirect media uploader.',
      400,
      'INVALID_SUBMISSION_URL'
    );
  }
  return resolveProductImage(trimmed, 'detail');
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAnyRole(identity, ['vendor', 'admin']);

    const body = (await req.json()) as {
      storeItemId?: unknown;
      submittedImages?: Record<string, unknown>;
    };
    const storeItemId = typeof body.storeItemId === 'string' ? body.storeItemId.trim() : '';
    if (!storeItemId || storeItemId.includes('/')) {
      return NextResponse.json({ error: 'Valid storeItemId is required.' }, { status: 400 });
    }

    const rawSlots = body.submittedImages;
    if (!rawSlots || typeof rawSlots !== 'object') {
      return NextResponse.json({ error: 'Provide at least one product photo.' }, { status: 400 });
    }

    const front = sanitizeSubmittedUrl(rawSlots.front);
    const back = sanitizeSubmittedUrl(rawSlots.back);
    const detail = sanitizeSubmittedUrl(rawSlots.detail);

    if (!front && !back && !detail) {
      return NextResponse.json(
        { error: 'Please upload at least one image (Front, Back, or Detail).' },
        { status: 400 }
      );
    }

    const itemRef = adminDb.collection('store_items').doc(storeItemId);
    const itemSnap = await itemRef.get();
    if (!itemSnap.exists) {
      return NextResponse.json({ error: 'Store item not found.' }, { status: 404 });
    }

    const itemData = itemSnap.data() || {};
    const storeId = String(itemData.storeId || '');
    const roles = Array.isArray(identity.roles) ? identity.roles : [identity.role];
    const isAdminUser = roles.includes('admin');

    if (!isAdminUser) {
      const storeSnap = await adminDb.collection('stores').doc(storeId).get();
      const ownerUid = storeSnap.exists ? String(storeSnap.get('ownerUid') || storeSnap.id) : '';
      if (!storeId || (ownerUid !== identity.uid && storeId !== identity.uid && itemData.ownerUid !== identity.uid)) {
        return NextResponse.json(
          { error: 'You can only submit photos for your own store items.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
    }

    const submittedImages: SubmittedProductImages = {
      ...(front ? { front } : {}),
      ...(back ? { back } : {}),
      ...(detail ? { detail } : {}),
    };
    const nowIso = new Date().toISOString();

    await itemRef.update({
      submittedImages,
      imageSubmissionStatus: 'PENDING',
      imageSubmissionNote: '',
      imageSubmissionUpdatedAt: nowIso,
      updatedAt: nowIso,
    });

    return NextResponse.json({
      ok: true,
      storeItemId,
      submittedImages,
      imageSubmissionStatus: 'PENDING',
      imageSubmissionUpdatedAt: nowIso,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[vendor/image-submission POST] error:', error);
    return NextResponse.json({ error: 'Could not submit product images.' }, { status: 500 });
  }
}
