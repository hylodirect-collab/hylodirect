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
  deriveStoreApprovalStatus,
  getPlatformSettings,
  pushUserNotification,
} from '@/lib/platform/settings.server';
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
  | 'REACTIVATE';

const ACTION_TO_STATUS: Record<StoreAction, StoreApprovalStatus> = {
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
    };

    const action = body.action;
    if (!action || !ACTION_TO_STATUS[action]) {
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
    const targetStatus = ACTION_TO_STATUS[action];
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
