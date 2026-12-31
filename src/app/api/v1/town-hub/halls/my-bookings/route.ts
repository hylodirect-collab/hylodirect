import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { adminDb } from '@/lib/firebase/admin';
import { effectiveBookingStatus } from '@/lib/halls/calendar';
import {
  HALL_BOOKINGS_COLLECTION,
  HALL_BUYER_BOOKINGS_LIMIT,
  type HallBooking,
  type HallBookingStatus,
} from '@/lib/halls/types';

export const dynamic = 'force-dynamic';

/**
 * Authenticated resident fetches their own hall bookings (single-field `buyerUid` query, `.limit(20)`).
 */
export async function GET(req: NextRequest) {
  try {
    const globalConfig = await getGlobalConfig();
    if (!globalConfig.features.functionHalls) {
      return NextResponse.json({ ok: true, bookings: [] }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const identity = await requireApiIdentity(req);
    const snap = await adminDb
      .collection(HALL_BOOKINGS_COLLECTION)
      .where('buyerUid', '==', identity.uid)
      .limit(HALL_BUYER_BOOKINGS_LIMIT)
      .get();

    const nowMs = Date.now();
    const bookings: HallBooking[] = snap.docs
      .map((doc) => {
        const raw = doc.data() as HallBooking;
        return {
          ...raw,
          bookingId: doc.id,
          status: effectiveBookingStatus(raw, nowMs) as HallBookingStatus,
        };
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    return NextResponse.json(
      { ok: true, bookings },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/halls/my-bookings GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load your hall bookings.', code: 'MY_BOOKINGS_ERROR' },
      { status: 500 }
    );
  }
}
