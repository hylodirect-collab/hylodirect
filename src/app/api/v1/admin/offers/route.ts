import { NextRequest, NextResponse } from 'next/server';
import { ensureBilingualKn } from '@/lib/i18n/autoTranslateKn';
import type { AdminSubRole, AuditAction, OfferStatus, PromotionalOffer } from '@/types/promotional-offers';
import {
  canCreateAudience,
  canEditAudience,
  getPromoPermissions,
  resolveAdminSubRole,
} from '@/lib/auth/promo-rbac';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { softDeleteEntity } from '@/lib/trash/soft-delete.server';

const OFFER_FIELDS = new Set([
  'campaignName',
  'audience',
  'placements',
  'priority',
  'displayOrder',
  'isFallback',
  'offerType',
  'themeColor',
  'copy',
  'cta',
  'media',
  'coupon',
  'targeting',
  'schedule',
]);
const OFFER_INPUT_FIELDS = new Set([...OFFER_FIELDS, 'status', 'approvedBy']);
const CREATIVE_FIELDS = new Set(['copy', 'media', 'themeColor', 'cta']);
const SCHEDULE_FIELDS = new Set([
  'placements',
  'priority',
  'displayOrder',
  'isFallback',
  'targeting',
  'schedule',
]);
const VALID_STATUSES: OfferStatus[] = [
  'draft',
  'pending_approval',
  'scheduled',
  'live',
  'paused',
  'expired',
  'archived',
];

type AdminContext = {
  uid: string;
  email: string;
  subRole: AdminSubRole;
};

async function getAdminContext(req: NextRequest): Promise<AdminContext> {
  const identity = await requireApiIdentity(req);
  requireAdminRole(identity);
  const profile = await adminDb.collection('users').doc(identity.uid).get();
  return {
    uid: identity.uid,
    email: identity.email || '',
    subRole: resolveAdminSubRole(
      'admin',
      typeof profile.get('adminRole') === 'string' ? profile.get('adminRole') : null
    ),
  };
}

function assertCanSetStatus(
  status: OfferStatus,
  action: AuditAction,
  audience: PromotionalOffer['audience'],
  subRole: AdminSubRole,
  isCreate: boolean,
  currentStatus?: OfferStatus
) {
  const permissions = getPromoPermissions(subRole);
  if (isCreate && !canCreateAudience(subRole, audience)) {
    throw new ApiAuthenticationError('You cannot create offers for this audience.', 403, 'FORBIDDEN');
  }
  if (!isCreate && !canEditAudience(subRole, audience)) {
    throw new ApiAuthenticationError('You cannot edit offers for this audience.', 403, 'FORBIDDEN');
  }
  if (action === 'submit_for_approval' && !permissions.canSubmitForApproval) {
    throw new ApiAuthenticationError('You cannot submit offers for approval.', 403, 'FORBIDDEN');
  }
  if (action === 'approve_and_publish' && !permissions.canApproveAndPublish) {
    throw new ApiAuthenticationError('You cannot approve or publish offers.', 403, 'FORBIDDEN');
  }
  if ((action === 'pause' || action === 'resume') && !permissions.canPauseOrResume) {
    throw new ApiAuthenticationError('You cannot pause or resume offers.', 403, 'FORBIDDEN');
  }
  if (action === 'archive' && !permissions.canArchive) {
    throw new ApiAuthenticationError('You cannot archive offers.', 403, 'FORBIDDEN');
  }
  if (action === 'prioritize' && !permissions.canEditScheduleAndTargeting) {
    throw new ApiAuthenticationError('You cannot reprioritize offers.', 403, 'FORBIDDEN');
  }
  if (
    (status === 'live' || status === 'scheduled') &&
    (isCreate ||
      (currentStatus !== status &&
        action !== 'approve_and_publish' &&
        action !== 'resume'))
  ) {
    throw new ApiAuthenticationError('Offer publication requires approval.', 403, 'FORBIDDEN');
  }
}

function getPublicProjection(offer: PromotionalOffer): Record<string, unknown> | null {
  if (offer.status !== 'live' && offer.status !== 'scheduled') return null;
  return {
    campaignId: offer.id,
    audience: offer.audience,
    placements: offer.placements,
    status: offer.status,
    priority: offer.priority,
    displayOrder: offer.displayOrder,
    isFallback: Boolean(offer.isFallback),
    themeColor: offer.themeColor,
    copy: {
      title: offer.copy.title,
      subtitle: offer.copy.subtitle,
      badge: offer.copy.badge,
      ctaLabel: offer.copy.ctaLabel,
    },
    cta: offer.cta,
    media: offer.media,
    couponCode: offer.coupon?.code || null,
    pincodes: offer.targeting?.pincodes || [],
    targetCategoryIds: offer.targeting?.targetCategoryIds || [],
    storeOwnerStatuses: offer.targeting?.storeOwnerStatuses || [],
    dailyImpressionCap: offer.targeting?.dailyImpressionCap || null,
    startAt: offer.schedule.startAt,
    endAt: offer.schedule.endAt,
    updatedAt: new Date().toISOString(),
  };
}

function writeProjection(
  transaction: FirebaseFirestore.Transaction,
  offer: PromotionalOffer
) {
  const ref = adminDb.collection('public_promotional_offers').doc(offer.id);
  const projection = getPublicProjection(offer);
  if (projection) transaction.set(ref, projection, { merge: true });
  else transaction.delete(ref);
}

function buildAuditEntry(
  offer: PromotionalOffer,
  action: AuditAction,
  context: AdminContext,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
) {
  return {
    offerId: offer.id,
    campaignName: offer.campaignName,
    action,
    actorUid: context.uid,
    actorEmail: context.email,
    actorRole: context.subRole,
    before,
    after,
    timestamp: new Date().toISOString(),
  };
}

function errorResponse(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[admin/offers] Request failed:', error);
  return NextResponse.json({ error: 'Could not complete the offer operation.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const context = await getAdminContext(req);
    const permissions = getPromoPermissions(context.subRole);
    if (!permissions.canViewOffers) {
      throw new ApiAuthenticationError('You cannot view promotional offers.', 403, 'FORBIDDEN');
    }

    const [offersSnapshot, statsSnapshot, auditSnapshot] = await Promise.all([
      adminDb.collection('promotional_offers').limit(50).get(),
      permissions.canViewAnalytics
        ? adminDb.collection('promotional_offer_stats').limit(50).get()
        : Promise.resolve(null),
      permissions.canViewAuditLog
        ? adminDb.collection('promotional_offer_audit_logs').limit(50).get()
        : Promise.resolve(null),
    ]);

    const offers = offersSnapshot.docs
      .filter((offer) => offer.get('isDeleted') !== true)
      .map((offer) => ({ id: offer.id, ...offer.data() }) as Record<string, unknown>)
      .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
    const stats = statsSnapshot?.docs.map((stat) => stat.data()) || [];
    const auditLogs =
      auditSnapshot?.docs
        .map((log) => ({ id: log.id, ...log.data() }) as Record<string, unknown>)
        .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || ''))) || [];

    return NextResponse.json({ subRole: context.subRole, offers, stats, auditLogs });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const context = await getAdminContext(req);
    const body = (await req.json()) as {
      action?: 'create' | 'duplicate';
      offer?: Record<string, unknown>;
      targetStatus?: OfferStatus;
      sourceOfferId?: string;
    };
    const action = body.action || 'create';
    const now = new Date().toISOString();
    const offerRef = adminDb.collection('promotional_offers').doc();
    let offerData: Record<string, unknown>;
    let auditAction: AuditAction;
    let sourceOffer: PromotionalOffer | null = null;

    if (action === 'duplicate') {
      if (!body.sourceOfferId || body.sourceOfferId.includes('/')) {
        return NextResponse.json({ error: 'A valid source offer is required.' }, { status: 400 });
      }
      const sourceSnapshot = await adminDb.collection('promotional_offers').doc(body.sourceOfferId).get();
      if (!sourceSnapshot.exists) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 });
      sourceOffer = { id: sourceSnapshot.id, ...sourceSnapshot.data() } as PromotionalOffer;
      assertCanSetStatus('draft', 'duplicate', sourceOffer.audience, context.subRole, true);
      const sourceData: Record<string, unknown> = { ...sourceOffer };
      delete sourceData.id;
      delete sourceData.approvedBy;
      offerData = {
        ...sourceData,
        campaignName: `${sourceOffer.campaignName} (Copy)`,
        status: 'draft',
        coupon: { ...sourceOffer.coupon, redemptionCount: 0 },
      };
      auditAction = 'duplicate';
    } else {
      if (action !== 'create' || !body.offer || typeof body.offer !== 'object') {
        return NextResponse.json({ error: 'A valid offer is required.' }, { status: 400 });
      }
      const audience = body.offer.audience;
      const targetStatus = body.targetStatus || 'draft';
      if (
        (audience !== 'customer' && audience !== 'store_owner' && audience !== 'both') ||
        !VALID_STATUSES.includes(targetStatus)
      ) {
        return NextResponse.json({ error: 'Invalid offer audience or status.' }, { status: 400 });
      }
      assertCanSetStatus(
        targetStatus,
        targetStatus === 'pending_approval'
          ? 'submit_for_approval'
          : targetStatus === 'live' || targetStatus === 'scheduled'
          ? 'approve_and_publish'
          : 'create',
        audience,
        context.subRole,
        true
      );
      const cleanOfferData = Object.fromEntries(
        Object.entries(body.offer).filter(([key]) => OFFER_FIELDS.has(key))
      );
      if (Object.keys(body.offer).some((key) => !OFFER_INPUT_FIELDS.has(key))) {
        return NextResponse.json({ error: 'The offer contains unsupported fields.' }, { status: 400 });
      }
      if (cleanOfferData.copy && typeof cleanOfferData.copy === 'object') {
        const c = cleanOfferData.copy as Record<string, { en?: string; kn?: string } | undefined>;
        const [title, subtitle, badge, ctaLabel] = await Promise.all([
          ensureBilingualKn(c.title),
          ensureBilingualKn(c.subtitle),
          ensureBilingualKn(c.badge),
          ensureBilingualKn(c.ctaLabel),
        ]);
        cleanOfferData.copy = {
          ...c,
          title,
          subtitle,
          badge,
          ctaLabel,
        };
      }
      offerData = {
        ...cleanOfferData,
        status: targetStatus,
        createdBy: context.email,
        updatedBy: context.email,
        ...(targetStatus === 'live' || targetStatus === 'scheduled'
          ? { approvedBy: context.email }
          : {}),
      };
      auditAction =
        targetStatus === 'live' || targetStatus === 'scheduled'
          ? 'approve_and_publish'
          : targetStatus === 'pending_approval'
          ? 'submit_for_approval'
          : 'create';
    }

    const created = {
      ...offerData,
      id: offerRef.id,
      createdAt: sourceOffer?.createdAt || now,
      updatedAt: now,
      updatedBy: context.email,
    } as PromotionalOffer;
    const auditRef = adminDb.collection('promotional_offer_audit_logs').doc();
    await adminDb.runTransaction(async (transaction) => {
      transaction.create(offerRef, created);
      writeProjection(transaction, created);
      transaction.create(
        auditRef,
        buildAuditEntry(
          created,
          auditAction,
          context,
          sourceOffer ? { sourceOfferId: sourceOffer.id } : null,
          { status: created.status }
        )
      );
    });

    revalidateCacheTags([CACHE_TAGS.CITY_CATALOG, CACHE_TAGS.ADMIN_OVERVIEW, 'public_offers']);
    return NextResponse.json({ offer: created }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const context = await getAdminContext(req);
    const body = (await req.json()) as {
      offerId?: string;
      offer?: Record<string, unknown>;
      targetStatus?: OfferStatus;
      action?: AuditAction;
    };
    if (!body.offerId || body.offerId.includes('/')) {
      return NextResponse.json({ error: 'A valid offer ID is required.' }, { status: 400 });
    }

    const offerRef = adminDb.collection('promotional_offers').doc(body.offerId);
    const auditRef = adminDb.collection('promotional_offer_audit_logs').doc();
    let translatedCopy: Record<string, unknown> | undefined;
    if (body.offer?.copy && typeof body.offer.copy === 'object') {
      const c = body.offer.copy as Record<string, { en?: string; kn?: string } | undefined>;
      const [title, subtitle, badge, ctaLabel] = await Promise.all([
        ensureBilingualKn(c.title),
        ensureBilingualKn(c.subtitle),
        ensureBilingualKn(c.badge),
        ensureBilingualKn(c.ctaLabel),
      ]);
      translatedCopy = { ...c, title, subtitle, badge, ctaLabel };
    }
    const patchOfferInput =
      body.offer && translatedCopy
        ? { ...body.offer, copy: translatedCopy }
        : body.offer;
    let updatedOffer: PromotionalOffer | null = null;
    const action = body.action || 'update';
    await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(offerRef);
      if (!snapshot.exists) throw new ApiAuthenticationError('Offer not found.', 404, 'NOT_FOUND');
      const current = { id: snapshot.id, ...snapshot.data() } as PromotionalOffer;
      const targetStatus = body.targetStatus || current.status;
      if (!VALID_STATUSES.includes(targetStatus)) {
        throw new ApiAuthenticationError('Invalid offer status.', 400, 'INVALID_REQUEST');
      }
      assertCanSetStatus(targetStatus, action, current.audience, context.subRole, false, current.status);

      const changeData: Record<string, unknown> = {};
      if (patchOfferInput) {
        const unknownFields = Object.keys(patchOfferInput).filter((key) => !OFFER_INPUT_FIELDS.has(key));
        if (unknownFields.length > 0) {
          throw new ApiAuthenticationError('The offer contains unsupported fields.', 400, 'INVALID_FIELDS');
        }
        for (const [key, value] of Object.entries(patchOfferInput)) {
          if (
            key !== 'status' &&
            key !== 'approvedBy' &&
            JSON.stringify(value) !==
              JSON.stringify((current as unknown as Record<string, unknown>)[key])
          ) {
            changeData[key] = value;
          }
        }
      }
      if (Object.keys(changeData).some((field) => !CREATIVE_FIELDS.has(field)) &&
          getPromoPermissions(context.subRole).canEditCreativeAndCopyOnly) {
        throw new ApiAuthenticationError('This role can only edit offer copy and creative.', 403, 'FORBIDDEN');
      }
      if (
        Object.keys(changeData).some((field) => SCHEDULE_FIELDS.has(field)) &&
        !getPromoPermissions(context.subRole).canEditScheduleAndTargeting
      ) {
        throw new ApiAuthenticationError('You cannot edit offer schedule or targeting.', 403, 'FORBIDDEN');
      }

      const nextAudience = (changeData.audience || current.audience) as PromotionalOffer['audience'];
      if (
        nextAudience !== 'customer' &&
        nextAudience !== 'store_owner' &&
        nextAudience !== 'both'
      ) {
        throw new ApiAuthenticationError('Invalid offer audience.', 400, 'INVALID_REQUEST');
      }
      if (changeData.audience && !canEditAudience(context.subRole, nextAudience)) {
        throw new ApiAuthenticationError('You cannot change this offer audience.', 403, 'FORBIDDEN');
      }

      const now = new Date().toISOString();
      updatedOffer = {
        ...current,
        ...changeData,
        status: targetStatus,
        updatedBy: context.email,
        updatedAt: now,
        ...(action === 'approve_and_publish' ? { approvedBy: context.email } : {}),
      };
      transaction.update(offerRef, {
        ...changeData,
        status: targetStatus,
        updatedBy: context.email,
        updatedAt: now,
        ...(action === 'approve_and_publish' ? { approvedBy: context.email } : {}),
      });
      writeProjection(transaction, updatedOffer);
      transaction.create(
        auditRef,
        buildAuditEntry(
          updatedOffer,
          action,
          context,
          { status: current.status, title: current.copy?.title?.en },
          { status: updatedOffer.status, title: updatedOffer.copy?.title?.en }
        )
      );
    });

    revalidateCacheTags([CACHE_TAGS.CITY_CATALOG, CACHE_TAGS.ADMIN_OVERVIEW, 'public_offers']);
    return NextResponse.json({ offer: updatedOffer });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const context = await getAdminContext(req);
    const offerId = req.nextUrl.searchParams.get('id') || '';
    const reason = req.nextUrl.searchParams.get('reason') || '';
    if (!offerId || offerId.includes('/')) {
      return NextResponse.json({ error: 'A valid offer ID is required.' }, { status: 400 });
    }
    const snap = await adminDb.collection('promotional_offers').doc(offerId).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Offer not found.' }, { status: 404 });
    }
    const permissions = getPromoPermissions(context.subRole);
    if (!permissions.canArchive) {
      throw new ApiAuthenticationError('You do not have permission to delete offers.', 403, 'FORBIDDEN');
    }
    const res = await softDeleteEntity({
      collectionName: 'promotional_offers',
      entityId: offerId,
      actorUid: context.uid,
      actorEmail: context.email,
      reason: reason || 'Deleted promotional offer via Admin Offers Console',
    });
    await adminDb.collection('public_promotional_offers').doc(offerId).delete().catch(() => undefined);
    revalidateCacheTags([CACHE_TAGS.CITY_CATALOG, CACHE_TAGS.ADMIN_OVERVIEW, 'public_offers']);
    return NextResponse.json({ ok: true, softDeleted: true, ...res });
  } catch (error) {
    return errorResponse(error);
  }
}
