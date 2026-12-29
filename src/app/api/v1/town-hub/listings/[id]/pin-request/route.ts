import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { getTownHubPinPaymentInfo, isListingExpired } from '@/lib/town-hub/store.server';
import {
  TOWN_LISTINGS_COLLECTION,
  TOWN_PIN_REQUESTS_COLLECTION,
  type TownListing,
  type TownPinRequest,
} from '@/lib/town-hub/types';
import { isValidUtr } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const pinConfig = await getTownHubPinPaymentInfo();
    return NextResponse.json(
      { pinConfig },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } }
    );
  } catch (error) {
    console.error('[town-hub/pin-request GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load pin payment config.', code: 'PIN_CONFIG_ERROR' },
      { status: 500 }
    );
  }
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

    const body = (await req.json().catch(() => ({}))) as { utr?: unknown };
    if (!isValidUtr(body.utr)) {
      return NextResponse.json(
        { error: 'Enter a valid 12-digit UPI UTR number.', code: 'INVALID_UTR' },
        { status: 400 }
      );
    }
    const utr = body.utr.trim();

    const pinConfig = await getTownHubPinPaymentInfo();
    if (!pinConfig.isConfigured) {
      return NextResponse.json(
        {
          error: 'Pin promotion payments are not configured yet.',
          code: 'UPI_NOT_CONFIGURED',
        },
        { status: 400 }
      );
    }

    const listingSnap = await adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(cleanId).get();
    if (!listingSnap.exists) {
      return NextResponse.json({ error: 'Listing not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    const listing = { ...(listingSnap.data() as Omit<TownListing, 'id'>), id: listingSnap.id } as TownListing;

    if (listing.ownerUid !== identity.uid) {
      return NextResponse.json(
        { error: 'You can only request pinning for your own listing.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }
    if (listing.type !== 'rent' && listing.type !== 'buy_sell') {
      return NextResponse.json(
        { error: 'Only rental or buy & sell listings can be pinned.', code: 'INVALID_TYPE' },
        { status: 400 }
      );
    }
    if (isListingExpired(listing, Date.now())) {
      return NextResponse.json(
        { error: 'Only active listings can be pinned.', code: 'LISTING_INACTIVE' },
        { status: 400 }
      );
    }

    // Prevent duplicate UTR or duplicate pending request on same listing
    const [dupUtrSnap, dupListingSnap] = await Promise.all([
      adminDb
        .collection(TOWN_PIN_REQUESTS_COLLECTION)
        .where('utr', '==', utr)
        .limit(1)
        .get(),
      adminDb
        .collection(TOWN_PIN_REQUESTS_COLLECTION)
        .where('listingId', '==', cleanId)
        .where('status', '==', 'pending')
        .limit(1)
        .get(),
    ]);

    if (!dupUtrSnap.empty) {
      return NextResponse.json(
        { error: 'This UTR number has already been submitted.', code: 'DUPLICATE_UTR' },
        { status: 409 }
      );
    }
    if (!dupListingSnap.empty) {
      return NextResponse.json(
        {
          error: 'A pin request is already pending for this listing.',
          code: 'REQUEST_PENDING',
        },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection(TOWN_PIN_REQUESTS_COLLECTION).doc();
    const record: TownPinRequest = {
      id: docRef.id,
      listingId: listing.id,
      listingTitle: listing.title,
      listingType: listing.type,
      townId: listing.townId,
      townName: listing.townName,
      ownerUid: identity.uid,
      amount: pinConfig.feeInr,
      utr,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await docRef.set(record);
    return NextResponse.json({ ok: true, request: record }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/pin-request POST] error:', error);
    return NextResponse.json(
      { error: 'Could not submit pin request.', code: 'PIN_REQUEST_ERROR' },
      { status: 500 }
    );
  }
}
