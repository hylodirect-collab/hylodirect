import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  getCachedAdminStoresSummary,
  queryCollectionCursorPage,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import {
  bumpPublicConfigVersion,
  deriveStoreApprovalStatus,
  getPlatformSettings,
  pushUserNotification,
} from '@/lib/platform/settings.server';
import { sanitizeSafeText } from '@/lib/store/theme-guardrails';
import { STORE_VERTICALS } from '@/lib/store/verticals';
import type { StoreApprovalStatus } from '@/types/platform';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const storeIdParam = req.nextUrl.searchParams.get('storeId')?.trim() || '';
    const itemCursor = req.nextUrl.searchParams.get('itemCursor')?.trim() || null;
    const itemLimit = clampPageSize(req.nextUrl.searchParams.get('limit'), 50, 20, 50);

    if (storeIdParam && !storeIdParam.includes('/')) {
      const [storeSnap, itemsPage, settings] = await Promise.all([
        adminDb.collection('stores').doc(storeIdParam).get(),
        queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
          collectionName: 'store_items',
          baseQuery: adminDb.collection('store_items').where('storeId', '==', storeIdParam),
          pageSize: itemLimit,
          cursor: itemCursor,
        }),
        getPlatformSettings(),
      ]);

      if (!storeSnap.exists) {
        return NextResponse.json({ stores: [], minProductsBeforeSubmission: settings.minProductsBeforeSubmission });
      }
      const data = storeSnap.data()!;
      const ownerUid = String(data.ownerUid || storeSnap.id);
      const ownerSnap = ownerUid && !ownerUid.includes('/') ? await adminDb.collection('users').doc(ownerUid).get() : null;
      const approvalStatus = deriveStoreApprovalStatus(data);
      const activeItems = itemsPage.items.filter((i) => i.isDeleted !== true);
      const stats = activeItems.reduce(
        (acc, it) => {
          acc.total++;
          const st = String(it.status || 'APPROVED');
          if (st === 'PENDING_APPROVAL') acc.pending++;
          else if (st === 'REJECTED' || st === 'CHANGES_REQUESTED') acc.rejected++;
          else if (st === 'APPROVED') acc.approved++;
          if (it.isSellerCreated) acc.customSkus++;
          return acc;
        },
        { total: 0, pending: 0, approved: 0, rejected: 0, customSkus: 0 }
      );

      return NextResponse.json({
        stores: [
          {
            id: storeSnap.id,
            ...data,
            approvalStatus,
            ownerName: String(ownerSnap?.get('displayName') || ownerSnap?.get('name') || data.ownerName || ''),
            ownerEmail: String(data.ownerEmail || ownerSnap?.get('email') || ''),
            productStats: stats,
            storeItems: activeItems,
            nextItemCursor: itemsPage.nextCursor,
            hasMoreItems: itemsPage.hasMore,
          },
        ],
        minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
      });
    }

    const summary = await getCachedAdminStoresSummary();
    const stores = [...summary.stores].sort((a, b) => {
      const rank = (s: StoreApprovalStatus) =>
        s === 'SUBMITTED' ? 0 : s === 'UNDER_REVIEW' ? 1 : s === 'CHANGES_REQUESTED' ? 2 : 3;
      return rank(a.approvalStatus) - rank(b.approvalStatus);
    });

    return NextResponse.json({
      stores,
      minProductsBeforeSubmission: summary.minProductsBeforeSubmission,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/stores GET] error:', error);
    return NextResponse.json({ error: 'Could not load store applications.' }, { status: 500 });
  }
}

type StoreAction =
  | 'UNDER_REVIEW'
  | 'APPROVE'
  | 'REQUEST_CHANGES'
  | 'REJECT'
  | 'SUSPEND'
  | 'REACTIVATE'
  | 'EDIT_STORE';

interface EditStorePayload {
  nameEn?: string;
  nameKn?: string;
  ownerEmail?: string;
  phone?: string;
  storeCategory?: string;
  addressLine?: string;
  pincodes?: string[];
  hasOwnDelivery?: boolean;
  deliveryFee?: number;
  freeDeliveryMinCart?: number;
  minOrderValue?: number;
  pickupPrepMinutes?: number;
  selfPickupEnabled?: boolean;
  upiId?: string;
  registrationType?: 'gst_registered' | 'non_gst';
  gstinMasked?: string;
  legalOrRegisteredName?: string;
  manualOverrideMode?: 'auto' | 'open' | 'closed';
  closedNote?: string;
}

const ACTION_TO_STATUS: Record<Exclude<StoreAction, 'EDIT_STORE'>, StoreApprovalStatus> = {
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVE: 'APPROVED',
  REQUEST_CHANGES: 'CHANGES_REQUESTED',
  REJECT: 'REJECTED',
  SUSPEND: 'SUSPENDED',
  REACTIVATE: 'APPROVED',
};

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canApproveStores',
      'Only Store Ops Admin, Approver, or Super Admin can approve or update stores.'
    );

    const body = (await req.json()) as {
      storeIds?: string[];
      storeId?: string;
      action?: StoreAction;
      feedback?: string;
      internalNote?: string;
      approvePendingProducts?: boolean;
      expectedUpdatedAt?: string;
      expectedStatus?: StoreApprovalStatus;
      editData?: EditStorePayload;
    };

    const action = body.action;
    if (action === 'EDIT_STORE') {
      const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
      if (!storeId || storeId.includes('/')) {
        return NextResponse.json({ error: 'Valid storeId is required.' }, { status: 400 });
      }
      const ed = body.editData || {};
      const nameEn = sanitizeSafeText(ed.nameEn, 80);
      if (!nameEn) {
        return NextResponse.json({ error: 'English store name is required.' }, { status: 400 });
      }
      const nameKn = sanitizeSafeText(ed.nameKn, 80) || nameEn;
      const phone = sanitizeSafeText(ed.phone, 24);
      const ownerEmail = sanitizeSafeText(ed.ownerEmail, 120);
      const upiId = sanitizeSafeText(ed.upiId, 80);
      if (upiId && !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(upiId)) {
        return NextResponse.json({ error: 'Enter a valid UPI ID (e.g. store@okaxis).' }, { status: 400 });
      }

      const rawVertical = typeof ed.storeCategory === 'string' ? ed.storeCategory.trim() : '';
      const validVertical = STORE_VERTICALS.some((v) => v.id === rawVertical && v.id !== 'all')
        ? rawVertical
        : sanitizeSafeText(rawVertical, 48);
      const addressLine = sanitizeSafeText(ed.addressLine, 180);
      const pincodes = Array.isArray(ed.pincodes)
        ? ed.pincodes
            .map((p) => sanitizeSafeText(p, 10))
            .filter((p) => /^\d{6}$/.test(p))
            .slice(0, 10)
        : undefined;

      const deliveryFee = Math.max(0, Math.min(500, Number(ed.deliveryFee ?? 0)));
      const freeDeliveryMinCart = Math.max(0, Math.min(10000, Number(ed.freeDeliveryMinCart ?? 0)));
      const minOrderValue = Math.max(0, Math.min(5000, Number(ed.minOrderValue ?? 0)));
      const pickupPrepMinutes = Math.max(5, Math.min(120, Math.round(Number(ed.pickupPrepMinutes ?? 15))));
      const closedNote = sanitizeSafeText(ed.closedNote, 120);
      const nowIso = new Date().toISOString();

      const storeRef = adminDb.collection('stores').doc(storeId);
      const txResult = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(storeRef);
        if (!snap.exists) return null;
        const current = snap.data()!;
        const cityId = String(current.cityId || 'shiggaon').trim().toLowerCase() || 'shiggaon';
        const overrideMode = ed.manualOverrideMode;
        const nextManualOverride =
          overrideMode === 'open' || overrideMode === 'closed'
            ? {
                mode: overrideMode,
                autoResumeNextOpen: overrideMode === 'closed',
                updatedAt: nowIso,
                reason: closedNote || `Set to ${overrideMode} by Admin`,
              }
            : overrideMode === 'auto'
              ? null
              : current.manualOverride ?? null;

        const currentPlace =
          current.place && typeof current.place === 'object'
            ? (current.place as Record<string, unknown>)
            : {};
        const currentKyc =
          current.kycSummary && typeof current.kycSummary === 'object'
            ? (current.kycSummary as Record<string, unknown>)
            : {};

        const patch: Record<string, unknown> = {
          name: { en: nameEn, kn: nameKn },
          ownerEmail,
          phone,
          upiId,
          storeCategory: validVertical,
          hasOwnDelivery:
            typeof ed.hasOwnDelivery === 'boolean' ? ed.hasOwnDelivery : Boolean(current.hasOwnDelivery),
          deliveryFee: Number.isFinite(deliveryFee) ? deliveryFee : Number(current.deliveryFee ?? 0),
          freeDeliveryMinCart: Number.isFinite(freeDeliveryMinCart)
            ? freeDeliveryMinCart
            : Number(current.freeDeliveryMinCart ?? 0),
          minOrderValue: Number.isFinite(minOrderValue)
            ? minOrderValue
            : Number(current.minOrderValue ?? 0),
          pickupPrepMinutes: Number.isFinite(pickupPrepMinutes)
            ? pickupPrepMinutes
            : Number(current.pickupPrepMinutes ?? 15),
          selfPickupEnabled:
            typeof ed.selfPickupEnabled === 'boolean'
              ? ed.selfPickupEnabled
              : current.selfPickupEnabled !== false,
          place: {
            ...currentPlace,
            addressLine,
          },
          manualOverride: nextManualOverride,
          closedNote,
          ...(overrideMode === 'open'
            ? { isOpen: true }
            : overrideMode === 'closed'
              ? { isOpen: false }
              : {}),
          kycSummary: {
            ...currentKyc,
            ...(ed.registrationType ? { registrationType: ed.registrationType } : {}),
            ...(typeof ed.gstinMasked === 'string'
              ? { gstinMasked: sanitizeSafeText(ed.gstinMasked, 24) }
              : {}),
            ...(typeof ed.legalOrRegisteredName === 'string'
              ? { legalOrRegisteredName: sanitizeSafeText(ed.legalOrRegisteredName, 100) }
              : {}),
          },
          updatedAt: nowIso,
        };
        if (pincodes && pincodes.length > 0) {
          patch.pincodes = pincodes;
        }

        tx.set(storeRef, patch, { merge: true });
        tx.set(adminDb.collection('admin_audit_logs').doc(), {
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          module: 'store_management',
          action: 'EDIT_STORE',
          targetId: storeId,
          updatedFields: Object.keys(patch),
          createdAt: nowIso,
        });
        return { cityId, nameEn };
      });

      if (!txResult) {
        return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
      }

      await bumpPublicConfigVersion('admin_edit_store', identity.email || '');
      revalidateCacheTags([
        CACHE_TAGS.STORES,
        CACHE_TAGS.STORE_ITEMS,
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.ADMIN_OVERVIEW,
        storeTag(storeId),
        cityCatalogTag(txResult.cityId),
      ]);
      try {
        revalidatePath('/en', 'layout');
        revalidatePath('/kn', 'layout');
        revalidatePath(`/en/store/${storeId}`);
        revalidatePath(`/kn/store/${storeId}`);
        revalidatePath(`/api/v1/catalog/${txResult.cityId}`);
        revalidatePath(`/api/v1/stores/${storeId}`);
      } catch {
        // ignore outside request cache context
      }

      return NextResponse.json({
        ok: true,
        storeId,
        action: 'EDIT_STORE',
        nameEn: txResult.nameEn,
      });
    }

    if (!action || !(action in ACTION_TO_STATUS)) {
      return NextResponse.json({ error: 'Provide a valid store review action.' }, { status: 400 });
    }

    const targets = Array.isArray(body.storeIds)
      ? body.storeIds.filter((x): x is string => typeof x === 'string' && Boolean(x) && !x.includes('/'))
      : typeof body.storeId === 'string' && body.storeId && !body.storeId.includes('/')
        ? [body.storeId]
        : [];

    if (targets.length === 0 || targets.length > 50) {
      return NextResponse.json({ error: 'Provide between 1 and 50 stores.' }, { status: 400 });
    }

    const feedback = typeof body.feedback === 'string' ? body.feedback.trim().slice(0, 500) : '';
    const internalNote =
      typeof body.internalNote === 'string' ? body.internalNote.trim().slice(0, 500) : '';
    if ((action === 'REQUEST_CHANGES' || action === 'REJECT') && !feedback) {
      return NextResponse.json(
        { error: 'Please include feedback explaining what the seller needs to update.' },
        { status: 400 }
      );
    }

    const settings = await getPlatformSettings();
    const targetStatus = ACTION_TO_STATUS[action as Exclude<StoreAction, 'EDIT_STORE'>];
    const nowIso = new Date().toISOString();
    const touchedCities = new Set<string>();
    const expectedUpdatedAt =
      targets.length === 1 && typeof body.expectedUpdatedAt === 'string'
        ? body.expectedUpdatedAt.trim()
        : '';
    const expectedStatus =
      targets.length === 1 && typeof body.expectedStatus === 'string'
        ? body.expectedStatus
        : '';
    let updatedCount = 0;
    let skippedAlreadyTarget = 0;

    for (const storeId of targets) {
      const storeRef = adminDb.collection('stores').doc(storeId);
      const txResult = await adminDb.runTransaction(async (tx) => {
        const storeSnap = await tx.get(storeRef);
        if (!storeSnap.exists) return { found: false as const };
        const store = storeSnap.data()!;
        const currentStatus = deriveStoreApprovalStatus(store);
        const currentUpdatedAt = String(store.updatedAt || '');

        if (expectedUpdatedAt && currentUpdatedAt && currentUpdatedAt !== expectedUpdatedAt) {
          throw new ApiAuthenticationError(
            `Store "${String(store.name?.en || storeId)}" was already updated to ${currentStatus.replace(/_/g, ' ')} by ${String(store.reviewedByEmail || 'another admin')}. Refreshing queue.`,
            409,
            'CONFLICT_STORE_ALREADY_UPDATED'
          );
        }
        if (expectedStatus && currentStatus !== expectedStatus) {
          throw new ApiAuthenticationError(
            `Store "${String(store.name?.en || storeId)}" is now ${currentStatus.replace(/_/g, ' ')} (no longer ${expectedStatus.replace(/_/g, ' ')}).`,
            409,
            'CONFLICT_STORE_ALREADY_UPDATED'
          );
        }
        if (currentStatus === targetStatus && !feedback && !internalNote) {
          return { found: true as const, skipped: true as const };
        }

        const ownerUid = String(store.ownerUid || storeId);
        const cityId = String(store.cityId || 'shiggaon');
        const history = Array.isArray(store.approvalHistory) ? store.approvalHistory : [];
        const historyEntry = {
          status: targetStatus,
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          ...(feedback ? { note: feedback } : {}),
          ...(internalNote ? { internalNote } : {}),
          at: nowIso,
        };

        const onboardingRef = adminDb.collection('seller_onboarding').doc(ownerUid);
        const onboardingSnap = await tx.get(onboardingRef);

        const itemDocs =
          (action === 'APPROVE' || action === 'REACTIVATE') && body.approvePendingProducts !== false
            ? await tx.get(adminDb.collection('store_items').where('storeId', '==', storeId))
            : null;

        const pendingChanges =
          store.pendingChanges && typeof store.pendingChanges === 'object'
            ? (store.pendingChanges as Record<string, unknown>)
            : null;
        const hasPendingChanges = store.hasPendingChanges === true && pendingChanges && Object.keys(pendingChanges).length > 0;

        if (action === 'APPROVE' && hasPendingChanges) {
          const appliedChanges = { ...pendingChanges };
          if (appliedChanges.place && typeof appliedChanges.place === 'object') {
            appliedChanges.place = {
              ...(store.place && typeof store.place === 'object' ? store.place : {}),
              ...(appliedChanges.place as Record<string, unknown>),
            };
          }
          tx.update(storeRef, {
            ...appliedChanges,
            pendingChanges: null,
            pendingChangesMeta: null,
            hasPendingChanges: false,
            approvedAt: nowIso,
            reviewedAt: nowIso,
            reviewedByEmail: identity.email || '',
            adminFeedback: '',
            ...(internalNote ? { internalReviewNotes: internalNote } : {}),
            approvalHistory: [...history, historyEntry],
            updatedAt: nowIso,
          });
        } else if (hasPendingChanges && (action === 'REQUEST_CHANGES' || action === 'REJECT')) {
          tx.update(storeRef, {
            pendingChangesMeta: {
              ...(store.pendingChangesMeta && typeof store.pendingChangesMeta === 'object'
                ? (store.pendingChangesMeta as Record<string, unknown>)
                : {}),
              status: 'changes_requested',
              adminNote: feedback || internalNote,
              reviewedAt: nowIso,
            },
            adminFeedback: feedback,
            ...(internalNote ? { internalReviewNotes: internalNote } : {}),
            approvalHistory: [...history, historyEntry],
            updatedAt: nowIso,
          });
        } else {
          tx.update(storeRef, {
            approvalStatus: targetStatus,
            isApproved: targetStatus === 'APPROVED',
            isActive: targetStatus !== 'SUSPENDED' && targetStatus !== 'REJECTED',
            isPausedForDues: targetStatus === 'SUSPENDED',
            ...(targetStatus === 'APPROVED' ? { approvedAt: nowIso } : {}),
            reviewedAt: nowIso,
            reviewedByEmail: identity.email || '',
            ...(feedback
              ? { adminFeedback: feedback }
              : action === 'APPROVE' || action === 'REACTIVATE'
                ? { adminFeedback: '' }
                : {}),
            ...(internalNote ? { internalReviewNotes: internalNote } : {}),
            approvalHistory: [...history, historyEntry],
            updatedAt: nowIso,
          });
        }

        if (onboardingSnap.exists) {
          tx.update(onboardingRef, {
            status:
              targetStatus === 'APPROVED'
                ? 'VERIFIED'
                : targetStatus === 'CHANGES_REQUESTED' || targetStatus === 'REJECTED'
                  ? 'ACTION_REQUIRED'
                  : 'SUBMITTED',
            updatedAt: nowIso,
          });
        }

        if (itemDocs) {
          for (const itemDoc of itemDocs.docs) {
            const itemStatus = itemDoc.get('status');
            if (itemStatus === 'PENDING_APPROVAL' || itemStatus === 'DRAFT') {
              tx.update(itemDoc.ref, { status: 'APPROVED', updatedAt: nowIso });
            }
          }
        }

        tx.set(adminDb.collection('admin_audit_logs').doc(), {
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          module: 'store_approvals',
          action,
          targetId: storeId,
          targetStatus,
          note: feedback || internalNote,
          createdAt: nowIso,
        });

        return {
          found: true as const,
          skipped: false as const,
          ownerUid,
          cityId,
          storeName: String(store.name?.en || storeId),
        };
      });

      if (!txResult.found) continue;
      if (txResult.skipped) {
        skippedAlreadyTarget++;
        continue;
      }

      updatedCount++;
      touchedCities.add(txResult.cityId);

      await pushUserNotification({
        uid: txResult.ownerUid,
        title:
          targetStatus === 'APPROVED'
            ? settings.notificationTemplates.storeApprovedTitle
            : targetStatus === 'CHANGES_REQUESTED'
              ? settings.notificationTemplates.storeChangesTitle
              : `Store status updated: ${targetStatus.replace(/_/g, ' ')}`,
        message:
          feedback ||
          (targetStatus === 'APPROVED'
            ? `"${txResult.storeName}" is now approved and live for shoppers.`
            : `"${txResult.storeName}" status changed to ${targetStatus.replace(/_/g, ' ')}.`),
        category: 'store_approval',
        referenceId: storeId,
        actionHref: '/en/vendor/dashboard',
      });
    }

    revalidateCacheTags([
      CACHE_TAGS.STORES,
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...targets.map(storeTag),
      ...Array.from(touchedCities).map(cityCatalogTag),
    ]);

    try {
      revalidatePath('/en', 'layout');
      revalidatePath('/kn', 'layout');
      for (const cityId of touchedCities) {
        revalidatePath(`/api/v1/catalog/${cityId}`);
      }
    } catch {
      // ignore outside request cache context
    }

    return NextResponse.json({
      ok: true,
      updatedCount,
      skippedAlreadyTarget,
      idempotent: updatedCount === 0 && skippedAlreadyTarget > 0,
      targetStatus,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/stores PATCH] error:', error);
    return NextResponse.json({ error: 'Could not update store approval status.' }, { status: 500 });
  }
}
