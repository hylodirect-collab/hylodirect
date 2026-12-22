import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { notifyAdminsStoreEvent } from '@/lib/notifications/admin-alerts.server';
import { FieldPath } from 'firebase-admin/firestore';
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

    const itemsQuery = adminDb
      .collection('store_items')
      .where('storeId', '==', identity.uid);
    const [storeSnap, counts, settings] = await Promise.all([
      adminDb.collection('stores').doc(identity.uid).get(),
      Promise.all([
        itemsQuery.count().get(),
        itemsQuery.where('status', '==', 'DRAFT').count().get(),
        itemsQuery.where('status', '==', 'PENDING_APPROVAL').count().get(),
        itemsQuery
          .where('status', 'in', ['CHANGES_REQUESTED', 'REJECTED'])
          .count()
          .get(),
        itemsQuery.where('stockQty', '==', 0).count().get(),
        itemsQuery.where('imageUrl', '>', '').count().get(),
      ]),
      getPlatformSettings(),
    ]);

    const storeData = storeSnap.exists ? storeSnap.data()! : null;
    const [
      productsCountSnapshot,
      draftCountSnapshot,
      pendingCountSnapshot,
      changesRequestedCountSnapshot,
      zeroStockCountSnapshot,
      withImagesCountSnapshot,
    ] = counts;
    const approvalStatus = deriveStoreApprovalStatus(storeData);
    const minProductsRequired =
      ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(approvalStatus) &&
      typeof storeData?.requiredProductsSnapshot === 'number'
        ? storeData.requiredProductsSnapshot
        : settings.minProductsBeforeSubmission;

    const productsCount = productsCountSnapshot.data().count;
    const draftCount = draftCountSnapshot.data().count;
    const pendingCount = pendingCountSnapshot.data().count;
    const changesRequestedCount = changesRequestedCountSnapshot.data().count;
    const approvedCount = Math.max(
      0,
      productsCount - draftCount - pendingCount - changesRequestedCount
    );
    const outOfStockCount = zeroStockCountSnapshot.data().count;
    const withImagesCount = withImagesCountSnapshot.data().count;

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

    const itemsQuery = adminDb
      .collection('store_items')
      .where('storeId', '==', identity.uid);
    const [storeSnap, itemsCountSnapshot, settings] = await Promise.all([
      adminDb.collection('stores').doc(identity.uid).get(),
      itemsQuery.count().get(),
      getPlatformSettings(),
    ]);
    const productCount = itemsCountSnapshot.data().count;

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

    if (productCount < requiredMin) {
      return NextResponse.json(
        {
          error: `Add at least ${requiredMin} products (${productCount}/${requiredMin} added) before submitting your store for Admin approval.`,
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

    const nextItemStatus = settings.requireProductApproval ? 'PENDING_APPROVAL' : 'APPROVED';
    const itemPageSize = 300;
    let itemCursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
    while (true) {
      let itemPageQuery = itemsQuery
        .orderBy(FieldPath.documentId())
        .limit(itemPageSize);
      if (itemCursor) itemPageQuery = itemPageQuery.startAfter(itemCursor);
      const itemPage = await itemPageQuery.get();
      if (itemPage.empty) break;

      const itemBatch = adminDb.batch();
      let updatedItems = 0;
      for (const itemDoc of itemPage.docs) {
        const status = itemDoc.get('status');
        if (!status || status === 'DRAFT' || status === 'CHANGES_REQUESTED') {
          itemBatch.update(itemDoc.ref, {
            status: nextItemStatus,
            updatedAt: nowIso,
          });
          updatedItems += 1;
        }
      }
      if (updatedItems > 0) await itemBatch.commit();

      itemCursor = itemPage.docs[itemPage.docs.length - 1];
      if (itemPage.size < itemPageSize) break;
    }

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
          note: `Submitted with ${productCount} products.`,
          at: nowIso,
        },
      ],
    });

    await batch.commit();

    const storeDisplayName = String(storeData.name?.en || storeData.name?.kn || 'A seller store').trim();

    await Promise.allSettled([
      pushUserNotification({
        uid: identity.uid,
        title: settings.notificationTemplates.storeSubmittedTitle,
        message: `Application ${submissionRef} (${productCount} products) is now in the Admin review queue.`,
        category: 'store_approval',
        referenceId: submissionRef,
        actionHref: '/en/vendor/dashboard',
      }),
      notifyAdminsStoreEvent({
        storeId: identity.uid,
        kind: 'new_store_submitted',
        title: 'New store submitted for review',
        message: `${storeDisplayName} submitted ${productCount} products (${submissionRef}) for approval.`,
        actionHref: '/en/admin?tab=stores&filter=NEEDS_REVIEW',
      }),
    ]);

    revalidateCacheTags([
      CACHE_TAGS.STORES,
      CACHE_TAGS.ADMIN_OVERVIEW,
      CACHE_TAGS.CITY_CATALOG,
      storeTag(identity.uid),
      cityCatalogTag(String(storeData.cityId || 'shiggaon')),
    ]);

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
