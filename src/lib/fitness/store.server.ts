import {
  invalidateMemoryCacheTags,
  isFirestoreIndexError,
  withMemoryTtlCache,
} from '@/lib/cache/ttl-memory-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  FITNESS_MAX_PASSES_LIMIT,
  FITNESS_MAX_QUERY_LIMIT,
  FITNESS_MEMBERS_COLLECTION,
  SERVICE_BUSINESSES_COLLECTION,
  SERVICE_LEADS_COLLECTION,
  type FitnessMember,
  type FitnessMemberCounts,
  type FitnessMemberFilter,
  type PublicServiceBusiness,
  type ServiceBusiness,
  type ServiceBusinessStatus,
  type ServiceLead,
} from '@/lib/fitness/types';
import {
  buildGymContactLinks,
  getLowestMonthlyPrice,
  getTodayIstYmd,
} from '@/lib/fitness/validation';

export const FITNESS_CACHE_TAG = 'fitness-gyms';

export function fitnessTownCacheTag(townId: string): string {
  return `fitness-gyms:${townId.trim().toLowerCase()}`;
}

export function invalidateFitnessCache(townId?: string): void {
  if (townId && townId.trim()) {
    invalidateMemoryCacheTags([fitnessTownCacheTag(townId)]);
  } else {
    invalidateMemoryCacheTags([FITNESS_CACHE_TAG]);
  }
}

export function toPublicServiceBusiness(
  biz: ServiceBusiness,
  options?: { viewerUid?: string | null; viewerIsAdmin?: boolean }
): PublicServiceBusiness {
  const { ownerUid, ...rest } = biz;
  const links = buildGymContactLinks({
    name: biz.name,
    phone: biz.phone,
    whatsapp: biz.whatsapp,
    instagram: biz.instagram,
    address: biz.address,
    landmark: biz.landmark,
    townName: biz.townName || biz.townId,
  });
  const canManage = Boolean(
    options?.viewerIsAdmin || (options?.viewerUid && options.viewerUid === ownerUid)
  );
  return {
    ...rest,
    ...(links.phoneHref ? { phoneHref: links.phoneHref } : {}),
    ...(links.whatsappHref ? { whatsappHref: links.whatsappHref } : {}),
    ...(links.instagramHref ? { instagramHref: links.instagramHref } : {}),
    ...(links.mapsHref ? { mapsHref: links.mapsHref } : {}),
    lowestMonthlyInr: getLowestMonthlyPrice(biz.plans || []),
    canManage,
  };
}

/**
 * Cached public directory query for active Gyms/Fitness businesses in a town.
 * TTL: 3 minutes (within CR-55 2–5 min guardrail), strictly bounded to max 20.
 */
export async function queryActiveGymsCached(
  townId: string,
  limit = FITNESS_MAX_QUERY_LIMIT
): Promise<PublicServiceBusiness[]> {
  const cleanTownId = townId.trim().toLowerCase();
  const capped = Math.min(FITNESS_MAX_QUERY_LIMIT, Math.max(1, Math.floor(limit)));

  return withMemoryTtlCache(
    `fitness:active:${cleanTownId}:${capped}`,
    {
      ttlMs: 180_000,
      tags: [FITNESS_CACHE_TAG, fitnessTownCacheTag(cleanTownId)],
    },
    async () => {
      const base = adminDb
        .collection(SERVICE_BUSINESSES_COLLECTION)
        .where('townId', '==', cleanTownId)
        .where('category', '==', 'gym_fitness')
        .where('status', '==', 'active');

      let snap: FirebaseFirestore.QuerySnapshot;
      try {
        snap = await base.orderBy('updatedAt', 'desc').limit(capped).get();
      } catch (error) {
        if (!isFirestoreIndexError(error)) throw error;
        snap = await base.limit(capped).get();
      }

      const items = snap.docs
        .map((doc) => {
          const raw = {
            ...(doc.data() as Omit<ServiceBusiness, 'id'>),
            id: doc.id,
          } as ServiceBusiness;
          return toPublicServiceBusiness(raw);
        })
        .sort((a, b) => {
          // Verified first, then latest updated
          const vDiff = Number(Boolean(b.isVerified)) - Number(Boolean(a.isVerified));
          if (vDiff !== 0) return vDiff;
          return (b.updatedAt || '').localeCompare(a.updatedAt || '');
        });

      return items;
    }
  );
}

export async function queryGymsForAdmin(
  townId: string,
  status?: ServiceBusinessStatus,
  limit = FITNESS_MAX_QUERY_LIMIT
): Promise<Array<PublicServiceBusiness & { ownerUid: string }>> {
  const cleanTownId = townId.trim().toLowerCase();
  const capped = Math.min(FITNESS_MAX_QUERY_LIMIT, Math.max(1, Math.floor(limit)));

  let q: FirebaseFirestore.Query = adminDb
    .collection(SERVICE_BUSINESSES_COLLECTION)
    .where('townId', '==', cleanTownId);
  if (status) q = q.where('status', '==', status);

  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    snap = await q.orderBy('updatedAt', 'desc').limit(capped).get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await q.limit(capped).get();
  }

  return snap.docs
    .map((doc) => {
      const raw = {
        ...(doc.data() as Omit<ServiceBusiness, 'id'>),
        id: doc.id,
      } as ServiceBusiness;
      return {
        ...toPublicServiceBusiness(raw, { viewerIsAdmin: true }),
        ownerUid: raw.ownerUid,
      };
    })
    .sort((a, b) => {
      // Pending items surface at top of Admin queue
      const pDiff = Number(b.status === 'pending') - Number(a.status === 'pending');
      if (pDiff !== 0) return pDiff;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
}

export async function queryOwnerGyms(
  ownerUid: string,
  limit = 10
): Promise<PublicServiceBusiness[]> {
  if (!ownerUid) return [];
  const capped = Math.min(20, Math.max(1, Math.floor(limit)));
  const base = adminDb
    .collection(SERVICE_BUSINESSES_COLLECTION)
    .where('ownerUid', '==', ownerUid);

  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    snap = await base.orderBy('updatedAt', 'desc').limit(capped).get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await base.limit(capped).get();
  }

  return snap.docs
    .map((doc) => {
      const raw = {
        ...(doc.data() as Omit<ServiceBusiness, 'id'>),
        id: doc.id,
      } as ServiceBusiness;
      return toPublicServiceBusiness(raw, { viewerUid: ownerUid });
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function queryBusinessLeads(
  businessId: string,
  limit = FITNESS_MAX_QUERY_LIMIT
): Promise<ServiceLead[]> {
  const capped = Math.min(FITNESS_MAX_QUERY_LIMIT, Math.max(1, Math.floor(limit)));
  const base = adminDb
    .collection(SERVICE_LEADS_COLLECTION)
    .where('businessId', '==', businessId);

  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    snap = await base.orderBy('createdAt', 'desc').limit(capped).get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await base.limit(capped).get();
  }

  return snap.docs
    .map((doc) => ({
      ...(doc.data() as Omit<ServiceLead, 'id'>),
      id: doc.id,
    }))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function queryUserActiveTrialPasses(
  userUid: string,
  limit = FITNESS_MAX_PASSES_LIMIT
): Promise<ServiceLead[]> {
  if (!userUid) return [];
  const capped = Math.min(FITNESS_MAX_PASSES_LIMIT, Math.max(1, Math.floor(limit)));
  const base = adminDb
    .collection(SERVICE_LEADS_COLLECTION)
    .where('userUid', '==', userUid)
    .where('status', '==', 'booked');

  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    snap = await base.orderBy('createdAt', 'desc').limit(capped).get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await base.limit(capped).get();
  }

  return snap.docs
    .map((doc) => ({
      ...(doc.data() as Omit<ServiceLead, 'id'>),
      id: doc.id,
    }))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/**
 * Bounded owner-scoped query for `fitness_members` (.limit(20) + cursor pagination).
 * Computes compact Active / Expiring (7d) / Expired KPI counts using Firestore `.count()`.
 */
export async function queryFitnessMembersPage(input: {
  businessId: string;
  ownerUid: string;
  filter: FitnessMemberFilter;
  cursor?: string | null;
  limit?: number;
}): Promise<{
  items: FitnessMember[];
  nextCursor: string | null;
  counts: FitnessMemberCounts;
}> {
  const capped = Math.min(FITNESS_MAX_QUERY_LIMIT, Math.max(1, Math.floor(input.limit ?? FITNESS_MAX_QUERY_LIMIT)));
  const todayYmd = getTodayIstYmd();
  // Add 7 days via UTC calendar math
  const sevenDaysLaterYmd = (() => {
    const d = new Date(`${todayYmd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 7);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  })();

  const baseCol = adminDb
    .collection(FITNESS_MEMBERS_COLLECTION)
    .where('businessId', '==', input.businessId)
    .where('ownerUid', '==', input.ownerUid);

  // Cheap server-side KPI counts (only on page 1)
  const counts: FitnessMemberCounts = { active: 0, expiring7d: 0, expired: 0 };
  if (!input.cursor) {
    try {
      const [activeSnap, expiringSnap, expiredSnap] = await Promise.all([
        baseCol.where('status', '==', 'active').count().get(),
        baseCol
          .where('status', '==', 'active')
          .where('expiryDate', '>=', todayYmd)
          .where('expiryDate', '<=', sevenDaysLaterYmd)
          .count()
          .get(),
        baseCol.where('expiryDate', '<', todayYmd).count().get(),
      ]);
      counts.active = activeSnap.data().count;
      counts.expiring7d = expiringSnap.data().count;
      counts.expired = expiredSnap.data().count;
    } catch {
      // Fallback: leave zero if composite index still building; list still loads safely below
    }
  }

  let q: FirebaseFirestore.Query = baseCol;
  if (input.filter === 'paused') {
    q = q.where('status', '==', 'paused');
  } else if (input.filter === 'expired') {
    q = q.where('status', 'in', ['active', 'expired']).where('expiryDate', '<', todayYmd);
  } else if (input.filter === 'expiring') {
    q = q
      .where('status', '==', 'active')
      .where('expiryDate', '>=', todayYmd)
      .where('expiryDate', '<=', sevenDaysLaterYmd);
  } else {
    q = q.where('status', '==', 'active');
  }

  let snap: FirebaseFirestore.QuerySnapshot;
  try {
    let ordered = q.orderBy('expiryDate', 'asc').limit(capped + 1);
    if (input.cursor) {
      const cursorSnap = await adminDb
        .collection(FITNESS_MEMBERS_COLLECTION)
        .doc(input.cursor)
        .get();
      if (cursorSnap.exists) {
        ordered = ordered.startAfter(cursorSnap);
      }
    }
    snap = await ordered.get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    snap = await baseCol.limit(capped + 1).get();
  }

  let rawDocs = snap.docs.map((doc) => ({
    ...(doc.data() as Omit<FitnessMember, 'id'>),
    id: doc.id,
  })) as FitnessMember[];

  // In-memory filter safety if composite index fallback ran
  rawDocs = rawDocs.filter((m) => {
    if (input.filter === 'paused') return m.status === 'paused';
    if (input.filter === 'expired') return m.status !== 'paused' && m.expiryDate < todayYmd;
    if (input.filter === 'expiring') {
      return m.status === 'active' && m.expiryDate >= todayYmd && m.expiryDate <= sevenDaysLaterYmd;
    }
    return m.status === 'active';
  });

  rawDocs.sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''));

  const hasMore = rawDocs.length > capped;
  const pageItems = hasMore ? rawDocs.slice(0, capped) : rawDocs;
  const nextCursor = hasMore ? pageItems[pageItems.length - 1]?.id ?? null : null;

  return { items: pageItems, nextCursor, counts };
}
