import { adminDb } from '@/lib/firebase/admin';
import { resolveEffectivePlan, type SellerPlan, type StorePlanLike } from '@/lib/plans/entitlements';
import {
  TOWN_HUB_MAX_PAGE_SIZE,
  TOWN_LISTINGS_COLLECTION,
  type CanonicalPlanKey,
  type PublicTownListing,
  type TownListing,
  type TownListingType,
  type TownPulseSummary,
} from '@/lib/town-hub/types';
import { buildPhoneHref, buildWhatsAppHref } from '@/lib/town-hub/validation';

function mapSellerPlanToCanonical(plan: SellerPlan): CanonicalPlanKey {
  if (plan === 'POWER') return 'power';
  if (plan === 'GROWTH') return 'growth';
  return 'starter';
}

export function isListingExpired(
  listing: Pick<TownListing, 'status' | 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  if (listing.status !== 'active') return true;
  const expMs = Date.parse(listing.expiresAt || '');
  return Number.isFinite(expMs) && expMs <= nowMs;
}

export function toPublicTownListing(
  listing: TownListing,
  options?: {
    nowMs?: number;
    viewerUid?: string | null;
    viewerIsAdmin?: boolean;
  }
): PublicTownListing {
  const nowMs = options?.nowMs ?? Date.now();
  const expired = isListingExpired(listing, nowMs);
  const { ownerUid, ...rest } = listing;
  const canManage = Boolean(
    options?.viewerIsAdmin || (options?.viewerUid && options.viewerUid === ownerUid)
  );

  let phoneHref: string | undefined;
  let whatsappHref: string | undefined;

  if (!expired) {
    if (listing.type === 'rent') {
      phoneHref = buildPhoneHref(listing.contactPhone);
      whatsappHref = buildWhatsAppHref(
        listing.whatsappNumber || listing.contactPhone,
        `Hi, I saw "${listing.title}" (${listing.area}) on HyloDirect Town Hub.`
      );
    } else if (listing.type === 'flash_deal') {
      phoneHref = buildPhoneHref(listing.contactPhone);
      whatsappHref = buildWhatsAppHref(
        listing.whatsappNumber || listing.contactPhone,
        `Hi, is the flash deal "${listing.title}" at ${listing.storeName} still available?`
      );
    } else if (listing.type === 'job') {
      phoneHref = buildPhoneHref(listing.contactPhone);
      whatsappHref = buildWhatsAppHref(
        listing.whatsappNumber || listing.contactPhone,
        `Hi, I am interested in the "${listing.roleTitle}" opening at ${listing.businessName} posted on HyloDirect Town Hub.`
      );
    }
  }

  return {
    ...rest,
    status: expired && listing.status === 'active' ? 'expired' : listing.status,
    isInactive: expired,
    ...(phoneHref ? { phoneHref } : {}),
    ...(whatsappHref ? { whatsappHref } : {}),
    canManage,
  } as PublicTownListing;
}

export async function queryActiveTownListings(input: {
  townId: string;
  type: TownListingType;
  limit?: number;
  viewerUid?: string | null;
  viewerIsAdmin?: boolean;
  includeAllForAdmin?: boolean;
}): Promise<PublicTownListing[]> {
  const cappedLimit = Math.min(
    TOWN_HUB_MAX_PAGE_SIZE,
    Math.max(1, Math.floor(input.limit ?? TOWN_HUB_MAX_PAGE_SIZE))
  );
  const nowMs = Date.now();

  let q = adminDb
    .collection(TOWN_LISTINGS_COLLECTION)
    .where('townId', '==', input.townId)
    .where('type', '==', input.type);

  if (!(input.includeAllForAdmin && input.viewerIsAdmin)) {
    q = q.where('status', '==', 'active');
  }

  const snap = await q
    .orderBy('isPinned', 'desc')
    .orderBy('createdAt', 'desc')
    .limit(cappedLimit)
    .get();

  const items: PublicTownListing[] = [];
  for (const doc of snap.docs) {
    const raw = { ...(doc.data() as Omit<TownListing, 'id'>), id: doc.id } as TownListing;
    if (!(input.includeAllForAdmin && input.viewerIsAdmin) && isListingExpired(raw, nowMs)) {
      continue;
    }
    items.push(
      toPublicTownListing(raw, {
        nowMs,
        viewerUid: input.viewerUid,
        viewerIsAdmin: input.viewerIsAdmin,
      })
    );
  }
  return items;
}

export async function queryFlaggedTownListings(
  townId?: string
): Promise<PublicTownListing[]> {
  const nowMs = Date.now();
  let q: FirebaseFirestore.Query = adminDb
    .collection(TOWN_LISTINGS_COLLECTION)
    .where('status', '==', 'under_review');
  if (townId) {
    q = q.where('townId', '==', townId);
  }
  const snap = await q.orderBy('updatedAt', 'desc').limit(30).get();
  return snap.docs.map((doc) => {
    const raw = { ...(doc.data() as Omit<TownListing, 'id'>), id: doc.id } as TownListing;
    return toPublicTownListing(raw, { nowMs, viewerIsAdmin: true });
  });
}

export async function getTownPulseSummary(townId: string): Promise<TownPulseSummary> {
  const nowMs = Date.now();
  const [updatesSnap, dealsSnap, jobsSnap] = await Promise.all([
    adminDb
      .collection(TOWN_LISTINGS_COLLECTION)
      .where('townId', '==', townId)
      .where('type', '==', 'update')
      .where('status', '==', 'active')
      .orderBy('isPinned', 'desc')
      .orderBy('createdAt', 'desc')
      .limit(TOWN_HUB_MAX_PAGE_SIZE)
      .get(),
    adminDb
      .collection(TOWN_LISTINGS_COLLECTION)
      .where('townId', '==', townId)
      .where('type', '==', 'flash_deal')
      .where('status', '==', 'active')
      .orderBy('isPinned', 'desc')
      .orderBy('createdAt', 'desc')
      .limit(TOWN_HUB_MAX_PAGE_SIZE)
      .get(),
    adminDb
      .collection(TOWN_LISTINGS_COLLECTION)
      .where('townId', '==', townId)
      .where('type', '==', 'job')
      .where('status', '==', 'active')
      .orderBy('isPinned', 'desc')
      .orderBy('createdAt', 'desc')
      .limit(TOWN_HUB_MAX_PAGE_SIZE)
      .get(),
  ]);

  let activeUpdatesCount = 0;
  let urgentUpdatesCount = 0;
  let advisoryUpdatesCount = 0;
  let latestUpdatedAt: string | null = null;

  for (const doc of updatesSnap.docs) {
    const data = doc.data() as TownListing;
    if (isListingExpired(data, nowMs)) continue;
    activeUpdatesCount += 1;
    if (data.type === 'update') {
      if (data.category === 'Traffic' || data.category === 'Power') {
        advisoryUpdatesCount += 1;
      }
      if (data.isPinned && data.category === 'Power') {
        urgentUpdatesCount += 1;
      }
    }
    if (!latestUpdatedAt || (data.updatedAt && data.updatedAt > latestUpdatedAt)) {
      latestUpdatedAt = data.updatedAt || data.createdAt || null;
    }
  }

  let activeFlashDealsCount = 0;
  for (const doc of dealsSnap.docs) {
    const data = doc.data() as TownListing;
    if (isListingExpired(data, nowMs)) continue;
    activeFlashDealsCount += 1;
    if (!latestUpdatedAt || (data.updatedAt && data.updatedAt > latestUpdatedAt)) {
      latestUpdatedAt = data.updatedAt || data.createdAt || null;
    }
  }

  let activeJobsCount = 0;
  for (const doc of jobsSnap.docs) {
    const data = doc.data() as TownListing;
    if (isListingExpired(data, nowMs)) continue;
    activeJobsCount += 1;
    if (!latestUpdatedAt || (data.updatedAt && data.updatedAt > latestUpdatedAt)) {
      latestUpdatedAt = data.updatedAt || data.createdAt || null;
    }
  }

  return {
    townId,
    activeUpdatesCount,
    activeFlashDealsCount,
    activeJobsCount,
    urgentUpdatesCount,
    advisoryUpdatesCount,
    latestUpdatedAt,
  };
}

export interface OwnedStoreContext {
  storeId: string;
  storeName: string;
  cityId: string;
  area: string;
  contactPhone?: string;
  whatsappNumber?: string;
  planKey: CanonicalPlanKey;
}

export async function findOwnedStoreContext(
  ownerUid: string
): Promise<OwnedStoreContext | null> {
  if (!ownerUid) return null;

  const directSnap = await adminDb.collection('stores').doc(ownerUid).get();
  let docSnap = directSnap.exists ? directSnap : null;

  if (!docSnap) {
    const ownedSnap = await adminDb
      .collection('stores')
      .where('ownerUid', '==', ownerUid)
      .limit(1)
      .get();
    if (!ownedSnap.empty) {
      docSnap = ownedSnap.docs[0];
    }
  }

  if (!docSnap || !docSnap.exists) return null;
  const data = (docSnap.data() || {}) as Record<string, unknown> & StorePlanLike;
  const nameRaw = data.name;
  const storeName =
    typeof nameRaw === 'string'
      ? nameRaw
      : nameRaw && typeof nameRaw === 'object'
        ? String((nameRaw as { en?: unknown }).en || docSnap.id)
        : docSnap.id;
  const plan = resolveEffectivePlan(data);

  return {
    storeId: docSnap.id,
    storeName: storeName.trim() || docSnap.id,
    cityId: typeof data.cityId === 'string' ? data.cityId.trim().toLowerCase() : '',
    area:
      typeof data.area === 'string' && data.area.trim()
        ? data.area.trim()
        : typeof data.address === 'string'
          ? data.address.trim().slice(0, 80)
          : '',
    contactPhone: typeof data.phone === 'string' ? data.phone : undefined,
    whatsappNumber:
      typeof data.whatsappNumber === 'string'
        ? data.whatsappNumber
        : typeof data.phone === 'string'
          ? data.phone
          : undefined,
    planKey: mapSellerPlanToCanonical(plan),
  };
}
