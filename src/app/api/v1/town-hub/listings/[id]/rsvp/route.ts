import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  TOWN_EVENT_RSVPS_COLLECTION,
  TOWN_LISTINGS_COLLECTION,
  type TownListing,
} from '@/lib/town-hub/types';
import { isListingExpired } from '@/lib/town-hub/store.server';
import { notifyEventRsvpChange } from '@/lib/notifications/membership-alerts.server';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid event ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const listingRef = adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(cleanId);
    const rsvpRef = adminDb
      .collection(TOWN_EVENT_RSVPS_COLLECTION)
      .doc(`${cleanId}_${identity.uid}`);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [listingSnap, rsvpSnap] = await Promise.all([
        tx.get(listingRef),
        tx.get(rsvpRef),
      ]);

      if (!listingSnap.exists) {
        return { kind: 'not_found' as const };
      }

      const listing = listingSnap.data() as TownListing;
      if (listing.type !== 'event') {
        return { kind: 'not_event' as const };
      }
      if (isListingExpired(listing, Date.now())) {
        return { kind: 'inactive' as const };
      }

      if (rsvpSnap.exists) {
        return {
          kind: 'already' as const,
          passCode: String(rsvpSnap.get('passCode') || ''),
          rsvpCount: Math.max(0, Number((listing as { rsvpCount?: number }).rsvpCount || 0)),
        };
      }

      const passCode = String(crypto.randomInt(1000, 10000));
      const nowIso = new Date().toISOString();
      const nextCount = Math.max(0, Number((listing as { rsvpCount?: number }).rsvpCount || 0)) + 1;

      tx.set(rsvpRef, {
        listingId: cleanId,
        uid: identity.uid,
        passCode,
        createdAt: nowIso,
      });
      tx.update(listingRef, {
        rsvpCount: FieldValue.increment(1),
        updatedAt: nowIso,
      });

      return {
        kind: 'created' as const,
        passCode,
        rsvpCount: nextCount,
        eventTitle: String(listing.title || ''),
      };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ error: 'Event not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (outcome.kind === 'not_event') {
      return NextResponse.json(
        { error: 'RSVP is only supported on Town Events.', code: 'INVALID_TYPE' },
        { status: 400 }
      );
    }
    if (outcome.kind === 'inactive') {
      return NextResponse.json(
        { error: 'This event has ended.', code: 'EVENT_ENDED' },
        { status: 400 }
      );
    }

    if (outcome.kind === 'created') {
      await notifyEventRsvpChange({
        event: 'confirmed',
        uid: identity.uid,
        eventId: cleanId,
        eventTitle: outcome.eventTitle,
        passCode: outcome.passCode,
      });
    }

    return NextResponse.json({
      ok: true,
      alreadyRsvped: outcome.kind === 'already',
      passCode: outcome.passCode,
      rsvpCount: outcome.rsvpCount,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/rsvp POST] error:', error);
    return NextResponse.json(
      { error: 'Could not save RSVP.', code: 'RSVP_ERROR' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid event ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const listingRef = adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(cleanId);
    const rsvpRef = adminDb
      .collection(TOWN_EVENT_RSVPS_COLLECTION)
      .doc(`${cleanId}_${identity.uid}`);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [listingSnap, rsvpSnap] = await Promise.all([
        tx.get(listingRef),
        tx.get(rsvpRef),
      ]);

      if (!listingSnap.exists) {
        return { kind: 'not_found' as const };
      }

      const listing = listingSnap.data() as { rsvpCount?: number; title?: string };
      const currentCount = Math.max(0, Number(listing.rsvpCount || 0));

      if (!rsvpSnap.exists) {
        return { kind: 'none' as const, rsvpCount: currentCount };
      }

      const nextCount = Math.max(0, currentCount - 1);
      tx.delete(rsvpRef);
      tx.update(listingRef, {
        rsvpCount: nextCount,
        updatedAt: new Date().toISOString(),
      });

      return {
        kind: 'removed' as const,
        rsvpCount: nextCount,
        eventTitle: String(listing.title || ''),
      };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ error: 'Event not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    if (outcome.kind === 'removed') {
      await notifyEventRsvpChange({
        event: 'cancelled',
        uid: identity.uid,
        eventId: cleanId,
        eventTitle: outcome.eventTitle,
      });
    }

    return NextResponse.json({
      ok: true,
      removed: outcome.kind === 'removed',
      rsvpCount: outcome.rsvpCount,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/rsvp DELETE] error:', error);
    return NextResponse.json(
      { error: 'Could not cancel RSVP.', code: 'RSVP_DELETE_ERROR' },
      { status: 500 }
    );
  }
}
