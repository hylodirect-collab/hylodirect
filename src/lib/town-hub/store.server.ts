import {
  invalidateMemoryCacheTags,
  isFirestoreIndexError,
  withMemoryTtlCache,
} from '@/lib/cache/ttl-memory-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { resolveEffectivePlan, type SellerPlan, type StorePlanLike } from '@/lib/plans/entitlements';
import { getPlatformPaymentConfig } from '@/lib/platform/payments-config.server';
import {
  TOWN_EVENT_RSVPS_COLLECTION,
  TOWN_HUB_DEFAULT_PIN_FEE_INR,
  TOWN_HUB_MAX_PAGE_SIZE,
  TOWN_HUB_MAX_PIN_FEE_INR,
  TOWN_HUB_MIN_PIN_FEE_INR,
  TOWN_HUB_PIN_DAYS,
  TOWN_LISTING_FEEDBACK_COLLECTION,
  TOWN_LISTINGS_COLLECTION,
  TOWN_PIN_REQUESTS_COLLECTION,
  type CanonicalPlanKey,
  type PublicTownListing,
  type TownFeedbackVote,
  type TownListing,
  type TownListingType,
  type TownPinPaymentInfo,
  type TownPinRequest,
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

export function isListingPinnedActive(
  listing: Pick<TownListing, 'isPinned' | 'pinnedUntil'>,
  nowMs = Date.now()
): boolean {
  if (!listing.isPinned) return false;
  if (!listing.pinnedUntil) return true;
  const untilMs = Date.parse(listing.pinnedUntil);
  return !Number.isFinite(untilMs) || untilMs > nowMs;
}

export function toPublicTownListing(
  listing: TownListing,
  options?: {
    nowMs?: number;
    viewerUid?: string | null;
    viewerIsAdmin?: boolean;
    rsvpPassCode?: string | null;
    myFeedbackVote?: TownFeedbackVote | null;
  }
): PublicTownListing {
  const nowMs = options?.nowMs ?? Date.now();
  const expired = isListingExpired(listing, nowMs);
  const pinnedActive = isListingPinnedActive(listing, nowMs);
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
    } else if (listing.type === 'buy_sell') {
      phoneHref = buildPhoneHref(listing.contactPhone);
      whatsappHref = buildWhatsAppHref(
        listing.whatsappNumber || listing.contactPhone,
        `Hi, is "${listing.title}" (${listing.area}) still available for face-to-face pickup?`
      );
    } else if (listing.type === 'event') {
      phoneHref = buildPhoneHref(listing.contactPhone);
      whatsappHref = buildWhatsAppHref(
        listing.contactPhone,
        `Hi, I have a question about "${listing.title}" at ${listing.venue}.`
      );
    } else if (listing.type === 'alert') {
      phoneHref = buildPhoneHref(listing.contactPhone);
      whatsappHref = buildWhatsAppHref(
        listing.whatsappNumber || listing.contactPhone,
        `Hi, I saw your ${listing.alertTag} alert "${listing.title}" on HyloDirect Town Hub.`
      );
    }
  }

  return {
    ...rest,
    isPinned: pinnedActive,
    status: expired && listing.status === 'active' ? 'expired' : listing.status,
    isInactive: expired,
    ...(phoneHref ? { phoneHref } : {}),
    ...(whatsappHref ? { whatsappHref } : {}),
    ...(options?.rsvpPassCode
      ? { hasRsvped: true, myRsvpPassCode: options.rsvpPassCode }
      : {}),
    ...(options?.myFeedbackVote !== undefined
      ? { myFeedbackVote: options.myFeedbackVote }
      : {}),
    canManage,
  } as PublicTownListing;
}

export const TOWN_HUB_SUMMARY_CACHE_TAG = 'town-hub-summary';

export function townHubSummaryTag(townId: string): string {
  return `town-hub-summary:${townId.trim().toLowerCase()}`;
}

export function invalidateTownHubCache(townId?: string): void {
  if (townId && townId.trim()) {
    invalidateMemoryCacheTags([townHubSummaryTag(townId)]);
  } else {
    invalidateMemoryCacheTags([TOWN_HUB_SUMMARY_CACHE_TAG]);
  }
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
  const isAdminAll = Boolean(input.includeAllForAdmin && input.viewerIsAdmin);

  let q = adminDb
    .collection(TOWN_LISTINGS_COLLECTION)
    .where('townId', '==', input.townId)
    .where('type', '==', input.type);

  if (!isAdminAll) {
    q = q.where('status', '==', 'active');
  }

  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    // Avoid requiring the (townId, type, isPinned, createdAt) composite index on admin includeAll queries
    // before deployment; always guard against FAILED_PRECONDITION index errors.
    snap = isAdminAll
      ? await q.limit(cappedLimit).get()
      : await q
          .orderBy('isPinned', 'desc')
          .orderBy('createdAt', 'desc')
          .limit(cappedLimit)
          .get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await q.limit(cappedLimit).get();
  }

  const rawItems: TownListing[] = [];
  for (const doc of snap.docs) {
    const raw = { ...(doc.data() as Omit<TownListing, 'id'>), id: doc.id } as TownListing;
    if (!(input.includeAllForAdmin && input.viewerIsAdmin) && isListingExpired(raw, nowMs)) {
      continue;
    }
    rawItems.push(raw);
  }

  // If viewer is signed in and browsing events, look up their deterministic RSVP docs in one batched getAll
  const rsvpMap = new Map<string, string>();
  if (input.type === 'event' && input.viewerUid && rawItems.length > 0) {
    const refs = rawItems.map((ev) =>
      adminDb.collection(TOWN_EVENT_RSVPS_COLLECTION).doc(`${ev.id}_${input.viewerUid}`)
    );
    const rsvpSnaps = await adminDb.getAll(...refs);
    for (let i = 0; i < rsvpSnaps.length; i++) {
      const s = rsvpSnaps[i];
      if (s.exists) {
        const code = String(s.get('passCode') || '');
        if (code) rsvpMap.set(rawItems[i].id, code);
      }
    }
  }

  // If viewer is signed in and browsing updates, look up their feedback votes in one batched getAll
  const feedbackMap = new Map<string, TownFeedbackVote>();
  if (input.type === 'update' && input.viewerUid && rawItems.length > 0) {
    const refs = rawItems.map((upd) =>
      adminDb.collection(TOWN_LISTING_FEEDBACK_COLLECTION).doc(`${upd.id}_${input.viewerUid}`)
    );
    const feedbackSnaps = await adminDb.getAll(...refs);
    for (let i = 0; i < feedbackSnaps.length; i++) {
      const s = feedbackSnaps[i];
      if (s.exists) {
        const v = s.get('vote');
        if (v === 'helpful' || v === 'not_helpful') {
          feedbackMap.set(rawItems[i].id, v);
        }
      }
    }
  }

  const mapped = rawItems.map((raw) =>
    toPublicTownListing(raw, {
      nowMs,
      viewerUid: input.viewerUid,
      viewerIsAdmin: input.viewerIsAdmin,
      rsvpPassCode: rsvpMap.get(raw.id) ?? null,
      myFeedbackVote: input.type === 'update' ? (feedbackMap.get(raw.id) ?? null) : undefined,
    })
  );

  // Ensure active pinned items remain sorted ahead of unpinned items even if an expired pin awaits cron cleanup
  mapped.sort((a, b) => {
    const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
    if (pinDiff !== 0) return pinDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  return mapped;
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
  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    snap = await q.orderBy('updatedAt', 'desc').limit(30).get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await q.limit(30).get();
  }
  return snap.docs
    .map((doc) => {
      const raw = { ...(doc.data() as Omit<TownListing, 'id'>), id: doc.id } as TownListing;
      return toPublicTownListing(raw, { nowMs, viewerIsAdmin: true });
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function queryPendingAlerts(
  townId?: string
): Promise<PublicTownListing[]> {
  const nowMs = Date.now();
  let q: FirebaseFirestore.Query = adminDb
    .collection(TOWN_LISTINGS_COLLECTION)
    .where('status', '==', 'pending_approval');
  if (townId) {
    q = q.where('townId', '==', townId);
  }
  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    snap = await q.orderBy('updatedAt', 'desc').limit(30).get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await q.limit(30).get();
  }
  return snap.docs
    .map((doc) => {
      const raw = { ...(doc.data() as Omit<TownListing, 'id'>), id: doc.id } as TownListing;
      return toPublicTownListing(raw, { nowMs, viewerIsAdmin: true });
    })
    .filter((item) => item.type === 'alert')
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function queryActiveAlertsForAdmin(
  townId: string
): Promise<PublicTownListing[]> {
  const nowMs = Date.now();
  const q = adminDb
    .collection(TOWN_LISTINGS_COLLECTION)
    .where('townId', '==', townId)
    .where('type', '==', 'alert')
    .where('status', '==', 'active');
  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    snap = await q
      .orderBy('isPinned', 'desc')
      .orderBy('createdAt', 'desc')
      .limit(30)
      .get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await q.limit(30).get();
  }
  return snap.docs
    .map((doc) => {
      const raw = { ...(doc.data() as Omit<TownListing, 'id'>), id: doc.id } as TownListing;
      return raw;
    })
    .filter((raw) => !isListingExpired(raw, nowMs))
    .map((raw) => toPublicTownListing(raw, { nowMs, viewerIsAdmin: true }))
    .sort((a, b) => {
      const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
      if (pinDiff !== 0) return pinDiff;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
}

export async function queryPendingPinRequests(
  townId?: string
): Promise<TownPinRequest[]> {
  let q: FirebaseFirestore.Query = adminDb
    .collection(TOWN_PIN_REQUESTS_COLLECTION)
    .where('status', '==', 'pending');
  if (townId) {
    q = q.where('townId', '==', townId);
  }
  const snap = await q.orderBy('createdAt', 'desc').limit(30).get();
  return snap.docs.map((doc) => ({
    ...(doc.data() as Omit<TownPinRequest, 'id'>),
    id: doc.id,
  }));
}

export async function getTownHubPinPaymentInfo(): Promise<TownPinPaymentInfo> {
  const [payCfg, globalSnap] = await Promise.all([
    getPlatformPaymentConfig(),
    adminDb.collection('platform_settings').doc('global').get(),
  ]);
  const globalPayments =
    globalSnap.exists &&
    globalSnap.get('payments') &&
    typeof globalSnap.get('payments') === 'object'
      ? (globalSnap.get('payments') as Record<string, unknown>)
      : null;

  const qrRaw =
    (typeof globalPayments?.qrImageUrl === 'string' && globalPayments.qrImageUrl.trim()) ||
    (typeof globalPayments?.upiQrImageUrl === 'string' && globalPayments.upiQrImageUrl.trim()) ||
    '';
  const qrImageUrl = qrRaw.startsWith('https://') ? qrRaw : undefined;

  const rawFee = globalSnap.exists ? Number(globalSnap.get('townHubPinFeeInr')) : NaN;
  const feeInr =
    Number.isFinite(rawFee) && rawFee >= TOWN_HUB_MIN_PIN_FEE_INR && rawFee <= TOWN_HUB_MAX_PIN_FEE_INR
      ? Math.round(rawFee)
      : TOWN_HUB_DEFAULT_PIN_FEE_INR;

  return {
    isConfigured: payCfg.isConfigured,
    upiId: payCfg.upiId,
    upiName: payCfg.upiName,
    ...(qrImageUrl ? { qrImageUrl } : {}),
    feeInr,
    pinDays: TOWN_HUB_PIN_DAYS,
  };
}

const SUMMARY_PROJECTION_FIELDS = [
  'type',
  'category',
  'status',
  'expiresAt',
  'isPinned',
  'pinnedUntil',
  'updatedAt',
  'createdAt',
] as const;

async function querySummaryTypeDocs(townId: string, type: TownListingType) {
  const base = adminDb
    .collection(TOWN_LISTINGS_COLLECTION)
    .where('townId', '==', townId)
    .where('type', '==', type)
    .where('status', '==', 'active')
    .select(...SUMMARY_PROJECTION_FIELDS);
  try {
    return await base
      .orderBy('isPinned', 'desc')
      .orderBy('createdAt', 'desc')
      .limit(TOWN_HUB_MAX_PAGE_SIZE)
      .get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    return await base.limit(TOWN_HUB_MAX_PAGE_SIZE).get();
  }
}

export async function getTownPulseSummary(townId: string): Promise<TownPulseSummary> {
  const cleanTownId = townId.trim().toLowerCase();
  return withMemoryTtlCache(
    `town-pulse-summary:${cleanTownId}`,
    {
      ttlMs: 90_000,
      tags: [TOWN_HUB_SUMMARY_CACHE_TAG, townHubSummaryTag(cleanTownId)],
    },
    async () => {
      const nowMs = Date.now();
      const [updatesSnap, dealsSnap, jobsSnap, eventsSnap, alertsSnap] = await Promise.all([
        querySummaryTypeDocs(cleanTownId, 'update'),
        querySummaryTypeDocs(cleanTownId, 'flash_deal'),
        querySummaryTypeDocs(cleanTownId, 'job'),
        querySummaryTypeDocs(cleanTownId, 'event'),
        querySummaryTypeDocs(cleanTownId, 'alert'),
      ]);

      let activeUpdatesCount = 0;
      let urgentUpdatesCount = 0;
      let advisoryUpdatesCount = 0;
      let latestUpdatedAt: string | null = null;

      const trackLatest = (data: TownListing) => {
        if (!latestUpdatedAt || (data.updatedAt && data.updatedAt > latestUpdatedAt)) {
          latestUpdatedAt = data.updatedAt || data.createdAt || null;
        }
      };

      for (const doc of updatesSnap.docs) {
        const data = doc.data() as TownListing;
        if (isListingExpired(data, nowMs)) continue;
        activeUpdatesCount += 1;
        if (data.type === 'update') {
          if (data.category === 'Traffic' || data.category === 'Power') {
            advisoryUpdatesCount += 1;
          }
          if (isListingPinnedActive(data, nowMs) && data.category === 'Power') {
            urgentUpdatesCount += 1;
          }
        }
        trackLatest(data);
      }

      let activeFlashDealsCount = 0;
      for (const doc of dealsSnap.docs) {
        const data = doc.data() as TownListing;
        if (isListingExpired(data, nowMs)) continue;
        activeFlashDealsCount += 1;
        trackLatest(data);
      }

      let activeJobsCount = 0;
      for (const doc of jobsSnap.docs) {
        const data = doc.data() as TownListing;
        if (isListingExpired(data, nowMs)) continue;
        activeJobsCount += 1;
        trackLatest(data);
      }

      let activeEventsCount = 0;
      for (const doc of eventsSnap.docs) {
        const data = doc.data() as TownListing;
        if (isListingExpired(data, nowMs)) continue;
        activeEventsCount += 1;
        trackLatest(data);
      }

      let activeUrgentAlertsCount = 0;
      const activeAlertIds: string[] = [];
      for (const doc of alertsSnap.docs) {
        const data = doc.data() as TownListing;
        if (isListingExpired(data, nowMs)) continue;
        if (data.type === 'alert') {
          activeUrgentAlertsCount += 1;
          urgentUpdatesCount += 1;
          activeAlertIds.push(doc.id);
        }
        trackLatest(data);
      }

      return {
        townId: cleanTownId,
        activeUpdatesCount,
        activeFlashDealsCount,
        activeJobsCount,
        activeEventsCount,
        activeUrgentAlertsCount,
        activeAlertIds,
        urgentUpdatesCount,
        advisoryUpdatesCount,
        latestUpdatedAt,
      };
    }
  );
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
