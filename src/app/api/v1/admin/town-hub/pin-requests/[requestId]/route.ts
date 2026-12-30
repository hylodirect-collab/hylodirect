import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  TOWN_HUB_PIN_DAYS,
  TOWN_LISTINGS_COLLECTION,
  TOWN_PIN_REQUESTS_COLLECTION,
  type TownPinRequest,
} from '@/lib/town-hub/types';

export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateTownHub',
      'You do not have permission to moderate Town Hub pin requests.'
    );

    const { requestId } = await context.params;
    const cleanId = (requestId || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid request ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { action?: unknown };
    const action = body.action === 'approve' || body.action === 'reject' ? body.action : null;
    if (!action) {
      return NextResponse.json(
        { error: 'Valid action (approve or reject) is required.', code: 'INVALID_ACTION' },
        { status: 400 }
      );
    }

    const reqRef = adminDb.collection(TOWN_PIN_REQUESTS_COLLECTION).doc(cleanId);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const pinnedUntilIso = new Date(nowMs + TOWN_HUB_PIN_DAYS * DAY_MS).toISOString();

    const outcome = await adminDb.runTransaction(async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists) return { kind: 'not_found' as const };
      const reqData = reqSnap.data() as TownPinRequest;
      if (reqData.status !== 'pending') {
        return { kind: 'already_reviewed' as const, status: reqData.status };
      }

      if (action === 'approve') {
        const listingRef = adminDb
          .collection(TOWN_LISTINGS_COLLECTION)
          .doc(reqData.listingId);
        const listingSnap = await tx.get(listingRef);
        if (!listingSnap.exists) return { kind: 'listing_missing' as const };

        tx.update(listingRef, {
          isPinned: true,
          pinnedUntil: pinnedUntilIso,
          updatedAt: nowIso,
        });
        tx.update(reqRef, {
          status: 'approved',
          reviewedBy: identity.uid,
          updatedAt: nowIso,
        });
        return { kind: 'approved' as const, pinnedUntil: pinnedUntilIso };
      }

      tx.update(reqRef, {
        status: 'rejected',
        reviewedBy: identity.uid,
        updatedAt: nowIso,
      });
      return { kind: 'rejected' as const };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ error: 'Pin request not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (outcome.kind === 'listing_missing') {
      return NextResponse.json(
        { error: 'Associated listing no longer exists.', code: 'LISTING_MISSING' },
        { status: 404 }
      );
    }
    if (outcome.kind === 'already_reviewed') {
      return NextResponse.json(
        { error: `Request already ${outcome.status}.`, code: 'ALREADY_REVIEWED' },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true, result: outcome });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/town-hub/pin-requests PATCH] error:', error);
    return NextResponse.json(
      { error: 'Could not update pin request.', code: 'PIN_REVIEW_ERROR' },
      { status: 500 }
    );
  }
}
