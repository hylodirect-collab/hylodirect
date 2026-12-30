import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { CACHE_TAGS, cityCatalogTag, clampPageSize, queryCollectionCursorPage, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4, storeBannersTag } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { autoTranslateToKannada } from '@/lib/i18n/autoTranslateKn';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { sanitizeSafeImageUrl, sanitizeSafeText } from '@/lib/store/theme-guardrails';
import { findInlineBase64ImagePath, INLINE_BASE64_IMAGE_ERROR } from '@/lib/media/image-guard';
import type { SellerBannerDestination, SellerBannerPlacement, SellerBannerStatus, SellerOfferBanner } from '@/types/phase4';

const VALID_PLACEMENTS: SellerBannerPlacement[] = [
  'store_hero',
  'store_card_badge',
  'homepage_highlight',
];

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[vendor/banners] Request failed:', error);
  return NextResponse.json({ error: 'Could not manage store offer banners.' }, { status: 500 });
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

function normalizeDestination(raw: unknown): SellerBannerDestination {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const kind =
    obj.kind === 'product' || obj.kind === 'category' || obj.kind === 'bundle'
      ? obj.kind
      : 'store';
  const targetId = typeof obj.targetId === 'string' ? obj.targetId.trim().slice(0, 96) : undefined;
  const label = typeof obj.label === 'string' ? sanitizeSafeText(obj.label, 60) : undefined;
  return { kind, ...(targetId ? { targetId } : {}), ...(label ? { label } : {}) };
}

function validateScheduleDates(startAt?: string | null, endAt?: string | null): string | null {
  if (startAt && !Number.isFinite(Date.parse(startAt))) {
    return 'Invalid campaign start date.';
  }
  if (endAt && !Number.isFinite(Date.parse(endAt))) {
    return 'Invalid campaign end date.';
  }
  if (startAt && endAt && Date.parse(endAt) <= Date.parse(startAt)) {
    return 'Campaign end date & time must be after the start date & time.';
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const { store } = await getOwnerStore(req);
    const limit = clampPageSize(req.nextUrl.searchParams.get('limit'), 20, 1, 50);
    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;

    const page = await queryCollectionCursorPage<SellerOfferBanner>({
      collectionName: 'seller_banners',
      baseQuery: adminDb.collection('seller_banners').where('storeId', '==', store.id),
      pageSize: limit,
      cursor,
    });

    const banners = page.items
      .filter((b) => !b.isDeleted)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    return NextResponse.json({
      banners,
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
    const requireApproval = settings.requireBannerApproval ?? true;

    const body = (await req.json()) as Record<string, unknown>;
    const bannerId =
      typeof body.id === 'string' && body.id.trim() && !body.id.includes('/')
        ? body.id.trim()
        : `bnr_${store.id.slice(0, 10)}_${Date.now().toString(36)}`;

    const docRef = adminDb.collection('seller_banners').doc(bannerId);
    const existingSnap = await docRef.get();
    if (existingSnap.exists && String(existingSnap.data()?.storeId || '') !== store.id) {
      return NextResponse.json({ error: 'Forbidden banner access.' }, { status: 403 });
    }

    const title = sanitizeSafeText(body.title, 70);
    const offerCopy = sanitizeSafeText(body.offerCopy, 140);
    const promoCode = sanitizeSafeText(body.promoCode, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const badgeText = sanitizeSafeText(body.badgeText, 24);
    if (
      findInlineBase64ImagePath(body.imageUrl, 'imageUrl') ||
      findInlineBase64ImagePath(body.galleryImages, 'galleryImages')
    ) {
      return NextResponse.json(
        { error: INLINE_BASE64_IMAGE_ERROR, code: 'INLINE_BASE64_NOT_ALLOWED' },
        { status: 400 }
      );
    }
    const imageUrl = sanitizeSafeImageUrl(body.imageUrl);
    const galleryImages = Array.isArray(body.galleryImages)
      ? body.galleryImages.map((u) => sanitizeSafeImageUrl(u)).filter(Boolean).slice(0, 4)
      : imageUrl
        ? [imageUrl]
        : [];

    if (!title || title.length < 3) {
      return NextResponse.json({ error: 'Headline must be at least 3 characters.' }, { status: 400 });
    }
    if (!offerCopy || offerCopy.length < 5) {
      return NextResponse.json({ error: 'Offer copy must be at least 5 characters.' }, { status: 400 });
    }
    if (!imageUrl) {
      return NextResponse.json({ error: 'Please upload a valid banner image (WebP/JPG/PNG/AVIF).' }, { status: 400 });
    }

    const startAt = typeof body.startAt === 'string' && body.startAt.trim() ? body.startAt.trim() : null;
    const endAt = typeof body.endAt === 'string' && body.endAt.trim() ? body.endAt.trim() : null;
    const dateError = validateScheduleDates(startAt, endAt);
    if (dateError) {
      return NextResponse.json({ error: dateError }, { status: 400 });
    }

    const placementsRaw = Array.isArray(body.placements) ? body.placements : ['store_hero'];
    const placements = placementsRaw.filter((p): p is SellerBannerPlacement =>
      VALID_PLACEMENTS.includes(p as SellerBannerPlacement)
    );
    if (placements.length === 0) placements.push('store_hero');

    const intent = body.intent === 'submit' ? 'submit' : 'draft';
    const nextStatus: SellerBannerStatus =
      intent === 'draft'
        ? 'DRAFT'
        : requireApproval
          ? 'PENDING_REVIEW'
          : 'APPROVED';

    const nowIso = new Date().toISOString();
    const existingData = existingSnap.exists ? existingSnap.data()! : null;
    const [titleKn, offerCopyKn, badgeTextKn] = await Promise.all([
      autoTranslateToKannada(title),
      autoTranslateToKannada(offerCopy),
      badgeText ? autoTranslateToKannada(badgeText) : Promise.resolve(''),
    ]);
    const bannerPayload: SellerOfferBanner = {
      id: bannerId,
      storeId: store.id,
      ownerUid: identity.uid,
      cityId: String(store.cityId || '').toLowerCase(),
      storeNameEn: String(store.name?.en || store.id),
      title,
      ...(titleKn ? { titleKn } : {}),
      offerCopy,
      ...(offerCopyKn ? { offerCopyKn } : {}),
      ...(badgeText ? { badgeText } : {}),
      ...(badgeTextKn ? { badgeTextKn } : {}),
      imageUrl,
      galleryImages,
      destination: normalizeDestination(body.destination),
      ...(promoCode ? { promoCode } : {}),
      placements,
      status: nextStatus,
      isPaused: false,
      startAt,
      endAt,
      priority: Number.isFinite(Number(body.priority)) ? Math.min(100, Math.max(0, Number(body.priority))) : 10,
      impressions: Number(existingData?.impressions || 0),
      clicks: Number(existingData?.clicks || 0),
      createdAt: String(existingData?.createdAt || nowIso),
      updatedAt: nowIso,
      ...(intent === 'submit' ? { submittedAt: nowIso } : {}),
      ...(nextStatus === 'APPROVED' ? { approvedAt: nowIso } : {}),
    };

    await docRef.set(bannerPayload, { merge: true });
    await adminDb.collection('store_audit_logs').add({
      storeId: store.id,
      actorUid: identity.uid,
      actorRole: identity.role,
      action: intent === 'submit' ? 'BANNER_SUBMITTED' : 'BANNER_SAVED_DRAFT',
      bannerId,
      status: nextStatus,
      createdAt: nowIso,
    });

    revalidateCacheTags([
      CACHE_TAGS_P4.SELLER_BANNERS,
      storeBannersTag(store.id),
      CACHE_TAGS.STORES,
      cityCatalogTag(bannerPayload.cityId),
    ]);

    return NextResponse.json({
      banner: bannerPayload,
      message:
        nextStatus === 'PENDING_REVIEW'
          ? 'Offer banner submitted for Admin review.'
          : nextStatus === 'APPROVED'
            ? 'Offer banner is live immediately.'
            : 'Offer banner saved as draft.',
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { identity, store } = await getOwnerStore(req);
    const settings = await getPlatformSettings();
    const requireApproval = settings.requireBannerApproval ?? true;

    const body = (await req.json()) as {
      bannerId?: string;
      action?: 'SUBMIT' | 'PAUSE' | 'RESUME' | 'ARCHIVE';
    };
    const bannerId = typeof body.bannerId === 'string' ? body.bannerId.trim() : '';
    if (!bannerId || bannerId.includes('/')) {
      return NextResponse.json({ error: 'Invalid banner ID.' }, { status: 400 });
    }

    const ref = adminDb.collection('seller_banners').doc(bannerId);
    const snap = await ref.get();
    if (!snap.exists || String(snap.data()?.storeId || '') !== store.id) {
      return NextResponse.json({ error: 'Offer banner not found.' }, { status: 404 });
    }

    const current = snap.data() as SellerOfferBanner;
    const nowIso = new Date().toISOString();
    const update: Record<string, unknown> = { updatedAt: nowIso };

    if (body.action === 'SUBMIT') {
      update.status = requireApproval ? 'PENDING_REVIEW' : 'APPROVED';
      update.submittedAt = nowIso;
      update.isPaused = false;
      if (!requireApproval) update.approvedAt = nowIso;
    } else if (body.action === 'PAUSE') {
      update.isPaused = true;
    } else if (body.action === 'RESUME') {
      if (current.status !== 'APPROVED') {
        return NextResponse.json({ error: 'Only approved banners can be resumed.' }, { status: 400 });
      }
      update.isPaused = false;
    } else if (body.action === 'ARCHIVE') {
      update.status = 'ARCHIVED';
      update.isPaused = true;
      update.isDeleted = true;
      update.deletedAt = nowIso;
    } else {
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }

    await ref.update(update);
    await adminDb.collection('store_audit_logs').add({
      storeId: store.id,
      actorUid: identity.uid,
      actorRole: identity.role,
      action: `BANNER_${body.action}`,
      bannerId,
      createdAt: nowIso,
    });

    const targetCityId = String(current.cityId || store.cityId || '').trim();
    revalidateCacheTags([
      CACHE_TAGS_P4.SELLER_BANNERS,
      storeBannersTag(store.id),
      CACHE_TAGS.STORES,
      ...(targetCityId ? [cityCatalogTag(targetCityId)] : []),
    ]);

    return NextResponse.json({ ok: true, bannerId, ...update });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { identity, store } = await getOwnerStore(req);
    const bannerId = (req.nextUrl.searchParams.get('id') || '').trim();
    if (!bannerId || bannerId.includes('/')) {
      return NextResponse.json({ error: 'Invalid banner ID.' }, { status: 400 });
    }
    const ref = adminDb.collection('seller_banners').doc(bannerId);
    const snap = await ref.get();
    if (!snap.exists || String(snap.data()?.storeId || '') !== store.id) {
      return NextResponse.json({ error: 'Offer banner not found.' }, { status: 404 });
    }
    const current = snap.data() as SellerOfferBanner;
    await ref.delete();
    await adminDb.collection('store_audit_logs').add({
      storeId: store.id,
      actorUid: identity.uid,
      actorRole: identity.role,
      action: 'BANNER_DELETED',
      bannerId,
      createdAt: new Date().toISOString(),
    });
    revalidateCacheTags([
      CACHE_TAGS_P4.SELLER_BANNERS,
      storeBannersTag(store.id),
      CACHE_TAGS.STORES,
      ...(current.cityId ? [cityCatalogTag(current.cityId)] : []),
    ]);
    return NextResponse.json({ ok: true, deletedId: bannerId });
  } catch (error) {
    return failure(error);
  }
}
