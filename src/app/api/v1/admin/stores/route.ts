import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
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

    const storeIdParam = req.nextUrl.searchParams.get('storeId');
    const [storesSnap, itemsSnap, usersSnap, settings] = await Promise.all([
      adminDb.collection('stores').get(),
      storeIdParam
        ? adminDb.collection('store_items').where('storeId', '==', storeIdParam).get()
        : adminDb.collection('store_items').get(),
      adminDb.collection('users').get(),
      getPlatformSettings(),
    ]);

    const userMap = new Map(usersSnap.docs.map((u) => [u.id, u.data()]));
    const itemStats = new Map<
      string,
      { total: number; pending: number; approved: number; rejected: number; customSkus: number }
    >();
    const itemsByStore = new Map<string, Array<Record<string, unknown>>>();

    for (const d of itemsSnap.docs) {
      const data = d.data();
      const sid = String(data.storeId || '');
      if (!sid) continue;
      const st = itemStats.get(sid) || {
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        customSkus: 0,
      };
      st.total++;
      const status = String(data.status || 'APPROVED');
      if (status === 'PENDING_APPROVAL') st.pending++;
      else if (status === 'REJECTED' || status === 'CHANGES_REQUESTED') st.rejected++;
      else if (status === 'APPROVED') st.approved++;
      if (data.isSellerCreated) st.customSkus++;
      itemStats.set(sid, st);

      if (storeIdParam && sid === storeIdParam) {
        const list = itemsByStore.get(sid) || [];
        list.push({ id: d.id, ...data });
        itemsByStore.set(sid, list);
      }
    }

    const stores = storesSnap.docs
      .map((d) => {
        const data = d.data();
        const owner = userMap.get(String(data.ownerUid || d.id));
        const approvalStatus = deriveStoreApprovalStatus(data);
        const stats = itemStats.get(d.id) || {
          total: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          customSkus: 0,
        };
        return {
          id: d.id,
          ...data,
          approvalStatus,
          ownerName: String(owner?.displayName || owner?.name || data.ownerName || ''),
          ownerEmail: String(data.ownerEmail || owner?.email || ''),
          productStats: stats,
          ...(storeIdParam === d.id ? { storeItems: itemsByStore.get(d.id) || [] } : {}),
        };
      })
      .sort((a, b) => {
        const rank = (s: StoreApprovalStatus) =>
          s === 'SUBMITTED' ? 0 : s === 'UNDER_REVIEW' ? 1 : s === 'CHANGES_REQUESTED' ? 2 : 3;
        return rank(a.approvalStatus) - rank(b.approvalStatus);
      });

    return NextResponse.json({
      stores,
      minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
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

    const body = (await req.json()) as {
      storeIds?: string[];
      storeId?: string;
      action?: StoreAction;
      feedback?: string;
      internalNote?: string;
      approvePendingProducts?: boolean;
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

    for (const storeId of targets) {
      const storeRef = adminDb.collection('stores').doc(storeId);
      const storeSnap = await storeRef.get();
      if (!storeSnap.exists) continue;
      const store = storeSnap.data()!;
      const ownerUid = String(store.ownerUid || storeId);
      const cityId = String(store.cityId || 'shiggaon');
      touchedCities.add(cityId);

      const history = Array.isArray(store.approvalHistory) ? store.approvalHistory : [];
      const historyEntry = {
        status: targetStatus,
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        ...(feedback ? { note: feedback } : {}),
        ...(internalNote ? { internalNote } : {}),
        at: nowIso,
      };

      const batch = adminDb.batch();
      batch.update(storeRef, {
        approvalStatus: targetStatus,
        isApproved: targetStatus === 'APPROVED',
        isActive: targetStatus !== 'SUSPENDED' && targetStatus !== 'REJECTED',
        isPausedForDues: targetStatus === 'SUSPENDED' ? true : false,
        ...(targetStatus === 'APPROVED' ? { approvedAt: nowIso } : {}),
        reviewedAt: nowIso,
        reviewedByEmail: identity.email || '',
        ...(feedback ? { adminFeedback: feedback } : action === 'APPROVE' || action === 'REACTIVATE' ? { adminFeedback: '' } : {}),
        ...(internalNote ? { internalReviewNotes: internalNote } : {}),
        approvalHistory: [...history, historyEntry],
        updatedAt: nowIso,
      });

      const onboardingRef = adminDb.collection('seller_onboarding').doc(ownerUid);
      const onboardingSnap = await onboardingRef.get();
      if (onboardingSnap.exists) {
        batch.update(onboardingRef, {
          status:
            targetStatus === 'APPROVED'
              ? 'VERIFIED'
              : targetStatus === 'CHANGES_REQUESTED' || targetStatus === 'REJECTED'
                ? 'ACTION_REQUIRED'
                : 'SUBMITTED',
          updatedAt: nowIso,
        });
      }

      if ((action === 'APPROVE' || action === 'REACTIVATE') && body.approvePendingProducts !== false) {
        const itemsSnap = await adminDb
          .collection('store_items')
          .where('storeId', '==', storeId)
          .get();
        for (const itemDoc of itemsSnap.docs) {
          const itemStatus = itemDoc.get('status');
          if (itemStatus === 'PENDING_APPROVAL' || itemStatus === 'DRAFT') {
            batch.update(itemDoc.ref, { status: 'APPROVED', updatedAt: nowIso });
          }
        }
      }

      batch.set(adminDb.collection('admin_audit_logs').doc(), {
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        module: 'store_approvals',
        action,
        targetId: storeId,
        targetStatus,
        note: feedback || internalNote,
        createdAt: nowIso,
      });

      await batch.commit();

      const storeName = String(store.name?.en || storeId);
      await pushUserNotification({
        uid: ownerUid,
        title:
          targetStatus === 'APPROVED'
            ? settings.notificationTemplates.storeApprovedTitle
            : targetStatus === 'CHANGES_REQUESTED'
              ? settings.notificationTemplates.storeChangesTitle
              : `Store status updated: ${targetStatus.replace(/_/g, ' ')}`,
        message:
          feedback ||
          (targetStatus === 'APPROVED'
            ? `"${storeName}" is now approved and live for shoppers.`
            : `"${storeName}" status changed to ${targetStatus.replace(/_/g, ' ')}.`),
        category: 'store_approval',
        referenceId: storeId,
        actionHref: '/en/vendor/dashboard',
      });
    }

    try {
      revalidatePath('/en', 'layout');
      revalidatePath('/kn', 'layout');
      for (const cityId of touchedCities) {
        revalidatePath(`/api/v1/catalog/${cityId}`);
      }
    } catch {
      // ignore outside request cache context
    }

    return NextResponse.json({ ok: true, updatedCount: targets.length, targetStatus });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/stores PATCH] error:', error);
    return NextResponse.json({ error: 'Could not update store approval status.' }, { status: 500 });
  }
}
