import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { invalidateTownHubCache } from '@/lib/town-hub/store.server';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';
import {
  TOWN_LISTINGS_COLLECTION,
  type FlashDealPlanId,
  type TownListing,
} from '@/lib/town-hub/types';
import { isValidTownId } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type SeededTownListing = TownListing & { isSeedData: true };

interface SeedStoreRef {
  storeId: string;
  storeName: string;
  planId: FlashDealPlanId;
  area: string;
}

async function resolveEligibleStores(
  townId: string,
  townName: string
): Promise<SeedStoreRef[]> {
  try {
    const snap = await adminDb
      .collection('stores')
      .where('cityId', '==', townId)
      .where('isApproved', '==', true)
      .limit(10)
      .get();

    const found: SeedStoreRef[] = [];
    for (const doc of snap.docs) {
      const data = (doc.data() || {}) as Record<string, unknown> & StorePlanLike;
      const effectivePlan = resolveEffectivePlan(data);
      if (effectivePlan !== 'GROWTH' && effectivePlan !== 'POWER') continue;
      const nameRaw = data.name;
      const storeName =
        typeof nameRaw === 'string'
          ? nameRaw.trim()
          : nameRaw && typeof nameRaw === 'object'
            ? String((nameRaw as { en?: unknown }).en || doc.id).trim()
            : doc.id;
      const area =
        typeof data.area === 'string' && data.area.trim()
          ? data.area.trim()
          : townName;
      found.push({
        storeId: doc.id,
        storeName: storeName || doc.id,
        planId: effectivePlan === 'POWER' ? 'power' : 'growth',
        area,
      });
    }
    return found;
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateTownHub',
      'You do not have permission to seed Town Hub data.'
    );

    const body = (await req.json().catch(() => ({}))) as {
      townId?: unknown;
      townName?: unknown;
    };

    const rawTownId = typeof body.townId === 'string' ? body.townId : '';
    const rawTownName = typeof body.townName === 'string' ? body.townName.trim() : '';

    if (!isValidTownId(rawTownId) || rawTownName.length < 2) {
      return NextResponse.json(
        {
          error: 'Valid townId and townName are required.',
          code: 'INVALID_TOWN_INPUT',
        },
        { status: 400 }
      );
    }

    const townId = rawTownId.trim().toLowerCase();
    const townName = rawTownName.slice(0, 80);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const updateExpiresIso = new Date(nowMs + 7 * DAY_MS).toISOString();
    const updateTtlIso = new Date(nowMs + 37 * DAY_MS).toISOString();
    const rentExpiresIso = new Date(nowMs + 30 * DAY_MS).toISOString();
    const rentTtlIso = new Date(nowMs + 60 * DAY_MS).toISOString();
    const jobExpiresIso = new Date(nowMs + 15 * DAY_MS).toISOString();
    const jobTtlIso = new Date(nowMs + 45 * DAY_MS).toISOString();
    const alertExpiresIso = new Date(nowMs + 15 * DAY_MS).toISOString();
    const alertTtlIso = new Date(nowMs + 45 * DAY_MS).toISOString();
    const event1StartIso = new Date(nowMs + 2 * DAY_MS).toISOString();
    const event1ExpiresIso = new Date(nowMs + 2 * DAY_MS + 6 * HOUR_MS).toISOString();
    const event1TtlIso = new Date(nowMs + 32 * DAY_MS).toISOString();
    const event2StartIso = new Date(nowMs + 5 * DAY_MS).toISOString();
    const event2ExpiresIso = new Date(nowMs + 5 * DAY_MS + 6 * HOUR_MS).toISOString();
    const event2TtlIso = new Date(nowMs + 35 * DAY_MS).toISOString();
    const dealTtlIso = new Date(nowMs + 14 * DAY_MS).toISOString();

    const eligibleStores = await resolveEligibleStores(townId, townName);
    const pickStore = (idx: number, fallbackPlan: FlashDealPlanId): SeedStoreRef => {
      const existing = eligibleStores[idx];
      if (existing) return existing;
      return {
        storeId: `seed_${townId}_${fallbackPlan}_store_${idx + 1}`,
        storeName:
          fallbackPlan === 'power'
            ? `${townName} Demo Mart (Power)`
            : `${townName} Demo Fresh (Growth)`,
        planId: fallbackPlan,
        area: 'Main Market Road',
      };
    };

    const store0 = pickStore(0, 'power');
    const store1 = pickStore(1, 'growth');
    const store2 = pickStore(2, 'growth');

    const docs: SeededTownListing[] = [
      // 3 Town Updates (US-35) — Power (non-pinned => advisory strip), Market (with partnerCredit), Water
      {
        id: `seed_${townId}_upd_1`,
        townId,
        townName,
        type: 'update',
        status: 'active',
        isPinned: false,
        category: 'Power',
        title: `Scheduled feeder maintenance in ${townName}`,
        body: 'Planned line inspection may briefly interrupt daytime power near Market Road and Bus Stand wards. Supply resumes immediately after checks.',
        windowText: '10:30 AM – 01:00 PM · Central Wards',
        sourceLabel: 'QA Seed · Local Utility Bulletin',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 10 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: updateExpiresIso,
        ttlDeleteAt: updateTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_upd_2`,
        townId,
        townName,
        type: 'update',
        status: 'active',
        isPinned: false,
        category: 'Market',
        title: `Weekly produce market timings — ${townName}`,
        body: 'Fresh farm stalls open early near the main market square. Morning arrivals offer best variety for greens, pulses, and seasonal fruit.',
        windowText: '06:30 AM – 12:30 PM · Market Square',
        sourceLabel: 'QA Seed · Market Committee Notice',
        partnerCredit: {
          name: `${townName} Community Desk`,
          note: 'QA test attribution entry verifying the partner disclosure bottom sheet.',
        },
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 25 * 60 * 1000).toISOString(),
        updatedAt: new Date(nowMs - 20 * 60 * 1000).toISOString(),
        expiresAt: updateExpiresIso,
        ttlDeleteAt: updateTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_upd_3`,
        townId,
        townName,
        type: 'update',
        status: 'active',
        isPinned: false,
        category: 'Water',
        title: 'Morning municipal water supply schedule',
        body: 'Regular morning tap supply runs as scheduled across residential lanes. Please keep storage taps closed once tanks are full.',
        windowText: '06:00 AM – 08:30 AM · Residential Zones',
        sourceLabel: 'QA Seed · Municipal Water Desk',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 45 * 60 * 1000).toISOString(),
        updatedAt: new Date(nowMs - 40 * 60 * 1000).toISOString(),
        expiresAt: updateExpiresIso,
        ttlDeleteAt: updateTtlIso,
        isSeedData: true,
      },

      // 4 Rentals (US-36) — 3 active + 1 inactive (Rented state check), safe placeholder phone 0000000000
      {
        id: `seed_${townId}_rent_1`,
        townId,
        townName,
        type: 'rent',
        status: 'active',
        isPinned: false,
        category: 'Home',
        title: '2BHK ground-floor family portion',
        description: 'Well-ventilated 2BHK portion with 24x7 borewell water, covered bike parking, and easy access to schools and daily kirana shops. QA demo listing.',
        rentAmount: 8500,
        depositAmount: 25000,
        area: 'Station Road',
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 60 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: rentExpiresIso,
        ttlDeleteAt: rentTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_rent_2`,
        townId,
        townName,
        type: 'rent',
        status: 'active',
        isPinned: false,
        category: 'Shop',
        title: 'Main market retail shop unit',
        description: 'Corner ground-floor retail space (~280 sq ft) with rolling shutter, steady footfall, and dedicated electricity meter. Suitable for retail or service counter. QA demo listing.',
        rentAmount: 14000,
        depositAmount: 40000,
        area: 'Main Market Road',
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 2 * HOUR_MS).toISOString(),
        updatedAt: nowIso,
        expiresAt: rentExpiresIso,
        ttlDeleteAt: rentTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_rent_3`,
        townId,
        townName,
        type: 'rent',
        status: 'active',
        isPinned: false,
        category: 'Room',
        title: 'Single room for working professional or student',
        description: 'Clean attached-bath single room in a quiet lane near the bus stop. Separate entry and morning water supply included. QA demo listing.',
        rentAmount: 3500,
        area: 'College Circle',
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 3 * HOUR_MS).toISOString(),
        updatedAt: nowIso,
        expiresAt: rentExpiresIso,
        ttlDeleteAt: rentTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_rent_4`,
        townId,
        townName,
        type: 'rent',
        status: 'inactive',
        isPinned: false,
        category: 'Home',
        title: '1BHK first-floor home (Rented)',
        description: 'Already rented QA sample entry used to verify muted inactive card styling and disabled contact bar.',
        rentAmount: 5500,
        depositAmount: 15000,
        area: 'Old Bus Stand Lane',
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 5 * HOUR_MS).toISOString(),
        updatedAt: nowIso,
        expiresAt: rentExpiresIso,
        ttlDeleteAt: rentTtlIso,
        isSeedData: true,
      },

      // 3 Flash Local Deals (US-37) — canonical growth/power, expiry spread +1.5h / +6h / +10h
      {
        id: `seed_${townId}_deal_1`,
        townId,
        townName,
        type: 'flash_deal',
        status: 'active',
        isPinned: false,
        storeId: store0.storeId,
        storeName: store0.storeName,
        planId: store0.planId,
        title: 'Evening fresh bakery box (4 buns + rusk)',
        priceAmount: 65,
        mrpAmount: 95,
        quantityCap: 15,
        remainingCount: 6,
        area: store0.area,
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 15 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: new Date(nowMs + 1.5 * HOUR_MS).toISOString(),
        ttlDeleteAt: dealTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_deal_2`,
        townId,
        townName,
        type: 'flash_deal',
        status: 'active',
        isPinned: false,
        storeId: store1.storeId,
        storeName: store1.storeName,
        planId: store1.planId,
        title: 'Farm-fresh seasonal fruit combo (1.5 kg)',
        priceAmount: 120,
        mrpAmount: 160,
        quantityCap: 20,
        remainingCount: 9,
        area: store1.area,
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 30 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: new Date(nowMs + 6 * HOUR_MS).toISOString(),
        ttlDeleteAt: dealTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_deal_3`,
        townId,
        townName,
        type: 'flash_deal',
        status: 'active',
        isPinned: false,
        storeId: store2.storeId,
        storeName: store2.storeName,
        planId: store2.planId,
        title: 'Cold-pressed cooking oil 1L pouch',
        priceAmount: 169,
        mrpAmount: 220,
        quantityCap: 25,
        remainingCount: 14,
        area: store2.area,
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 50 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: new Date(nowMs + 10 * HOUR_MS).toISOString(),
        ttlDeleteAt: dealTtlIso,
        isSeedData: true,
      },

      // 3 Town Jobs (US-38) — dynamic townName, test phone 0000000000
      {
        id: `seed_${townId}_job_1`,
        townId,
        townName,
        type: 'job',
        status: 'active',
        isPinned: false,
        title: 'Store Billing & Counter Assistant',
        roleTitle: 'Store Billing & Counter Assistant',
        businessName: `${townName} General Mart`,
        description: 'Manage morning billing counter, pack quick orders, and assist walk-in shoppers. Basic smartphone fluency required. QA demo job.',
        salaryMin: 11000,
        salaryMax: 14000,
        salaryPeriod: 'monthly',
        timings: '9:00 AM – 7:00 PM',
        area: 'Main Market Road',
        contactPhone: '0000000000',
        isUrgentHiring: true,
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 20 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: jobExpiresIso,
        ttlDeleteAt: jobTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_job_2`,
        townId,
        townName,
        type: 'job',
        status: 'active',
        isPinned: false,
        title: 'Local Delivery Helper (Two-Wheeler)',
        roleTitle: 'Local Delivery Helper (Two-Wheeler)',
        businessName: `${townName} Fresh Supplies`,
        description: 'Morning and evening local grocery drops within town limits. Fuel allowance included. QA demo job.',
        salaryMin: 450,
        salaryMax: 600,
        salaryPeriod: 'daily',
        timings: '7:30 AM – 1:30 PM',
        area: 'Bus Stand Road',
        contactPhone: '0000000000',
        isUrgentHiring: false,
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 90 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: jobExpiresIso,
        ttlDeleteAt: jobTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_job_3`,
        townId,
        townName,
        type: 'job',
        status: 'inactive',
        isPinned: false,
        title: 'Bakery Counter Helper (Filled)',
        roleTitle: 'Bakery Counter Helper (Filled)',
        businessName: `${townName} Bakehouse`,
        description: 'Filled QA sample entry used to verify muted inactive job styling and disabled contact bar.',
        salaryMin: 9500,
        salaryPeriod: 'monthly',
        timings: '8:00 AM – 6:00 PM',
        area: 'Station Road',
        contactPhone: '0000000000',
        isUrgentHiring: false,
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 4 * HOUR_MS).toISOString(),
        updatedAt: nowIso,
        expiresAt: jobExpiresIso,
        ttlDeleteAt: jobTtlIso,
        isSeedData: true,
      },

      // 2 Buy & Sell Pre-Owned (US-41) — dynamic townName, test phone 0000000000
      {
        id: `seed_${townId}_bs_1`,
        townId,
        townName,
        type: 'buy_sell',
        status: 'active',
        isPinned: false,
        itemCategory: 'Bike',
        title: 'Gently used commuter bicycle (21-speed)',
        description: 'Well-maintained alloy frame bicycle with front suspension and bell. Face-to-face inspection and pickup only. QA demo listing.',
        priceAmount: 6500,
        condition: 'Good',
        area: 'College Circle',
        contactPhone: '0000000000',
        pickupOnly: true,
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 35 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: rentExpiresIso,
        ttlDeleteAt: rentTtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_bs_2`,
        townId,
        townName,
        type: 'buy_sell',
        status: 'active',
        isPinned: false,
        itemCategory: 'Shop Gear',
        title: 'Countertop glass display rack (3-tier)',
        description: 'Clean stainless and glass bakery/kirana counter rack. Pickup near Market Road. QA demo listing.',
        priceAmount: 3200,
        condition: 'Like New',
        area: 'Main Market Road',
        contactPhone: '0000000000',
        pickupOnly: true,
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 75 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: rentExpiresIso,
        ttlDeleteAt: rentTtlIso,
        isSeedData: true,
      },

      // 2 Town Events (US-42) — RSVP-ready
      {
        id: `seed_${townId}_evt_1`,
        townId,
        townName,
        type: 'event',
        status: 'active',
        isPinned: false,
        title: `${townName} Weekend Cleanliness & Tree Drive`,
        description: 'Morning community volunteer meetup near the town park entrance. Gloves and saplings provided. QA demo event.',
        eventDateTime: event1StartIso,
        venue: 'Town Park Main Gate',
        area: 'Park Road',
        organizerName: `${townName} Civic Volunteers`,
        contactPhone: '0000000000',
        partnerCredit: {
          name: `${townName} Youth Forum`,
          note: 'QA test attribution for community event organizer.',
        },
        rsvpCount: 14,
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 40 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: event1ExpiresIso,
        ttlDeleteAt: event1TtlIso,
        isSeedData: true,
      },
      {
        id: `seed_${townId}_evt_2`,
        townId,
        townName,
        type: 'event',
        status: 'active',
        isPinned: false,
        title: 'Free Health & Eye Checkup Camp',
        description: 'Open morning screening camp with visiting doctors. Bring previous prescriptions if any. QA demo event.',
        eventDateTime: event2StartIso,
        venue: 'Community Hall',
        area: 'Station Road',
        organizerName: 'Lions Community Desk',
        contactPhone: '0000000000',
        rsvpCount: 23,
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 110 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: event2ExpiresIso,
        ttlDeleteAt: event2TtlIso,
        isSeedData: true,
      },

      // 1 Approved Urgent Alert (US-43) — dynamic townName, test phone 0000000000
      {
        id: `seed_${townId}_alert_1`,
        townId,
        townName,
        type: 'alert',
        status: 'active',
        isPinned: false,
        alertTag: 'Blood Donor',
        title: 'O+ Blood Donor Needed Today (QA Demo)',
        description: `QA test urgent alert verifying danger badge and Today in ${townName} strip surfacing. No real emergency.`,
        area: 'Taluk Hospital Road',
        contactPhone: '0000000000',
        images: [],
        ownerUid: identity.uid,
        createdAt: new Date(nowMs - 12 * 60 * 1000).toISOString(),
        updatedAt: nowIso,
        expiresAt: alertExpiresIso,
        ttlDeleteAt: alertTtlIso,
        isSeedData: true,
      },
    ];

    const batch = adminDb.batch();
    for (const doc of docs) {
      const ref = adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(doc.id);
      batch.set(ref, doc);
    }
    await batch.commit();
    invalidateTownHubCache(townId);

    return NextResponse.json({
      ok: true,
      seeded: {
        updates: 3,
        rentals: 4,
        flashDeals: 3,
        jobs: 3,
        buySell: 2,
        events: 2,
        alerts: 1,
        total: docs.length,
      },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/town-hub/seed POST] error:', error);
    return NextResponse.json(
      { error: 'Could not seed Town Hub test data.', code: 'SEED_FAILED' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateTownHub',
      'You do not have permission to delete seeded Town Hub data.'
    );

    const rawTownId = req.nextUrl.searchParams.get('townId') || '';
    if (!isValidTownId(rawTownId)) {
      return NextResponse.json(
        { error: 'A valid townId query parameter is required.', code: 'INVALID_TOWN' },
        { status: 400 }
      );
    }
    const townId = rawTownId.trim().toLowerCase();

    const snap = await adminDb
      .collection(TOWN_LISTINGS_COLLECTION)
      .where('townId', '==', townId)
      .where('isSeedData', '==', true)
      .limit(100)
      .get();

    if (snap.empty) {
      return NextResponse.json({ ok: true, deleted: 0 });
    }

    const batch = adminDb.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    invalidateTownHubCache(townId);

    return NextResponse.json({ ok: true, deleted: snap.size });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/town-hub/seed DELETE] error:', error);
    return NextResponse.json(
      { error: 'Could not clear Town Hub test data.', code: 'CLEAR_SEED_FAILED' },
      { status: 500 }
    );
  }
}
