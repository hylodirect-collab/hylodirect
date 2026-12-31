import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  applySlotTransition,
  effectiveBookingStatus,
  getCurrentIstMonthKey,
  getMonthKeyFromDate,
  hasSlotConflict,
  isValidHallSlot,
  isValidMonthKey,
  isValidYmd,
  validateHallPayload,
} from '@/lib/halls/calendar';
import {
  FUNCTION_HALLS_COLLECTION,
  HALL_BOOKINGS_COLLECTION,
  HALL_CALENDARS_COLLECTION,
  HALL_OWNER_BOOKINGS_LIMIT,
  HALL_OWNER_LIST_LIMIT,
  type FunctionHall,
  type HallBooking,
  type HallBookingStatus,
  type HallCalendarDoc,
  type HallPlanId,
} from '@/lib/halls/types';
import { ensureBilingualKn } from '@/lib/i18n/autoTranslateKn';

export const dynamic = 'force-dynamic';

/**
 * Authenticated hall owner fetches their halls (`.limit(20)`), selected month calendar
 * (1 point-read), and bookings queue (`.limit(50)`, single-field `hallId` query).
 */
export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const sp = req.nextUrl.searchParams;
    const requestedHallId = (sp.get('hallId') || '').trim();
    const monthParam = (sp.get('month') || '').trim();
    const monthKey = isValidMonthKey(monthParam) ? monthParam : getCurrentIstMonthKey();

    const hallsSnap = await adminDb
      .collection(FUNCTION_HALLS_COLLECTION)
      .where('ownerUid', '==', identity.uid)
      .limit(HALL_OWNER_LIST_LIMIT)
      .get();

    const halls: FunctionHall[] = hallsSnap.docs
      .map((doc) => ({ ...(doc.data() as FunctionHall), hallId: doc.id }))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    const activeHall =
      halls.find((h) => h.hallId === requestedHallId) ?? halls[0] ?? null;

    let calendar: HallCalendarDoc | null = null;
    let bookings: HallBooking[] = [];

    if (activeHall) {
      const [calSnap, bookingSnap] = await Promise.all([
        adminDb
          .collection(HALL_CALENDARS_COLLECTION)
          .doc(`${activeHall.hallId}_${monthKey}`)
          .get(),
        adminDb
          .collection(HALL_BOOKINGS_COLLECTION)
          .where('hallId', '==', activeHall.hallId)
          .limit(HALL_OWNER_BOOKINGS_LIMIT)
          .get(),
      ]);

      calendar = calSnap.exists
        ? (calSnap.data() as HallCalendarDoc)
        : {
            hallId: activeHall.hallId,
            monthKey,
            days: {},
            updatedAt: new Date(0).toISOString(),
          };

      const nowMs = Date.now();
      bookings = bookingSnap.docs
        .map((doc) => {
          const raw = doc.data() as HallBooking;
          return {
            ...raw,
            bookingId: doc.id,
            status: effectiveBookingStatus(raw, nowMs) as HallBookingStatus,
          };
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }

    return NextResponse.json(
      { ok: true, halls, activeHall, calendar, bookings, monthKey },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[vendor/halls GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load your function halls.', code: 'VENDOR_HALLS_READ_ERROR' },
      { status: 500 }
    );
  }
}

/**
 * Create a new function hall listing (`status: 'pending'` pending Admin approval).
 */
export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = await req.json().catch(() => null);
    const parsed = validateHallPayload(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }

    // Inherit owner's canonical plan if they hold a store doc; otherwise default to 'starter'.
    let planId: HallPlanId = 'starter';
    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get().catch(() => null);
    if (storeSnap?.exists) {
      const rawPlan = String(storeSnap.get('planId') || storeSnap.get('plan') || '').toLowerCase();
      if (rawPlan === 'power' || rawPlan === 'growth' || rawPlan === 'starter') {
        planId = rawPlan;
      }
    }

    const translatedName = await ensureBilingualKn({
      en: parsed.data.nameEn,
      kn: parsed.data.nameKn === parsed.data.nameEn ? '' : parsed.data.nameKn,
    });

    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection(FUNCTION_HALLS_COLLECTION).doc();
    const hall: FunctionHall = {
      hallId: docRef.id,
      townId: parsed.data.townId,
      townName: parsed.data.townName,
      ownerUid: identity.uid,
      nameEn: parsed.data.nameEn,
      nameKn: translatedName.kn || parsed.data.nameEn,
      address: parsed.data.address,
      phone: parsed.data.phone,
      whatsappPhone: parsed.data.whatsappPhone,
      capacity: parsed.data.capacity,
      isAc: parsed.data.isAc,
      vegOnly: parsed.data.vegOnly,
      hasParking: parsed.data.hasParking,
      hasDiningHall: parsed.data.hasDiningHall,
      guestRoomsCount: parsed.data.guestRoomsCount,
      startingTariffInr: parsed.data.startingTariffInr,
      photos: parsed.data.photos,
      planId,
      status: 'pending',
      isVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await docRef.set(hall);
    return NextResponse.json({ ok: true, hall }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[vendor/halls POST] error:', error);
    return NextResponse.json(
      { error: 'Could not create hall listing.', code: 'VENDOR_HALL_CREATE_ERROR' },
      { status: 500 }
    );
  }
}

/**
 * Owner mutations:
 * - `action: 'update_hall'` — edit hall details (status stays governed by Admin)
 * - `action: 'toggle_slot'` — atomic walk-in block/unblock on `hall_calendars/{hallId}_{YYYY-MM}`
 * - `action: 'confirm' | 'decline'` — atomic booking confirmation/decline + calendar sync
 * - `action: 'update_payment_note'` — record direct advance/balance ledger note (zero escrow)
 */
export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const isAdmin = getIdentityRoles(identity).includes('admin');
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.', code: 'INVALID_BODY' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const hallId = typeof body.hallId === 'string' ? body.hallId.trim() : '';
    if (!hallId || hallId.includes('/')) {
      return NextResponse.json({ error: 'Valid hallId is required.', code: 'INVALID_HALL_ID' }, { status: 400 });
    }

    const hallRef = adminDb.collection(FUNCTION_HALLS_COLLECTION).doc(hallId);
    const hallSnap = await hallRef.get();
    if (!hallSnap.exists) {
      return NextResponse.json({ error: 'Hall not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    const hall = hallSnap.data() as FunctionHall;
    if (!isAdmin && hall.ownerUid !== identity.uid) {
      return NextResponse.json({ error: 'Forbidden.', code: 'FORBIDDEN' }, { status: 403 });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (action === 'update_hall') {
      const parsed = validateHallPayload(body);
      if (!parsed.ok) {
        return NextResponse.json(
          { error: parsed.error, code: parsed.code },
          { status: 400 }
        );
      }
      const translatedName = await ensureBilingualKn({
        en: parsed.data.nameEn,
        kn: parsed.data.nameKn === parsed.data.nameEn ? '' : parsed.data.nameKn,
      });
      const patch = {
        ...parsed.data,
        nameKn: translatedName.kn || parsed.data.nameEn,
        updatedAt: nowIso,
      };
      await hallRef.update(patch);
      return NextResponse.json({ ok: true, hall: { ...hall, ...patch, hallId } });
    }

    if (action === 'toggle_slot') {
      const date = typeof body.date === 'string' ? body.date.trim() : '';
      const slot = body.slot;
      const targetStatus =
        body.status === 'booked' || body.status === 'available' ? body.status : null;
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : undefined;

      if (!isValidYmd(date) || !isValidHallSlot(slot) || !targetStatus) {
        return NextResponse.json(
          { error: 'Valid date, slot, and status are required.', code: 'INVALID_SLOT_PATCH' },
          { status: 400 }
        );
      }

      const monthKey = getMonthKeyFromDate(date);
      const calRef = adminDb.collection(HALL_CALENDARS_COLLECTION).doc(`${hallId}_${monthKey}`);

      const updatedCalendar = await adminDb.runTransaction(async (tx) => {
        const calSnap = await tx.get(calRef);
        const calData: HallCalendarDoc = calSnap.exists
          ? (calSnap.data() as HallCalendarDoc)
          : { hallId, monthKey, days: {}, updatedAt: nowIso };
        const nextDay = applySlotTransition(calData.days?.[date], {
          slot,
          nextStatus: targetStatus,
          ...(note ? { note } : {}),
          nowMs,
        });
        const nextDays = { ...(calData.days || {}) };
        if (nextDay.morning || nextDay.evening) {
          nextDays[date] = nextDay;
        } else {
          delete nextDays[date];
        }
        const nextDoc: HallCalendarDoc = {
          hallId,
          monthKey,
          days: nextDays,
          updatedAt: nowIso,
        };
        tx.set(calRef, nextDoc);
        return nextDoc;
      });

      return NextResponse.json({ ok: true, calendar: updatedCalendar });
    }

    if (action === 'confirm' || action === 'decline') {
      const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : '';
      if (!bookingId || bookingId.includes('/')) {
        return NextResponse.json(
          { error: 'Valid bookingId is required.', code: 'INVALID_BOOKING_ID' },
          { status: 400 }
        );
      }

      const bookingRef = adminDb.collection(HALL_BOOKINGS_COLLECTION).doc(bookingId);
      const outcome = await adminDb.runTransaction(async (tx) => {
        const bookingSnap = await tx.get(bookingRef);
        if (!bookingSnap.exists) return { kind: 'not_found' as const };
        const booking = bookingSnap.data() as HallBooking;
        if (booking.hallId !== hallId) return { kind: 'forbidden' as const };

        const monthKey = getMonthKeyFromDate(booking.date);
        const calRef = adminDb.collection(HALL_CALENDARS_COLLECTION).doc(`${hallId}_${monthKey}`);
        const calSnap = await tx.get(calRef);
        const calData: HallCalendarDoc = calSnap.exists
          ? (calSnap.data() as HallCalendarDoc)
          : { hallId, monthKey, days: {}, updatedAt: nowIso };

        const existingDay = calData.days?.[booking.date];

        if (action === 'confirm') {
          // Allow confirming if slot is held by THIS booking or currently available (e.g. hold expired).
          const morningOwned = existingDay?.morning?.bookingId === bookingId;
          const eveningOwned = existingDay?.evening?.bookingId === bookingId;
          const slotMatchesSelf =
            booking.slot === 'full_day'
              ? morningOwned && eveningOwned
              : booking.slot === 'morning'
                ? morningOwned
                : eveningOwned;

          if (!slotMatchesSelf && hasSlotConflict(existingDay, booking.slot, nowMs)) {
            return { kind: 'conflict' as const };
          }

          const nextDay = applySlotTransition(existingDay, {
            slot: booking.slot,
            nextStatus: 'booked',
            bookingId,
            bookingRef: booking.bookingRef,
            nowMs,
          });
          const nextDays = { ...(calData.days || {}), [booking.date]: nextDay };
          tx.set(calRef, { hallId, monthKey, days: nextDays, updatedAt: nowIso });
          tx.update(bookingRef, { status: 'confirmed', updatedAt: nowIso });
          return {
            kind: 'updated' as const,
            booking: { ...booking, bookingId, status: 'confirmed' as const, updatedAt: nowIso },
          };
        }

        // Decline: free slot ONLY if currently held/booked by THIS booking.
        const nextDays = { ...(calData.days || {}) };
        const nextDay = { ...(existingDay || {}) };
        let changedCal = false;
        if (nextDay.morning?.bookingId === bookingId) {
          delete nextDay.morning;
          changedCal = true;
        }
        if (nextDay.evening?.bookingId === bookingId) {
          delete nextDay.evening;
          changedCal = true;
        }
        if (changedCal) {
          if (nextDay.morning || nextDay.evening) nextDays[booking.date] = nextDay;
          else delete nextDays[booking.date];
          tx.set(calRef, { hallId, monthKey, days: nextDays, updatedAt: nowIso });
        }
        tx.update(bookingRef, { status: 'declined', updatedAt: nowIso });
        return {
          kind: 'updated' as const,
          booking: { ...booking, bookingId, status: 'declined' as const, updatedAt: nowIso },
        };
      });

      if (outcome.kind === 'not_found') {
        return NextResponse.json({ error: 'Booking not found.', code: 'NOT_FOUND' }, { status: 404 });
      }
      if (outcome.kind === 'forbidden') {
        return NextResponse.json({ error: 'Forbidden.', code: 'FORBIDDEN' }, { status: 403 });
      }
      if (outcome.kind === 'conflict') {
        return NextResponse.json(
          { error: 'This slot is already booked by another event.', code: 'SLOT_CONFLICT' },
          { status: 409 }
        );
      }

      return NextResponse.json({ ok: true, booking: outcome.booking });
    }

    if (action === 'update_payment_note') {
      const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : '';
      if (!bookingId || bookingId.includes('/')) {
        return NextResponse.json(
          { error: 'Valid bookingId is required.', code: 'INVALID_BOOKING_ID' },
          { status: 400 }
        );
      }
      const bookingRef = adminDb.collection(HALL_BOOKINGS_COLLECTION).doc(bookingId);
      const snap = await bookingRef.get();
      if (!snap.exists) {
        return NextResponse.json({ error: 'Booking not found.', code: 'NOT_FOUND' }, { status: 404 });
      }
      const booking = snap.data() as HallBooking;
      if (booking.hallId !== hallId) {
        return NextResponse.json({ error: 'Forbidden.', code: 'FORBIDDEN' }, { status: 403 });
      }

      const advancePaidInr = Math.max(0, Math.round(Number(body.advancePaidInr || 0)));
      const balanceDueInr = Math.max(0, Math.round(Number(body.balanceDueInr || 0)));
      const paymentNote =
        typeof body.paymentNote === 'string' ? body.paymentNote.trim().slice(0, 240) : '';

      const patch = {
        advancePaidInr: Number.isFinite(advancePaidInr) ? advancePaidInr : 0,
        balanceDueInr: Number.isFinite(balanceDueInr) ? balanceDueInr : 0,
        paymentNote,
        updatedAt: nowIso,
      };
      await bookingRef.update(patch);
      return NextResponse.json({
        ok: true,
        booking: { ...booking, ...patch, bookingId },
      });
    }

    return NextResponse.json({ error: 'Unsupported action.', code: 'INVALID_ACTION' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[vendor/halls PATCH] error:', error);
    return NextResponse.json(
      { error: 'Could not update hall.', code: 'VENDOR_HALL_PATCH_ERROR' },
      { status: 500 }
    );
  }
}
