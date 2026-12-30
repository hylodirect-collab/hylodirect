import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { isFirestoreIndexError } from '@/lib/cache/ttl-memory-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { queryUserActiveTrialPasses } from '@/lib/fitness/store.server';
import {
  SERVICE_BUSINESSES_COLLECTION,
  type ActivePassSummary,
  type ServiceBusiness,
} from '@/lib/fitness/types';
import { isListingExpired } from '@/lib/town-hub/store.server';
import {
  TOWN_EVENT_RSVPS_COLLECTION,
  TOWN_LISTINGS_COLLECTION,
  type TownEventListing,
} from '@/lib/town-hub/types';

export const dynamic = 'force-dynamic';

/**
 * Returns the signed-in user's active Gym Free Trial Passes and Event RSVP Passes
 * for the "Your Active Passes" top rail in Town Hub & Gyms.
 * Strictly bounded (.limit(10) per collection) with batched getAll joins.
 */
export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const nowMs = Date.now();

    const rsvpBase = adminDb
      .collection(TOWN_EVENT_RSVPS_COLLECTION)
      .where('uid', '==', identity.uid);

    const [trialLeads, rsvpSnap] = await Promise.all([
      queryUserActiveTrialPasses(identity.uid, 10),
      (async () => {
        try {
          return await rsvpBase.orderBy('createdAt', 'desc').limit(10).get();
        } catch (error) {
          if (!isFirestoreIndexError(error)) throw error;
          return await rsvpBase.limit(10).get();
        }
      })(),
    ]);

    const passes: ActivePassSummary[] = [];

    // Join Gym Trial Passes with business venue info (single batched getAll)
    if (trialLeads.length > 0) {
      const gymRefs = trialLeads.map((l) =>
        adminDb.collection(SERVICE_BUSINESSES_COLLECTION).doc(l.businessId)
      );
      const gymSnaps = await adminDb.getAll(...gymRefs);
      for (let i = 0; i < trialLeads.length; i++) {
        const lead = trialLeads[i];
        const snap = gymSnaps[i];
        const biz = snap.exists ? (snap.data() as ServiceBusiness) : null;
        if (biz && biz.status === 'paused') continue;
        passes.push({
          id: `gym:${lead.id}`,
          kind: 'gym_trial',
          entityId: lead.businessId,
          title: biz?.name || lead.businessName || 'Gym Trial Pass',
          subtitle: biz?.landmark || biz?.address,
          slotLabel: lead.preferredSlot,
          venueLabel: biz ? `${biz.landmark}${biz.address && biz.address !== biz.landmark ? ` · ${biz.address}` : ''}` : undefined,
          passCode: lead.passCode,
          createdAt: lead.createdAt,
        });
      }
    }

    // Join Event RSVP Passes with active events (single batched getAll)
    if (!rsvpSnap.empty) {
      const rsvpDocs = rsvpSnap.docs.map((doc) => ({
        id: doc.id,
        listingId: String(doc.get('listingId') || ''),
        passCode: String(doc.get('passCode') || ''),
        createdAt: String(doc.get('createdAt') || ''),
      })).filter((r) => r.listingId && r.passCode);

      if (rsvpDocs.length > 0) {
        const eventRefs = rsvpDocs.map((r) =>
          adminDb.collection(TOWN_LISTINGS_COLLECTION).doc(r.listingId)
        );
        const eventSnaps = await adminDb.getAll(...eventRefs);
        for (let i = 0; i < rsvpDocs.length; i++) {
          const r = rsvpDocs[i];
          const snap = eventSnaps[i];
          if (!snap.exists) continue;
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

    return NextResponse.json(
      { items: passes.slice(0, 10) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[town-hub/active-passes GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load active passes.', code: 'PASSES_READ_ERROR' },
      { status: 500 }
    );
  }
}
