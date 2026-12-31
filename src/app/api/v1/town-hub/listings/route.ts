import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  getOptionalApiIdentity,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  findOwnedStoreContext,
  getTownHubPinPaymentInfo,
  getTownPulseSummary,
  invalidateTownHubCache,
  queryActiveAlertsForAdmin,
  queryActiveTownListings,
  queryFlaggedTownListings,
  queryPendingAlerts,
  queryPendingPinRequests,
  toPublicTownListing,
} from '@/lib/town-hub/store.server';
import {
  TOWN_HUB_MAX_PAGE_SIZE,
  TOWN_LISTINGS_COLLECTION,
  type TownListing,
} from '@/lib/town-hub/types';
import {
  getEndOfIstDayIso,
  isValidListingType,
  isValidTownId,
  validateCreateTownListing,
} from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rawTownId = sp.get('townId') || '';
    const rawType = sp.get('type') || 'update';
    const rawLimit = Number(sp.get('limit') || TOWN_HUB_MAX_PAGE_SIZE);
    const includeAll = sp.get('includeAll') === '1';

    if (!isValidTownId(rawTownId)) {
      return NextResponse.json(
        { error: 'A valid townId query parameter is required.', code: 'INVALID_TOWN' },
        { status: 400 }
      );
    }
    const townId = rawTownId.trim().toLowerCase();

    if (rawType === 'summary') {
      const summary = await getTownPulseSummary(townId);
      return NextResponse.json(
        { summary },
        { headers: { 'Cache-Control': 'public, s-maxage=90, stale-while-revalidate=180' } }
      );
    }

    if (sp.get('flagged') === '1') {
      const identity = await requireApiIdentity(req);
      requireAdminRole(identity);
      const flagged = await queryFlaggedTownListings(townId);
      return NextResponse.json(
        { items: flagged },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (sp.get('pendingAlerts') === '1') {
      const identity = await requireApiIdentity(req);
      requireAdminRole(identity);
      const alerts = await queryPendingAlerts(townId);
      return NextResponse.json(
        { items: alerts },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (sp.get('activeAlerts') === '1') {
      const identity = await requireApiIdentity(req);
      requireAdminRole(identity);
      await requireAdminModulePermission(
        identity,
        'canModerateTownHub',
        'You do not have permission to moderate Town Hub alerts.'
      );
      const alerts = await queryActiveAlertsForAdmin(townId);
      return NextResponse.json(
        { items: alerts },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (sp.get('pinRequests') === '1') {
      const identity = await requireApiIdentity(req);
      requireAdminRole(identity);
      const pinRequests = await queryPendingPinRequests(townId);
      return NextResponse.json(
        { items: pinRequests },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (sp.get('pinConfig') === '1') {
      const pinConfig = await getTownHubPinPaymentInfo();
      return NextResponse.json(
        { pinConfig },
        { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } }
      );
    }

    if (!isValidListingType(rawType)) {
      return NextResponse.json(
        { error: 'Invalid listing type.', code: 'INVALID_TYPE' },
        { status: 400 }
      );
    }

    const identity = await getOptionalApiIdentity(req);
    const viewerIsAdmin = identity ? getIdentityRoles(identity).includes('admin') : false;

    const [items, summary] = await Promise.all([
      queryActiveTownListings({
        townId,
        type: rawType,
        limit: Number.isFinite(rawLimit) ? rawLimit : TOWN_HUB_MAX_PAGE_SIZE,
        viewerUid: identity?.uid ?? null,
        viewerIsAdmin,
        includeAllForAdmin: includeAll && viewerIsAdmin,
      }),
      getTownPulseSummary(townId),
    ]);

    return NextResponse.json(
      { items, summary },
      {
        headers: {
          'Cache-Control':
            includeAll && viewerIsAdmin
              ? 'no-store'
              : 'public, s-maxage=60, stale-while-revalidate=120',
        },
      }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/listings GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load Town Hub listings.', code: 'TOWN_HUB_READ_ERROR' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const roles = getIdentityRoles(identity);
    const isAdmin = roles.includes('admin');
    const body = (await req.json()) as unknown;

    const parsed = validateCreateTownListing(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const now = new Date();
    const nowIso = now.toISOString();
    const docRef = adminDb.collection(TOWN_LISTINGS_COLLECTION).doc();

    if (data.type === 'update') {
      requireAdminRole(identity);
      const expiresAt = data.expiresAt || new Date(now.getTime() + 7 * DAY_MS).toISOString();
      const ttlDeleteAt = new Date(Date.parse(expiresAt) + 30 * DAY_MS).toISOString();

      const record: TownListing = {
        id: docRef.id,
        townId: data.townId,
        townName: data.townName,
        type: 'update',
        status: 'active',
        isPinned: data.isPinned,
        category: data.category,
        title: data.title,
        body: data.body,
        ...(data.windowText ? { windowText: data.windowText } : {}),
        sourceLabel: data.sourceLabel,
        ...(data.partnerCredit ? { partnerCredit: data.partnerCredit } : {}),
        images: data.images,
        ownerUid: identity.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
        ttlDeleteAt,
      };
      await docRef.set(record);
      invalidateTownHubCache(record.townId);
      return NextResponse.json(
        {
          item: toPublicTownListing(record, {
            nowMs: now.getTime(),
            viewerUid: identity.uid,
            viewerIsAdmin: isAdmin,
          }),
        },
        { status: 201 }
      );
    }

    if (data.type === 'rent') {
      const expiresAt = new Date(now.getTime() + 30 * DAY_MS).toISOString();
      const ttlDeleteAt = new Date(now.getTime() + 60 * DAY_MS).toISOString();

      const record: TownListing = {
        id: docRef.id,
        townId: data.townId,
        townName: data.townName,
        type: 'rent',
        status: 'active',
        isPinned: false,
        category: data.category,
        title: data.title,
        description: data.description,
        rentAmount: data.rentAmount,
        ...(data.depositAmount !== undefined ? { depositAmount: data.depositAmount } : {}),
        area: data.area,
        contactPhone: data.contactPhone,
        ...(data.whatsappNumber ? { whatsappNumber: data.whatsappNumber } : {}),
        images: data.images,
        ownerUid: identity.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
        ttlDeleteAt,
      };
      await docRef.set(record);
      invalidateTownHubCache(record.townId);
      return NextResponse.json(
        {
          item: toPublicTownListing(record, {
            nowMs: now.getTime(),
            viewerUid: identity.uid,
            viewerIsAdmin: isAdmin,
          }),
        },
        { status: 201 }
      );
    }

    if (data.type === 'job') {
      const expiresAt = new Date(now.getTime() + 15 * DAY_MS).toISOString();
      const ttlDeleteAt = new Date(now.getTime() + 45 * DAY_MS).toISOString();

      const record: TownListing = {
        id: docRef.id,
        townId: data.townId,
        townName: data.townName,
        type: 'job',
        status: 'active',
        isPinned: false,
        title: data.roleTitle,
        roleTitle: data.roleTitle,
        businessName: data.businessName,
        ...(data.description ? { description: data.description } : {}),
        ...(data.salaryMin !== undefined ? { salaryMin: data.salaryMin } : {}),
        ...(data.salaryMax !== undefined ? { salaryMax: data.salaryMax } : {}),
        salaryPeriod: data.salaryPeriod,
        timings: data.timings,
        area: data.area,
        contactPhone: data.contactPhone,
        ...(data.whatsappNumber ? { whatsappNumber: data.whatsappNumber } : {}),
        isUrgentHiring: data.isUrgentHiring,
        images: data.images,
        ownerUid: identity.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
        ttlDeleteAt,
      };
      await docRef.set(record);
      invalidateTownHubCache(record.townId);
      return NextResponse.json(
        {
          item: toPublicTownListing(record, {
            nowMs: now.getTime(),
            viewerUid: identity.uid,
            viewerIsAdmin: isAdmin,
          }),
        },
        { status: 201 }
      );
    }

    if (data.type === 'buy_sell') {
      const expiresAt = new Date(now.getTime() + 30 * DAY_MS).toISOString();
      const ttlDeleteAt = new Date(now.getTime() + 60 * DAY_MS).toISOString();

      const record: TownListing = {
        id: docRef.id,
        townId: data.townId,
        townName: data.townName,
        type: 'buy_sell',
        status: 'active',
        isPinned: false,
        itemCategory: data.itemCategory,
        title: data.title,
        description: data.description,
        priceAmount: data.priceAmount,
        condition: data.condition,
        area: data.area,
        contactPhone: data.contactPhone,
        ...(data.whatsappNumber ? { whatsappNumber: data.whatsappNumber } : {}),
        pickupOnly: true,
        images: data.images,
        ownerUid: identity.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
        ttlDeleteAt,
      };
      await docRef.set(record);
      invalidateTownHubCache(record.townId);
      return NextResponse.json(
        {
          item: toPublicTownListing(record, {
            nowMs: now.getTime(),
            viewerUid: identity.uid,
            viewerIsAdmin: isAdmin,
          }),
        },
        { status: 201 }
      );
    }

    if (data.type === 'event') {
      const eventMs = Date.parse(data.eventDateTime);
      const expiresAt = new Date(eventMs + 6 * 60 * 60 * 1000).toISOString();
      const ttlDeleteAt = new Date(eventMs + 30 * DAY_MS).toISOString();

      const record: TownListing = {
        id: docRef.id,
        townId: data.townId,
        townName: data.townName,
        type: 'event',
        status: 'active',
        isPinned: false,
        title: data.title,
        description: data.description,
        eventDateTime: data.eventDateTime,
        venue: data.venue,
        area: data.area,
        organizerName: data.organizerName,
        ...(data.contactPhone ? { contactPhone: data.contactPhone } : {}),
        ...(data.partnerCredit ? { partnerCredit: data.partnerCredit } : {}),
        rsvpCount: 0,
        images: data.images,
        ownerUid: identity.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
        ttlDeleteAt,
      };
      await docRef.set(record);
      invalidateTownHubCache(record.townId);
      return NextResponse.json(
        {
          item: toPublicTownListing(record, {
            nowMs: now.getTime(),
            viewerUid: identity.uid,
            viewerIsAdmin: isAdmin,
          }),
        },
        { status: 201 }
      );
    }

    if (data.type === 'alert') {
      const expiresAt = new Date(now.getTime() + 15 * DAY_MS).toISOString();
      const ttlDeleteAt = new Date(now.getTime() + 45 * DAY_MS).toISOString();

      const record: TownListing = {
        id: docRef.id,
        townId: data.townId,
        townName: data.townName,
        type: 'alert',
        status: isAdmin ? 'active' : 'pending_approval',
        isPinned: false,
        alertTag: data.alertTag,
        title: data.title,
        description: data.description,
        area: data.area,
        contactPhone: data.contactPhone,
        ...(data.whatsappNumber ? { whatsappNumber: data.whatsappNumber } : {}),
        images: data.images,
        ownerUid: identity.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
        ttlDeleteAt,
      };
      await docRef.set(record);
      invalidateTownHubCache(record.townId);
      return NextResponse.json(
        {
          item: toPublicTownListing(record, {
            nowMs: now.getTime(),
            viewerUid: identity.uid,
            viewerIsAdmin: isAdmin,
          }),
          requiresApproval: !isAdmin,
        },
        { status: 201 }
      );
    }

    // flash_deal: strictly verified store owners on 'growth' or 'power' plan
    const storeCtx = await findOwnedStoreContext(identity.uid);
    if (!storeCtx) {
      return NextResponse.json(
        {
          error: 'Only verified store owners can publish Flash Local Deals.',
          code: 'STORE_REQUIRED',
        },
        { status: 403 }
      );
    }
    if (storeCtx.planKey !== 'growth' && storeCtx.planKey !== 'power') {
      return NextResponse.json(
        {
          error: 'Flash Local Deals require a Growth or Power plan.',
          code: 'PLAN_UPGRADE_REQUIRED',
          currentPlan: storeCtx.planKey,
          requiredPlans: ['growth', 'power'],
        },
        { status: 403 }
      );
    }

    const expiresAt = getEndOfIstDayIso(now);
    const ttlDeleteAt = new Date(Date.parse(expiresAt) + 14 * DAY_MS).toISOString();
    const record: TownListing = {
      id: docRef.id,
      townId: storeCtx.cityId || data.townId,
      townName: data.townName,
      type: 'flash_deal',
      status: 'active',
      isPinned: false,
      storeId: storeCtx.storeId,
      storeName: storeCtx.storeName,
      planId: storeCtx.planKey,
      title: data.title,
      priceAmount: data.priceAmount,
      ...(data.mrpAmount !== undefined ? { mrpAmount: data.mrpAmount } : {}),
      quantityCap: data.quantityCap,
      remainingCount: data.quantityCap,
      area: data.area || storeCtx.area || data.townName,
      ...(storeCtx.contactPhone ? { contactPhone: storeCtx.contactPhone } : {}),
      ...(storeCtx.whatsappNumber ? { whatsappNumber: storeCtx.whatsappNumber } : {}),
      images: data.images,
      ownerUid: identity.uid,
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt,
      ttlDeleteAt,
    };
    await docRef.set(record);
    invalidateTownHubCache(record.townId);
    return NextResponse.json(
      {
        item: toPublicTownListing(record, {
          nowMs: now.getTime(),
          viewerUid: identity.uid,
          viewerIsAdmin: isAdmin,
        }),
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/listings POST] error:', error);
    return NextResponse.json(
      { error: 'Could not publish listing.', code: 'TOWN_HUB_WRITE_ERROR' },
      { status: 500 }
    );
  }
}
