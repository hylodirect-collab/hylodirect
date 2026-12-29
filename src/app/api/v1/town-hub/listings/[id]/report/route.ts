import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  TOWN_HUB_REPORT_AUTO_HIDE_THRESHOLD,
  TOWN_LISTING_REPORTS_COLLECTION,
  TOWN_LISTINGS_COLLECTION,
  type TownListing,
} from '@/lib/town-hub/types';
import { isValidReportReason } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const listingId = (id || '').trim();
    if (!listingId || listingId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid listing ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { reason?: unknown };
    if (!isValidReportReason(body.reason)) {
      return NextResponse.json(
        { error: 'A valid report reason is required.', code: 'INVALID_REASON' },
        { status: 400 }
      );
    }
    const reason = body.reason;
    const reportDocId = `${listingId}_${identity.uid}`;
    const listingRef = adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(listingId);
    const reportRef = adminDb
      .collection(TOWN_LISTING_REPORTS_COLLECTION)
      .doc(reportDocId);
    const nowIso = new Date().toISOString();

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [listingSnap, reportSnap] = await Promise.all([
        tx.get(listingRef),
        tx.get(reportRef),
      ]);

      if (!listingSnap.exists) {
        return { kind: 'not_found' as const };
      }

      if (reportSnap.exists) {
        const existingData = listingSnap.data() as TownListing;
        return {
          kind: 'duplicate' as const,
          reportCount: Number(existingData.reportCount || 1),
          status: existingData.status,
        };
      }

      const current = listingSnap.data() as TownListing;
      const nextCount = Number(current.reportCount || 0) + 1;
      const shouldHide =
        current.status === 'active' &&
        nextCount >= TOWN_HUB_REPORT_AUTO_HIDE_THRESHOLD;

      tx.set(reportRef, {
        id: reportDocId,
        listingId,
        townId: current.townId,
        listingType: current.type,
        reporterUid: identity.uid,
        reason,
        createdAt: nowIso,
      });

      const listingPatch: Record<string, unknown> = {
        reportCount: nextCount,
        topReportReason: current.topReportReason || reason,
        updatedAt: nowIso,
      };
      if (shouldHide) {
        listingPatch.status = 'under_review';
      }
      tx.update(listingRef, listingPatch);

      return {
        kind: 'reported' as const,
        reportCount: nextCount,
        autoHidden: shouldHide,
        status: shouldHide ? 'under_review' : current.status,
      };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json(
        { error: 'Listing not found.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    if (outcome.kind === 'duplicate') {
      return NextResponse.json({
        ok: true,
        alreadyReported: true,
        reportCount: outcome.reportCount,
        status: outcome.status,
      });
    }

    return NextResponse.json({
      ok: true,
      alreadyReported: false,
      reportCount: outcome.reportCount,
      autoHidden: outcome.autoHidden,
      status: outcome.status,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/listings/[id]/report POST] error:', error);
    return NextResponse.json(
      { error: 'Could not submit report.', code: 'REPORT_FAILED' },
      { status: 500 }
    );
  }
}
