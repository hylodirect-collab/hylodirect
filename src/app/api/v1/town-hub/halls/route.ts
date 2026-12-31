import { NextRequest, NextResponse } from 'next/server';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  buildHallContactLinks,
  getMonthKeyFromDate,
  hasSlotConflict,
  isValidHallSlot,
  isValidYmd,
  matchesCapacityBand,
} from '@/lib/halls/calendar';
import {
  FUNCTION_HALLS_COLLECTION,
  HALL_CALENDARS_COLLECTION,
  HALL_PUBLIC_LIST_LIMIT,
  type FunctionHall,
  type HallCalendarDoc,
  type HallCapacityBand,
  type PublicFunctionHall,
} from '@/lib/halls/types';
import { isValidTownId } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

/**
 * Public zero-login Function Halls listing scoped strictly by `townId`.
 * Uses a single-field Firestore query (`.limit(40)`) + optional batched point-reads
 * on `hall_calendars/{hallId}_{YYYY-MM}` when checking date + slot availability.
 */
export async function GET(req: NextRequest) {
  try {
    const globalConfig = await getGlobalConfig();
    if (!globalConfig.features.functionHalls) {
      return NextResponse.json(
        { error: 'Function Halls directory is currently disabled.', code: 'FEATURE_DISABLED' },
        { status: 404 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const townId = (sp.get('townId') || '').trim().toLowerCase();
    if (!isValidTownId(townId)) {
      return NextResponse.json(
        { error: 'A valid townId is required.', code: 'INVALID_TOWN' },
        { status: 400 }
      );
    }

    const snap = await adminDb
      .collection(FUNCTION_HALLS_COLLECTION)
      .where('townId', '==', townId)
      .limit(HALL_PUBLIC_LIST_LIMIT)
      .get();

    const capacityBandRaw = sp.get('capacityBand') || 'all';
    const capacityBand: HallCapacityBand =
      capacityBandRaw === 'small' || capacityBandRaw === 'medium' || capacityBandRaw === 'large'
        ? capacityBandRaw
        : 'all';
    const isAcOnly = sp.get('isAc') === '1' || sp.get('isAc') === 'true';
    const vegOnly = sp.get('vegOnly') === '1' || sp.get('vegOnly') === 'true';
    const hasParking = sp.get('hasParking') === '1' || sp.get('hasParking') === 'true';
    const maxTariffRaw = Number(sp.get('maxTariff') || '');
    const maxTariff = Number.isFinite(maxTariffRaw) && maxTariffRaw > 0 ? maxTariffRaw : null;

    const filterDate = (sp.get('date') || '').trim();
    const filterSlotRaw = (sp.get('slot') || '').trim();
    const filterSlot = isValidHallSlot(filterSlotRaw) ? filterSlotRaw : 'full_day';
    const checkAvailability = isValidYmd(filterDate);

    const approved: FunctionHall[] = [];
    for (const doc of snap.docs) {
      const data = doc.data() as FunctionHall;
      if (data.status !== 'approved') continue;
      if (!matchesCapacityBand(Number(data.capacity || 0), capacityBand)) continue;
      if (isAcOnly && !data.isAc) continue;
      if (vegOnly && !data.vegOnly) continue;
      if (hasParking && !data.hasParking) continue;
      if (maxTariff !== null && Number(data.startingTariffInr || 0) > maxTariff) continue;
      approved.push({ ...data, hallId: doc.id });
    }

    // Optional single batched point-read for date + slot availability filtering
    const availabilityMap = new Map<string, boolean>();
    if (checkAvailability && approved.length > 0) {
      const monthKey = getMonthKeyFromDate(filterDate);
      const calRefs = approved.map((hall) =>
        adminDb.collection(HALL_CALENDARS_COLLECTION).doc(`${hall.hallId}_${monthKey}`)
      );
      const calSnaps = await adminDb.getAll(...calRefs);
      const nowMs = Date.now();
      for (let i = 0; i < approved.length; i += 1) {
        const hall = approved[i];
        const calData = calSnaps[i]?.exists ? (calSnaps[i].data() as HallCalendarDoc) : null;
        const conflict = hasSlotConflict(calData?.days?.[filterDate], filterSlot, nowMs);
        availabilityMap.set(hall.hallId, !conflict);
      }
    }

    const items: PublicFunctionHall[] = approved
      .map((hall) => {
        const { ownerUid: _ownerUid, ...rest } = hall;
        void _ownerUid;
        const links = buildHallContactLinks({
          name: hall.nameEn,
          phone: hall.phone,
          whatsappPhone: hall.whatsappPhone,
          address: hall.address,
          townName: hall.townName,
        });
        return {
          ...rest,
          ...links,
          ...(checkAvailability ? { availableForQuery: availabilityMap.get(hall.hallId) ?? true } : {}),
        };
      })
      .filter((hall) => (!checkAvailability ? true : hall.availableForQuery !== false))
      .sort((a, b) => {
        if (a.isVerified !== b.isVerified) return a.isVerified ? -1 : 1;
        return a.startingTariffInr - b.startingTariffInr;
      });

    return NextResponse.json(
      { ok: true, items, total: items.length },
      {
        headers: {
          'Cache-Control': checkAvailability
            ? 'no-store'
            : 'public, s-maxage=60, stale-while-revalidate=180',
        },
      }
    );
  } catch (error) {
    console.error('[town-hub/halls GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load function halls.', code: 'HALLS_READ_ERROR' },
      { status: 500 }
    );
  }
}
