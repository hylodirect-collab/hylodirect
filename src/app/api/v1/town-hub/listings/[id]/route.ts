import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  getOptionalApiIdentity,
  requireApiIdentity,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { invalidateTownHubCache, toPublicTownListing } from '@/lib/town-hub/store.server';
import {
  TOWN_EVENT_RSVPS_COLLECTION,
  TOWN_LISTING_FEEDBACK_COLLECTION,
  TOWN_LISTINGS_COLLECTION,
  type TownFeedbackVote,
  type TownListing,
} from '@/lib/town-hub/types';
import {
  validatePatchAction,
  validateUpdateEditFields,
} from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid listing ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const snap = await adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(cleanId).get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: 'Listing not found.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const listing = { ...(snap.data() as Omit<TownListing, 'id'>), id: snap.id } as TownListing;
    const identity = await getOptionalApiIdentity(req);
    const viewerIsAdmin = identity ? getIdentityRoles(identity).includes('admin') : false;
    const isOwner = Boolean(identity && identity.uid === listing.ownerUid);

    if (listing.status !== 'active' && !viewerIsAdmin && !isOwner) {
      return NextResponse.json(
        { error: 'Listing is no longer active.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    let rsvpPassCode: string | null = null;
    if (listing.type === 'event' && identity) {
      const rsvpSnap = await adminDb
        .collection(TOWN_EVENT_RSVPS_COLLECTION)
        .doc(`${listing.id}_${identity.uid}`)
        .get();
      if (rsvpSnap.exists) {
        rsvpPassCode = String(rsvpSnap.get('passCode') || '') || null;
      }
    }

    let myFeedbackVote: TownFeedbackVote | null | undefined;
    if (listing.type === 'update' && identity) {
      const fbSnap = await adminDb
        .collection(TOWN_LISTING_FEEDBACK_COLLECTION)
        .doc(`${listing.id}_${identity.uid}`)
        .get();
      const v = fbSnap.exists ? fbSnap.get('vote') : null;
      myFeedbackVote = v === 'helpful' || v === 'not_helpful' ? v : null;
    }

    return NextResponse.json({
      item: toPublicTownListing(listing, {
        viewerUid: identity?.uid ?? null,
        viewerIsAdmin,
        rsvpPassCode,
        myFeedbackVote,
      }),
    });
  } catch (error) {
    console.error('[town-hub/listings/[id] GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load listing details.', code: 'TOWN_HUB_READ_ERROR' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid listing ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const docRef = adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(cleanId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: 'Listing not found.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const current = { ...(snap.data() as Omit<TownListing, 'id'>), id: snap.id } as TownListing;
    const isAdmin = getIdentityRoles(identity).includes('admin');
    const isOwner = identity.uid === current.ownerUid;

    if (!isAdmin && !isOwner) {
      return NextResponse.json(
        { error: 'You do not have permission to update this listing.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    const now = new Date();
    const nowIso = now.toISOString();
    const action = validatePatchAction(body.action);

    let patch: Record<string, unknown> = { updatedAt: nowIso };

    if (action === 'mark_rented') {
      if (current.type !== 'rent') {
        return NextResponse.json(
          { error: 'Only rental listings can be marked rented.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'inactive';
    } else if (action === 'end_deal') {
      if (current.type !== 'flash_deal') {
        return NextResponse.json(
          { error: 'Only flash deals can be ended.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'inactive';
      patch.remainingCount = 0;
    } else if (action === 'renew_30d') {
      if (current.type !== 'rent' && current.type !== 'buy_sell') {
        return NextResponse.json(
          { error: 'Only rental or buy & sell listings can be renewed for 30 days.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'active';
      patch.expiresAt = new Date(now.getTime() + 30 * DAY_MS).toISOString();
      patch.ttlDeleteAt = new Date(now.getTime() + 60 * DAY_MS).toISOString();
    } else if (action === 'mark_sold') {
      if (current.type !== 'buy_sell') {
        return NextResponse.json(
          { error: 'Only buy & sell listings can be marked sold.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'inactive';
    } else if (action === 'approve_alert') {
      if (!isAdmin) {
        return NextResponse.json(
          { error: 'Only admins can approve alerts.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
      await requireAdminModulePermission(
        identity,
        'canModerateTownHub',
        'You do not have permission to approve Town Hub alerts.'
      );
      if (current.type !== 'alert') {
        return NextResponse.json(
          { error: 'Only alerts can be approved here.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'active';
      patch.expiresAt = new Date(now.getTime() + 15 * DAY_MS).toISOString();
      patch.ttlDeleteAt = new Date(now.getTime() + 45 * DAY_MS).toISOString();
    } else if (action === 'reject_alert') {
      if (!isAdmin) {
        return NextResponse.json(
          { error: 'Only admins can reject alerts.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
      await requireAdminModulePermission(
        identity,
        'canModerateTownHub',
        'You do not have permission to reject Town Hub alerts.'
      );
      if (current.type !== 'alert') {
        return NextResponse.json(
          { error: 'Only alerts can be rejected here.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'inactive';
    } else if (action === 'unpin') {
      if (!isAdmin) {
        return NextResponse.json(
          { error: 'Only admins can unpin listings.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
      await requireAdminModulePermission(
        identity,
        'canModerateTownHub',
        'You do not have permission to unpin Town Hub listings.'
      );
      patch.isPinned = false;
      patch.pinnedUntil = FieldValue.delete();
    } else if (action === 'clear_alert') {
      if (!isAdmin) {
        return NextResponse.json(
          { error: 'Only admins can clear alerts.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
      await requireAdminModulePermission(
        identity,
        'canModerateTownHub',
        'You do not have permission to clear Town Hub alerts.'
      );
      if (current.type !== 'alert') {
        return NextResponse.json(
          { error: 'Only alerts can be cleared here.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'resolved';
      patch.isPinned = false;
      patch.pinnedUntil = FieldValue.delete();
    } else if (action === 'mark_filled') {
      if (current.type !== 'job') {
        return NextResponse.json(
          { error: 'Only job listings can be marked filled.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'inactive';
    } else if (action === 'renew_15d') {
      if (current.type !== 'job') {
        return NextResponse.json(
          { error: 'Only job listings can be renewed for 15 days.', code: 'INVALID_ACTION' },
          { status: 400 }
        );
      }
      patch.status = 'active';
      patch.expiresAt = new Date(now.getTime() + 15 * DAY_MS).toISOString();
      patch.ttlDeleteAt = new Date(now.getTime() + 45 * DAY_MS).toISOString();
    } else if (action === 'restore_active') {
      if (!isAdmin) {
        return NextResponse.json(
          { error: 'Only admins can restore flagged listings.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
      patch.status = 'active';
      patch.reportCount = 0;
      patch.topReportReason = null;
    } else if (action === 'archive') {
      patch.status = 'inactive';
    } else if (isAdmin && current.type === 'update') {
      const editPatch = validateUpdateEditFields(body);
      if (Object.keys(editPatch).length === 0) {
        return NextResponse.json(
          { error: 'No valid fields provided for update.', code: 'INVALID_PATCH' },
          { status: 400 }
        );
      }
      patch = { ...patch, ...editPatch };
    } else {
      return NextResponse.json(
        { error: 'A valid action is required.', code: 'INVALID_ACTION' },
        { status: 400 }
      );
    }

    await docRef.update(patch);
    invalidateTownHubCache(current.townId);
    const updated = { ...current, ...patch } as TownListing;
    if (action === 'unpin' || action === 'clear_alert') {
      delete updated.pinnedUntil;
    }
    if (updated.type === 'update' && patch.partnerCredit === null) {
      delete updated.partnerCredit;
    }

    return NextResponse.json({
      item: toPublicTownListing(updated, {
        nowMs: now.getTime(),
        viewerUid: identity.uid,
        viewerIsAdmin: isAdmin,
      }),
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/listings/[id] PATCH] error:', error);
    return NextResponse.json(
      { error: 'Could not update listing.', code: 'TOWN_HUB_UPDATE_ERROR' },
      { status: 500 }
    );
  }
}
