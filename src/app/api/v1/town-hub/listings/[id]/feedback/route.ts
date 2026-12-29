import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  TOWN_LISTING_FEEDBACK_COLLECTION,
  TOWN_LISTINGS_COLLECTION,
  type TownFeedbackVote,
  type TownListing,
} from '@/lib/town-hub/types';

export const dynamic = 'force-dynamic';

function parseVote(raw: unknown): TownFeedbackVote | null {
  return raw === 'helpful' || raw === 'not_helpful' ? raw : null;
}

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
        { error: 'Invalid listing ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { vote?: unknown };
    const vote = parseVote(body.vote);
    if (!vote) {
      return NextResponse.json(
        { error: 'Vote must be helpful or not_helpful.', code: 'INVALID_VOTE' },
        { status: 400 }
      );
    }

    const listingRef = adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(cleanId);
    const feedbackRef = adminDb
      .collection(TOWN_LISTING_FEEDBACK_COLLECTION)
      .doc(`${cleanId}_${identity.uid}`);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [listingSnap, feedbackSnap] = await Promise.all([
        tx.get(listingRef),
        tx.get(feedbackRef),
      ]);

      if (!listingSnap.exists) {
        return { kind: 'not_found' as const };
      }

      const listing = listingSnap.data() as TownListing;
      if (listing.type !== 'update') {
        return { kind: 'not_update' as const };
      }

      let helpfulCount = Math.max(0, Number(listing.helpfulCount || 0));
      let notHelpfulCount = Math.max(0, Number(listing.notHelpfulCount || 0));
      const existingVote = feedbackSnap.exists
        ? parseVote(feedbackSnap.get('vote'))
        : null;
      const nowIso = new Date().toISOString();

      let nextVote: TownFeedbackVote | null = vote;

      if (existingVote === vote) {
        // Toggle off same vote
        nextVote = null;
        if (vote === 'helpful') helpfulCount = Math.max(0, helpfulCount - 1);
        else notHelpfulCount = Math.max(0, notHelpfulCount - 1);
        tx.delete(feedbackRef);
      } else if (existingVote) {
        // Switch vote from existingVote -> vote
        if (existingVote === 'helpful') helpfulCount = Math.max(0, helpfulCount - 1);
        else notHelpfulCount = Math.max(0, notHelpfulCount - 1);
        if (vote === 'helpful') helpfulCount += 1;
        else notHelpfulCount += 1;
        tx.set(feedbackRef, {
          listingId: cleanId,
          uid: identity.uid,
          vote,
          updatedAt: nowIso,
        });
      } else {
        // First vote by this user
        if (vote === 'helpful') helpfulCount += 1;
        else notHelpfulCount += 1;
        tx.set(feedbackRef, {
          listingId: cleanId,
          uid: identity.uid,
          vote,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      tx.update(listingRef, {
        helpfulCount,
        notHelpfulCount,
        updatedAt: nowIso,
      });

      return {
        kind: 'ok' as const,
        myFeedbackVote: nextVote,
        helpfulCount,
        notHelpfulCount,
      };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json(
        { error: 'Notice not found.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }
    if (outcome.kind === 'not_update') {
      return NextResponse.json(
        { error: 'Feedback is only supported on Town Updates.', code: 'INVALID_TYPE' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      myFeedbackVote: outcome.myFeedbackVote,
      helpfulCount: outcome.helpfulCount,
      notHelpfulCount: outcome.notHelpfulCount,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/feedback POST] error:', error);
    return NextResponse.json(
      { error: 'Could not save feedback.', code: 'FEEDBACK_ERROR' },
      { status: 500 }
    );
  }
}
