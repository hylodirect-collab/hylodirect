import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  deriveStoreApprovalStatus,
  getPlatformSettings,
  pushUserNotification,
} from '@/lib/platform/settings.server';

function sanitizeStoreForSeller(id: string, data: Record<string, unknown> | undefined) {
  if (!data) return null;
  const copy = { ...data };
  delete copy.internalReviewNotes;
  if (Array.isArray(copy.approvalHistory)) {
    copy.approvalHistory = copy.approvalHistory.map((h) => {
      if (typeof h !== 'object' || !h) return h;
      const sanitized = { ...(h as Record<string, unknown>) };
      delete sanitized.internalNote;
      return sanitized;
    });
  }
  return { id, ...copy };
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const [storeSnap, itemsSnap, settings] = await Promise.all([
      adminDb.collection('stores').doc(identity.uid).get(),
      adminDb.collection('store_items').where('storeId', '==', identity.uid).get(),
      getPlatformSettings(),
    ]);

    const storeData = storeSnap.exists ? storeSnap.data()! : null;
    const approvalStatus = deriveStoreApprovalStatus(storeData);
    const minProductsRequired =
      ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(approvalStatus) &&
      typeof storeData?.requiredProductsSnapshot === 'number'
        ? storeData.requiredProductsSnapshot
        : settings.minProductsBeforeSubmission;

    const items = itemsSnap.docs.map((d) => d.data());
    const productsCount = items.length;
    const withImagesCount = items.filter(
      (i) => Boolean(i.imageUrl) || (Array.isArray(i.images) && i.images.length > 0)
    ).length;
    const draftCount = items.filter((i) => i.status === 'DRAFT').length;
    const pendingCount = items.filter((i) => i.status === 'PENDING_APPROVAL').length;
    const approvedCount = items.filter((i) => !i.status || i.status === 'APPROVED').length;
    const changesRequestedCount = items.filter(
      (i) => i.status === 'CHANGES_REQUESTED' || i.status === 'REJECTED'
    ).length;
    const outOfStockCount = items.filter(
      (i) => i.isAvailable === false || (typeof i.stockQty === 'number' && i.stockQty <= 0)
    ).length;

    const storeProfileComplete = Boolean(
      storeData &&
        storeData.name?.en &&
        storeData.phone &&
        storeData.upiId &&
        storeData.cityId &&
        Array.isArray(storeData.pincodes) &&
        storeData.pincodes.length > 0 &&
        (!settings.requireStoreLogoAndBanner || (storeData.logoUrl && storeData.bannerUrl)) &&
        (!settings.requireBankDetails || storeData.bankDetails?.ifsc)
    );

    const submittableStatuses = new Set([
      'DRAFT',
      'ONBOARDING_IN_PROGRESS',
      'READY_FOR_SUBMISSION',
      'CHANGES_REQUESTED',
      'REJECTED',
    ]);
    const canSubmit =
      storeProfileComplete &&
      productsCount >= minProductsRequired &&
      submittableStatuses.has(approvalStatus);

    return NextResponse.json({
      store: sanitizeStoreForSeller(identity.uid, storeData || undefined),
      approvalStatus,
      minProductsRequired,
      configuredMinProducts: settings.minProductsBeforeSubmission,
      requireStoreLogoAndBanner: settings.requireStoreLogoAndBanner,
      requireBankDetails: settings.requireBankDetails,
      storeProfileComplete,
      productsCount,
      withImagesCount,
      draftCount,
      pendingCount,
      approvedCount,
      changesRequestedCount,
      outOfStockCount,
      canSubmit,
      nextAction: !storeProfileComplete
        ? 'COMPLETE_STORE_PROFILE'
        : productsCount < minProductsRequired
          ? 'ADD_PRODUCTS'
          : canSubmit
            ? 'SUBMIT_FOR_APPROVAL'
            : approvalStatus === 'SUBMITTED' || approvalStatus === 'UNDER_REVIEW'
              ? 'AWAITING_ADMIN_REVIEW'
              : 'OPERATE_STORE',
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[vendor/onboarding/progress GET] error:', error);
    return NextResponse.json({ error: 'Could not load onboarding progress.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const [storeSnap, itemsSnap, settings] = await Promise.all([
      adminDb.collection('stores').doc(identity.uid).get(),
      adminDb.collection('store_items').where('storeId', '==', identity.uid).get(),
      getPlatformSettings(),
    ]);

    if (!storeSnap.exists) {
      return NextResponse.json(
        { error: 'Please complete your store profile before submitting.' },
        { status: 400 }
      );
    }

    const storeData = storeSnap.data()!;
    const currentStatus = deriveStoreApprovalStatus(storeData);
    if (currentStatus === 'SUBMITTED' || currentStatus === 'UNDER_REVIEW') {
      return NextResponse.json({
        ok: true,
        alreadySubmitted: true,
        submissionRef: storeData.submissionRef || `HYLO-${identity.uid.slice(0, 6).toUpperCase()}`,
        approvalStatus: currentStatus,
      });
    }

    if (currentStatus === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'Suspended stores cannot submit applications directly. Contact support.' },
        { status: 403 }
      );
    }

    const requiredMin =
      typeof storeData.requiredProductsSnapshot === 'number' &&
      (currentStatus === 'CHANGES_REQUESTED' || currentStatus === 'REJECTED')
        ? Math.min(storeData.requiredProductsSnapshot, settings.minProductsBeforeSubmission)
        : settings.minProductsBeforeSubmission;

    if (itemsSnap.size < requiredMin) {
      return NextResponse.json(
        {
          error: `Add at least ${requiredMin} products (${itemsSnap.size}/${requiredMin} added) before submitting your store for Admin approval.`,
          code: 'MIN_PRODUCTS_NOT_MET',
        },
        { status: 400 }
      );
    }

    if (settings.requireStoreLogoAndBanner && (!storeData.logoUrl || !storeData.bannerUrl)) {
      return NextResponse.json(
        { error: 'Store logo and banner are required by platform settings before submission.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const submissionRef =
      typeof storeData.submissionRef === 'string' && storeData.submissionRef
        ? storeData.submissionRef
        : `HYLO-STR-${nowIso.slice(0, 4)}-${identity.uid.slice(0, 6).toUpperCase()}`;

    const prevHistory = Array.isArray(storeData.approvalHistory) ? storeData.approvalHistory : [];
    const batch = adminDb.batch();
    batch.update(storeSnap.ref, {
      approvalStatus: 'SUBMITTED',
      isApproved: false,
      submissionRef,
      submittedAt: nowIso,
      requiredProductsSnapshot: requiredMin,
      updatedAt: nowIso,
      approvalHistory: [
        ...prevHistory,
        {
          status: 'SUBMITTED',
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          note: `Submitted with ${itemsSnap.size} products.`,
          at: nowIso,
        },
      ],
    });

    const nextItemStatus = settings.requireProductApproval ? 'PENDING_APPROVAL' : 'APPROVED';
    for (const itemDoc of itemsSnap.docs) {
      const st = itemDoc.get('status');
      if (!st || st === 'DRAFT' || st === 'CHANGES_REQUESTED') {
        batch.update(itemDoc.ref, {
          status: nextItemStatus,
          updatedAt: nowIso,
        });
      }
    }

    await batch.commit();

    await pushUserNotification({
      uid: identity.uid,
      title: settings.notificationTemplates.storeSubmittedTitle,
      message: `Application ${submissionRef} (${itemsSnap.size} products) is now in the Admin review queue.`,
      category: 'store_approval',
      referenceId: submissionRef,
      actionHref: '/en/vendor/dashboard',
    });

    return NextResponse.json({
      ok: true,
      approvalStatus: 'SUBMITTED',
      submissionRef,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[vendor/onboarding/progress POST] error:', error);
    return NextResponse.json({ error: 'Could not submit store application.' }, { status: 500 });
  }
}
