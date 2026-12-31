import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  applySlotTransition,
  generateBookingRef,
  getMonthKeyFromDate,
  hasSlotConflict,
  validateBookingRequestPayload,
} from '@/lib/halls/calendar';
import {
  FUNCTION_HALLS_COLLECTION,
  HALL_BOOKINGS_COLLECTION,
  HALL_CALENDARS_COLLECTION,
  HOLD_DURATION_MS,
  type FunctionHall,
  type HallBooking,
  type HallCalendarDoc,
} from '@/lib/halls/types';

export const dynamic = 'force-dynamic';

/**
 * Authenticated resident requests a 24h Date Hold inside an atomic Firestore transaction.
 * Prevents double-booking and lazily treats expired holds as `available`.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ hallId: string }> }
) {
  try {
    const globalConfig = await getGlobalConfig();
    if (!globalConfig.features.functionHalls) {
      return NextResponse.json(
        { error: 'Function Halls booking is currently disabled.', code: 'FEATURE_DISABLED' },
        { status: 404 }
      );
    }

    const identity = await requireApiIdentity(req);
    const { hallId } = await context.params;
    const cleanId = (hallId || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid hall ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = validateBookingRequestPayload(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }

    const { date, slot, eventType, guestCount, buyerName, buyerPhone } = parsed.data;
    const monthKey = getMonthKeyFromDate(date);
    const hallRef = adminDb.collection(FUNCTION_HALLS_COLLECTION).doc(cleanId);
    const calRef = adminDb.collection(HALL_CALENDARS_COLLECTION).doc(`${cleanId}_${monthKey}`);
    const bookingRefDoc = adminDb.collection(HALL_BOOKINGS_COLLECTION).doc();

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const holdExpiresAt = new Date(nowMs + HOLD_DURATION_MS).toISOString();
    const bookingCode = generateBookingRef();

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [hallSnap, calSnap] = await Promise.all([
        tx.get(hallRef),
        tx.get(calRef),
      ]);

      if (!hallSnap.exists) {
        return { kind: 'not_found' as const };
      }

      const hall = hallSnap.data() as FunctionHall;
      if (hall.status !== 'approved') {
        return { kind: 'not_approved' as const };
      }

      const calData: HallCalendarDoc = calSnap.exists
        ? (calSnap.data() as HallCalendarDoc)
        : {
            hallId: cleanId,
            monthKey,
            days: {},
            updatedAt: nowIso,
          };

      const existingDay = calData.days?.[date];
      if (hasSlotConflict(existingDay, slot, nowMs)) {
        return { kind: 'conflict' as const };
      }

      const nextDay = applySlotTransition(existingDay, {
        slot,
        nextStatus: 'hold',
        bookingId: bookingRefDoc.id,
        bookingRef: bookingCode,
        holdExpiresAt,
        nowMs,
      });

      const nextDays = {
        ...(calData.days || {}),
        [date]: nextDay,
      };

      const bookingRecord: HallBooking = {
        bookingId: bookingRefDoc.id,
        bookingRef: bookingCode,
        hallId: cleanId,
        hallName: hall.nameEn,
        hallAddress: hall.address,
        hallPhone: hall.whatsappPhone || hall.phone,
        townId: hall.townId,
        buyerUid: identity.uid,
        buyerName,
        buyerPhone,
        eventType,
        date,
        slot,
        guestCount,
        status: 'hold',
        holdExpiresAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(calRef, {
        hallId: cleanId,
        monthKey,
        days: nextDays,
        updatedAt: nowIso,
      });
      tx.set(bookingRefDoc, bookingRecord);

      return { kind: 'created' as const, booking: bookingRecord };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ error: 'Hall not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (outcome.kind === 'not_approved') {
      return NextResponse.json(
        { error: 'This hall is not accepting bookings right now.', code: 'NOT_APPROVED' },
        { status: 400 }
      );
    }
    if (outcome.kind === 'conflict') {
      return NextResponse.json(
        {
          error: 'Selected date and slot is no longer available.',
          code: 'SLOT_CONFLICT',
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { ok: true, booking: outcome.booking },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/halls/bookings POST] error:', error);
    return NextResponse.json(
      { error: 'Could not place date hold.', code: 'BOOKING_WRITE_ERROR' },
      { status: 500 }
    );
  }
}
