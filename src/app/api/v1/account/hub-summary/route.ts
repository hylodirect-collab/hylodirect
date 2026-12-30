import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { isFirestoreIndexError } from '@/lib/cache/ttl-memory-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { queryUserActiveTrialPasses } from '@/lib/fitness/store.server';
import {
  FITNESS_MEMBERS_COLLECTION,
  SERVICE_BUSINESSES_COLLECTION,
  type ActivePassSummary,
  type FitnessMember,
  type ServiceBusiness,
} from '@/lib/fitness/types';
import {
  buildRenewalWhatsAppHref,
  computeDaysUntilExpiry,
} from '@/lib/fitness/validation';
import { buildGoogleMapsUrl } from '@/lib/maps';
import { isListingExpired } from '@/lib/town-hub/store.server';
import {
  TOWN_EVENT_RSVPS_COLLECTION,
  TOWN_LISTINGS_COLLECTION,
  type TownEventListing,
  type TownListing,
} from '@/lib/town-hub/types';
import { normalizeIndianPhoneDigits } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

export interface AccountMembershipItem {
  id: string;
  businessId: string;
  gymName: string;
  gymNameKn?: string;
  landmark?: string;
  planLabel: string;
  batchLabel: string;
  startDate: string;
  expiryDate: string;
  daysLeft: number;
  amountPaidInr: number;
  status: 'active' | 'expired' | 'paused';
  mapsHref: string;
  renewWhatsappHrefEn?: string;
  renewWhatsappHrefKn?: string;
}

export interface AccountTownPostItem {
  id: string;
  type: string;
  title: string;
  status: string;
  createdAt: string;
  expiresAt?: string;
}

export interface AccountHubSummaryResponse {
  memberships: AccountMembershipItem[];
  passes: ActivePassSummary[];
  posts: AccountTownPostItem[];
  hasFitnessBusiness: boolean;
}

/**
 * Lightweight, strictly bounded authenticated summary for `/account`.
 * - Zero new client listeners or Firestore rule changes.
 * - Matches `fitness_members` ONLY against the signed-in user's verified phone.
 * - Uses `.limit(10)` max per collection and batched `getAll` joins.
 * - Fails soft to empty arrays on optional secondary lookups.
 */
export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const nowMs = Date.now();
    const localeParam = req.nextUrl.searchParams.get('locale') === 'kn' ? 'kn' : 'en';

    // Resolve signed-in user's 10-digit phone for owner-scoped fitness_members match
    const authPhone = normalizeIndianPhoneDigits(identity.phone_number || '') || undefined;
    let verifiedPhone: string | undefined = authPhone;
    if (!verifiedPhone) {
      try {
        const userSnap = await adminDb.collection('users').doc(identity.uid).get();
        if (userSnap.exists) {
          const u = userSnap.data() as { phone?: string; phoneVerified?: boolean };
          if (u?.phoneVerified && u.phone) {
            verifiedPhone = normalizeIndianPhoneDigits(u.phone) || undefined;
          }
        }
      } catch {
        verifiedPhone = undefined;
      }
    }

    const rsvpBase = adminDb
      .collection(TOWN_EVENT_RSVPS_COLLECTION)
      .where('uid', '==', identity.uid);

    const [trialLeads, rsvpSnap, postsSnap, memberSnap, ownedBizSnap] = await Promise.all([
      queryUserActiveTrialPasses(identity.uid, 10).catch(() => []),
      (async () => {
        try {
          return await rsvpBase.orderBy('createdAt', 'desc').limit(10).get();
        } catch (error) {
          if (isFirestoreIndexError(error)) {
            return await rsvpBase.limit(10).get();
          }
          return null;
        }
      })().catch(() => null),
      adminDb
        .collection(TOWN_LISTINGS_COLLECTION)
        .where('ownerUid', '==', identity.uid)
        .limit(10)
        .get()
        .catch(() => null),
      verifiedPhone
        ? adminDb
            .collection(FITNESS_MEMBERS_COLLECTION)
            .where('phone', '==', verifiedPhone)
            .limit(5)
            .get()
            .catch(() => null)
        : Promise.resolve(null),
      adminDb
        .collection(SERVICE_BUSINESSES_COLLECTION)
        .where('ownerUid', '==', identity.uid)
        .limit(1)
        .get()
        .catch(() => null),
    ]);

    const passes: ActivePassSummary[] = [];
    const bizIdsToFetch = new Set<string>();

    for (const l of trialLeads) {
      if (l.businessId) bizIdsToFetch.add(l.businessId);
    }

    const rawMembers: FitnessMember[] = [];
    if (memberSnap && !memberSnap.empty) {
      for (const doc of memberSnap.docs) {
        const data = doc.data() as Partial<FitnessMember>;
        if (!data.businessId || !data.expiryDate) continue;
        rawMembers.push({
          ...(data as FitnessMember),
          id: doc.id,
        });
        bizIdsToFetch.add(data.businessId);
      }
    }

    const bizMap = new Map<string, ServiceBusiness>();
    if (bizIdsToFetch.size > 0) {
      const bizRefs = Array.from(bizIdsToFetch).map((id) =>
        adminDb.collection(SERVICE_BUSINESSES_COLLECTION).doc(id)
      );
      const bizSnaps = await adminDb.getAll(...bizRefs).catch(() => []);
      for (const snap of bizSnaps) {
        if (snap.exists) {
          bizMap.set(snap.id, { ...(snap.data() as ServiceBusiness), id: snap.id });
        }
      }
    }

    // Build Gym Trial Passes
    for (const lead of trialLeads) {
      const biz = bizMap.get(lead.businessId) ?? null;
      if (biz && biz.status === 'paused') continue;
      passes.push({
        id: `gym:${lead.id}`,
        kind: 'gym_trial',
        entityId: lead.businessId,
        title: (localeParam === 'kn' && biz?.nameKn ? biz.nameKn : biz?.name) || lead.businessName || 'Gym Trial Pass',
        subtitle: biz?.landmark || biz?.address,
        slotLabel: lead.preferredSlot,
        venueLabel: biz
          ? `${biz.landmark}${biz.address && biz.address !== biz.landmark ? ` · ${biz.address}` : ''}`
          : undefined,
        passCode: lead.passCode,
        createdAt: lead.createdAt,
      });
    }

    // Build Event RSVP Passes (batched getAll)
    if (rsvpSnap && !rsvpSnap.empty) {
      const rsvpDocs = rsvpSnap.docs
        .map((doc) => ({
          id: doc.id,
          listingId: String(doc.get('listingId') || ''),
          passCode: String(doc.get('passCode') || ''),
          createdAt: String(doc.get('createdAt') || ''),
        }))
        .filter((r) => r.listingId && r.passCode);

      if (rsvpDocs.length > 0) {
        const eventRefs = rsvpDocs.map((r) =>
          adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(r.listingId)
        );
        const eventSnaps = await adminDb.getAll(...eventRefs).catch(() => []);
        for (let i = 0; i < rsvpDocs.length; i++) {
          const r = rsvpDocs[i];
          const snap = eventSnaps[i];
          if (!snap?.exists) continue;
          const ev = snap.data() as TownEventListing;
          if (ev.type !== 'event' || isListingExpired(ev, nowMs)) continue;
          passes.push({
            id: `event:${r.id}`,
            kind: 'event_rsvp',
            entityId: r.listingId,
            title: ev.title,
            subtitle: ev.organizerName,
            slotLabel: ev.eventDateTime,
            venueLabel: ev.venue,
            passCode: r.passCode,
            createdAt: r.createdAt,
          });
        }
      }
    }

    passes.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    // Build matched Gym Memberships (never expose other members or owner notes)
    const memberships: AccountMembershipItem[] = rawMembers
      .map((m) => {
        const biz = bizMap.get(m.businessId);
        const daysLeft = computeDaysUntilExpiry(m.expiryDate);
        const gymName = biz?.name || 'Gym Membership';
        const mapsHref = buildGoogleMapsUrl({
          name: gymName,
          address: [biz?.landmark, biz?.address].filter(Boolean).join(', '),
          townName: biz?.townName || m.townId,
        });
        const waPhone = biz?.whatsapp || biz?.phone || '';
        const renewWhatsappHrefEn = waPhone
          ? buildRenewalWhatsAppHref({
              phone: waPhone,
              locale: 'en',
              gymName,
              memberName: m.name,
              expiryDate: m.expiryDate,
              planLabel: m.planLabel,
              amountInr: m.amountPaidInr,
              upiId: biz?.upiId,
            }) || undefined
          : undefined;
        const renewWhatsappHrefKn = waPhone
          ? buildRenewalWhatsAppHref({
              phone: waPhone,
              locale: 'kn',
              gymName: biz?.nameKn || gymName,
              memberName: m.name,
              expiryDate: m.expiryDate,
              planLabel: m.planLabel,
              amountInr: m.amountPaidInr,
              upiId: biz?.upiId,
            }) || undefined
          : undefined;

        return {
          id: m.id,
          businessId: m.businessId,
          gymName,
          gymNameKn: biz?.nameKn || undefined,
          landmark: biz?.landmark || biz?.address || undefined,
          planLabel: m.planLabel,
          batchLabel: m.batchLabel,
          startDate: m.startDate,
          expiryDate: m.expiryDate,
          daysLeft,
          amountPaidInr: m.amountPaidInr,
          status: m.status,
          mapsHref,
          renewWhatsappHrefEn,
          renewWhatsappHrefKn,
        };
      })
      .sort((a, b) => b.daysLeft - a.daysLeft);

    // Build user's own Town Hub posts
    const posts: AccountTownPostItem[] = [];
    if (postsSnap && !postsSnap.empty) {
      for (const doc of postsSnap.docs) {
        const d = doc.data() as Partial<TownListing>;
        const title =
          (typeof d.title === 'string' && d.title.trim()) ||
          ('roleTitle' in d && typeof d.roleTitle === 'string' ? d.roleTitle : '') ||
          d.type ||
          'Post';
        posts.push({
          id: doc.id,
          type: String(d.type || 'update'),
          title,
          status: String(d.status || 'active'),
          createdAt: String(d.createdAt || ''),
          expiresAt: typeof d.expiresAt === 'string' ? d.expiresAt : undefined,
        });
      }
      posts.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }

    const payload: AccountHubSummaryResponse = {
      memberships,
      passes: passes.slice(0, 10),
      posts: posts.slice(0, 10),
      hasFitnessBusiness: Boolean(ownedBizSnap && !ownedBizSnap.empty),
    };

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[account/hub-summary GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load account summary.', code: 'ACCOUNT_HUB_ERROR' },
      { status: 500 }
    );
  }
}
