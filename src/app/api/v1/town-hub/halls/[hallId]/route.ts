import { NextRequest, NextResponse } from 'next/server';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  buildHallContactLinks,
  getCurrentIstMonthKey,
  isValidMonthKey,
  resolveEffectiveDaySlots,
} from '@/lib/halls/calendar';
import {
  FUNCTION_HALLS_COLLECTION,
  HALL_CALENDARS_COLLECTION,
  type CalendarDayEntry,
  type FunctionHall,
  type HallCalendarDoc,
  type PublicFunctionHall,
} from '@/lib/halls/types';

export const dynamic = 'force-dynamic';

/**
 * Public hall detail + 1 monthly calendar point-read (`hall_calendars/{hallId}_{YYYY-MM}`).
 * Lazy-expires stale 24h pending holds on read without mutating Firestore.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ hallId: string }> }
) {
  try {
    const globalConfig = await getGlobalConfig();
    if (!globalConfig.features.functionHalls) {
      return NextResponse.json(
        { error: 'Function Halls directory is currently disabled.', code: 'FEATURE_DISABLED' },
        { status: 404 }
      );
    }

    const { hallId } = await context.params;
    const cleanId = (hallId || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid hall ID.', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const monthParam = (req.nextUrl.searchParams.get('month') || '').trim();
    const monthKey = isValidMonthKey(monthParam) ? monthParam : getCurrentIstMonthKey();

    const [hallSnap, calSnap] = await Promise.all([
      adminDb.collection(FUNCTION_HALLS_COLLECTION).doc(cleanId).get(),
      adminDb.collection(HALL_CALENDARS_COLLECTION).doc(`${cleanId}_${monthKey}`).get(),
    ]);

    if (!hallSnap.exists) {
      return NextResponse.json({ error: 'Hall not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    const hallData = hallSnap.data() as FunctionHall;
    if (hallData.status !== 'approved') {
      return NextResponse.json(
        { error: 'Hall is not publicly available.', code: 'NOT_APPROVED' },
        { status: 404 }
      );
    }

    const { ownerUid: _ownerUid, ...rest } = hallData;
    void _ownerUid;
    const links = buildHallContactLinks({
      name: hallData.nameEn,
      phone: hallData.phone,
      whatsappPhone: hallData.whatsappPhone,
      address: hallData.address,
      townName: hallData.townName,
    });
    const hall: PublicFunctionHall = {
      ...rest,
      ...links,
      hallId: hallSnap.id,
    };

    const nowMs = Date.now();
    const rawCal = calSnap.exists ? (calSnap.data() as HallCalendarDoc) : null;
    const effectiveDays: Record<string, CalendarDayEntry> = {};

    if (rawCal?.days) {
      for (const [ymd, dayEntry] of Object.entries(rawCal.days)) {
        const eff = resolveEffectiveDaySlots(dayEntry, nowMs);
        const cleaned: CalendarDayEntry = {};
        if (eff.morning.status !== 'available') {
          cleaned.morning = {
            status: eff.morning.status,
            ...(eff.morning.status === 'hold' && eff.morning.holdExpiresAt
              ? { holdExpiresAt: eff.morning.holdExpiresAt }
              : {}),
          };
        }
        if (eff.evening.status !== 'available') {
          cleaned.evening = {
            status: eff.evening.status,
            ...(eff.evening.status === 'hold' && eff.evening.holdExpiresAt
              ? { holdExpiresAt: eff.evening.holdExpiresAt }
              : {}),
          };
        }
        if (cleaned.morning || cleaned.evening) {
          effectiveDays[ymd] = cleaned;
        }
      }
    }

    const calendar: HallCalendarDoc = {
      hallId: cleanId,
      monthKey,
      days: effectiveDays,
      updatedAt: rawCal?.updatedAt || new Date(0).toISOString(),
    };

    return NextResponse.json(
      { ok: true, hall, calendar },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[town-hub/halls/[hallId] GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load hall details.', code: 'HALL_READ_ERROR' },
      { status: 500 }
    );
  }
}
