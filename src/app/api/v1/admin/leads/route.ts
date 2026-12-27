import { NextRequest, NextResponse } from 'next/server';
import type { Query } from 'firebase-admin/firestore';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  clampPageSize,
  collectCursorBatches,
  queryCollectionCursorPage,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import { buildLeadClaimUrl } from '@/lib/leads/claim-token.server';
import type { LeadOutreachEntry, SellerLead, SellerLeadStatus } from '@/types/seller-lead';

const VALID_STATUSES = new Set<SellerLeadStatus>([
  'new',
  'contacted',
  'interested',
  'onboarding_started',
  'converted',
  'rejected',
]);

function appendOutreach(
  existing: unknown,
  entry: LeadOutreachEntry
): LeadOutreachEntry[] {
  const list = Array.isArray(existing) ? (existing as LeadOutreachEntry[]) : [];
  return [...list, entry].slice(-15);
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canApproveStores',
      'Only Store Ops Admin, Approver, or Super Admin can view or export seller leads.'
    );

    const sp = req.nextUrl.searchParams;
    const city = (sp.get('city') || 'all').trim().toLowerCase();
    const vertical = (sp.get('vertical') || 'all').trim();
    const leadStatus = (sp.get('leadStatus') || 'all').trim();
    const noWebsite = sp.get('noWebsite') === '1';
    const highRating = sp.get('highRating') === '1';
    const pincode = (sp.get('pincode') || '').trim();
    const queryText = (sp.get('q') || '').trim().toLowerCase();
    const cursor = sp.get('cursor')?.trim() || null;
    const exportCsv = sp.get('exportCsv') === '1';
    const pageSize = clampPageSize(sp.get('limit'), 20, 10, 50);

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const monthStartIso = monthStart.toISOString();

    const leadsCol = adminDb.collection('seller_leads');

    const [newAgg, contactedAgg, onboardingAgg, convertedMonthCount] = await Promise.all([
      leadsCol.where('leadStatus', '==', 'new').count().get(),
      leadsCol.where('leadStatus', '==', 'contacted').count().get(),
      leadsCol.where('leadStatus', '==', 'onboarding_started').count().get(),
      leadsCol
        .where('leadStatus', '==', 'converted')
        .where('updatedAt', '>=', monthStartIso)
        .count()
        .get()
        .then((s) => Number(s.data().count || 0))
        .catch(async (err) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.includes('FAILED_PRECONDITION') && !msg.includes('requires an index')) {
            throw err;
          }
          const snap = await leadsCol.where('leadStatus', '==', 'converted').limit(50).get();
          return snap.docs.filter((d) => String(d.get('updatedAt') || '') >= monthStartIso).length;
        }),
    ]);

    const kpis = {
      newCount: Number(newAgg.data().count || 0),
      contactedCount: Number(contactedAgg.data().count || 0),
      onboardingStartedCount: Number(onboardingAgg.data().count || 0),
      convertedThisMonthCount: convertedMonthCount,
    };

    const hasSecondaryFilter =
      Boolean(queryText) ||
      noWebsite ||
      highRating ||
      Boolean(pincode) ||
      (city !== 'all' && vertical !== 'all');

    let q: Query = leadsCol;
    if (city !== 'all' && (leadStatus === 'all' || vertical === 'all')) {
      q = q.where('city', '==', city);
    }
    if (vertical !== 'all' && city === 'all') {
      q = q.where('vertical', '==', vertical);
    }
    if (leadStatus !== 'all' && VALID_STATUSES.has(leadStatus as SellerLeadStatus)) {
      q = q.where('leadStatus', '==', leadStatus);
    }

    if (exportCsv) {
      const docs = await collectCursorBatches(q.orderBy('updatedAt', 'desc'), {
        batchSize: 50,
        maxDocs: 200,
      });
      const rows = docs
        .map((d) => ({ id: d.id, ...d.data() }) as SellerLead)
        .filter((lead) => {
          if (city !== 'all' && lead.city !== city) return false;
          if (vertical !== 'all' && lead.vertical !== vertical) return false;
          if (noWebsite && !lead.noWebsite) return false;
          if (highRating && Number(lead.rating || 0) < 4) return false;
          if (pincode && lead.pincode !== pincode) return false;
          if (
            queryText &&
            !`${lead.name} ${lead.address} ${lead.phoneE164}`.toLowerCase().includes(queryText)
          ) {
            return false;
          }
          return true;
        });

      const header =
        'id,city,name,vertical,phoneE164,pincode,rating,noWebsite,leadStatus,optedOut,leadPriorityScore,assignedToEmail\n';
      const csvBody = rows
        .map((r) =>
          [
            escapeCsvCell(r.id),
            escapeCsvCell(r.city),
            escapeCsvCell(r.name),
            escapeCsvCell(r.vertical),
            escapeCsvCell(r.phoneE164),
            escapeCsvCell(r.pincode),
            r.rating ?? 0,
            r.noWebsite ? 'true' : 'false',
            escapeCsvCell(r.leadStatus),
            r.optedOut ? 'true' : 'false',
            r.leadPriorityScore ?? 0,
            escapeCsvCell(r.assignedToEmail || ''),
          ].join(',')
        )
        .join('\n');

      return new NextResponse(header + csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="hylodirect-seller-leads-${city}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (!hasSecondaryFilter) {
      let orderedQuery = q;
      if (leadStatus !== 'all' && city === 'all' && vertical === 'all') {
        orderedQuery = orderedQuery.orderBy('leadPriorityScore', 'desc');
      } else if ((city !== 'all' || vertical !== 'all') && leadStatus !== 'all') {
        orderedQuery = orderedQuery.orderBy('updatedAt', 'desc');
      }
      try {
        const page = await queryCollectionCursorPage<SellerLead>({
          collectionName: 'seller_leads',
          baseQuery: orderedQuery,
          pageSize,
          cursor,
          useDocumentIdOrder:
            leadStatus === 'all' && city === 'all' && vertical === 'all',
        });
        return NextResponse.json(
          {
            leads: page.items,
            nextCursor: page.nextCursor,
            hasMore: page.hasMore,
            kpis,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      } catch (queryErr) {
        const msg = queryErr instanceof Error ? queryErr.message : String(queryErr);
        if (!msg.includes('FAILED_PRECONDITION') && !msg.includes('requires an index')) {
          throw queryErr;
        }
        const fallbackPage = await queryCollectionCursorPage<SellerLead>({
          collectionName: 'seller_leads',
          baseQuery: q,
          pageSize,
          cursor,
          useDocumentIdOrder: false,
        });
        return NextResponse.json(
          {
            leads: fallbackPage.items,
            nextCursor: fallbackPage.nextCursor,
            hasMore: fallbackPage.hasMore,
            kpis,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    // Bounded secondary filtering when search/checkbox filters are active
    const batchDocs = await collectCursorBatches(q, { batchSize: 50, maxDocs: 150 });
    const filtered = batchDocs
      .map((d) => ({ id: d.id, ...d.data() }) as SellerLead)
      .filter((lead) => {
        if (city !== 'all' && lead.city !== city) return false;
        if (vertical !== 'all' && lead.vertical !== vertical) return false;
        if (noWebsite && !lead.noWebsite) return false;
        if (highRating && Number(lead.rating || 0) < 4) return false;
        if (pincode && lead.pincode !== pincode) return false;
        if (
          queryText &&
          !`${lead.name} ${lead.address} ${lead.phoneE164} ${lead.pincode}`
            .toLowerCase()
            .includes(queryText)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Number(b.leadPriorityScore || 0) - Number(a.leadPriorityScore || 0));

    const startIdx = cursor
      ? Math.max(0, filtered.findIndex((item) => item.id === cursor) + 1)
      : 0;
    const items = filtered.slice(startIdx, startIdx + pageSize);
    const hasMore = startIdx + pageSize < filtered.length;
    const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;

    return NextResponse.json(
      {
        leads: items,
        nextCursor,
        hasMore,
        kpis,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/leads GET] error:', error);
    return NextResponse.json({ error: 'Could not load seller leads.' }, { status: 500 });
  }
}

type LeadAction =
  | 'GENERATE_CLAIM_LINK'
  | 'MARK_CONTACTED'
  | 'MARK_INTERESTED'
  | 'OPT_OUT_REJECT'
  | 'CREATE_STORE_DRAFT'
  | 'BULK_ASSIGN';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canApproveStores',
      'Only Store Ops Admin or Super Admin can manage seller acquisition leads.'
    );

    const body = (await req.json()) as {
      action?: LeadAction;
      leadId?: string;
      leadIds?: string[];
      locale?: 'en' | 'kn';
      channel?: 'call' | 'whatsapp' | 'claim_link' | 'note';
      note?: string;
      assignedToEmail?: string;
    };

    const action = body.action;
    if (!action) {
      return NextResponse.json({ error: 'Action is required.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    if (action === 'BULK_ASSIGN') {
      const leadIds = Array.isArray(body.leadIds)
        ? body.leadIds.filter((id): id is string => typeof id === 'string' && !id.includes('/')).slice(0, 25)
        : [];
      const assignee =
        typeof body.assignedToEmail === 'string' ? body.assignedToEmail.trim().slice(0, 120) : '';
      if (leadIds.length === 0 || !assignee) {
        return NextResponse.json(
          { error: 'Select leads and enter an assignee email.' },
          { status: 400 }
        );
      }

      const snaps = await adminDb.getAll(
        ...leadIds.map((id) => adminDb.collection('seller_leads').doc(id))
      );
      const batch = adminDb.batch();
      let updatedCount = 0;
      for (const snap of snaps) {
        if (!snap.exists) continue;
        const data = snap.data() as SellerLead;
        if (data.optedOut || data.leadStatus === 'rejected') continue;
        batch.update(snap.ref, {
          assignedToEmail: assignee,
          outreachHistory: appendOutreach(data.outreachHistory, {
            at: nowIso,
            channel: 'system',
            actorUid: identity.uid,
            actorEmail: identity.email || '',
            note: `Assigned to ${assignee}`,
          }),
          updatedAt: nowIso,
        });
        updatedCount++;
      }
      if (updatedCount > 0) await batch.commit();
      return NextResponse.json({ ok: true, updatedCount });
    }

    const leadId = typeof body.leadId === 'string' ? body.leadId.trim() : '';
    if (!leadId || leadId.includes('/')) {
      return NextResponse.json({ error: 'Valid leadId is required.' }, { status: 400 });
    }

    const leadRef = adminDb.collection('seller_leads').doc(leadId);

    if (action === 'CREATE_STORE_DRAFT') {
      const txResult = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(leadRef);
        if (!snap.exists) {
          throw new ApiAuthenticationError('Seller lead not found.', 404, 'LEAD_NOT_FOUND');
        }
        const lead = snap.data() as SellerLead;
        if (lead.optedOut || lead.leadStatus === 'rejected') {
          throw new ApiAuthenticationError(
            'Cannot create a store draft for an opted-out or rejected lead.',
            409,
            'LEAD_OPTED_OUT'
          );
        }
        if (lead.convertedStoreId) {
          return { storeId: lead.convertedStoreId, alreadyExisted: true };
        }

        const draftStoreId = `draft_${leadId}`;
        const draftRef = adminDb.collection('stores').doc(draftStoreId);
        const draftSnap = await tx.get(draftRef);
        const digits10 = lead.phoneE164.replace(/\D/g, '').slice(-10);

        if (!draftSnap.exists) {
          tx.set(draftRef, {
            id: draftStoreId,
            ownerUid: '',
            sourceLeadId: leadId,
            cityId: lead.city || 'shiggaon',
            name: {
              en: lead.name,
              kn: lead.nameKnSuggested || lead.name,
            },
            storeCategory: lead.vertical || 'home_general',
            phone: digits10 || lead.phoneE164,
            pincodes: lead.pincode ? [lead.pincode] : [],
            upiId: '',
            hasOwnDelivery: false,
            deliveryFee: 0,
            freeDeliveryMinCart: 0,
            minOrderValue: 0,
            selfPickupEnabled: true,
            pickupPrepMinutes: 15,
            isApproved: false,
            isActive: false,
            isOpen: false,
            approvalStatus: 'DRAFT',
            place: {
              addressLine: lead.address || '',
              googlePlaceId: lead.placeId || null,
              googleMapsUrl: lead.googleMapsUrl || null,
              phone: lead.phoneE164,
              location:
                typeof lead.lat === 'number' && typeof lead.lng === 'number'
                  ? { lat: lead.lat, lng: lead.lng }
                  : null,
            },
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }

        tx.update(leadRef, {
          convertedStoreId: draftStoreId,
          outreachHistory: appendOutreach(lead.outreachHistory, {
            at: nowIso,
            channel: 'system',
            actorUid: identity.uid,
            actorEmail: identity.email || '',
            note: `Created unclaimed store draft (${draftStoreId})`,
          }),
          updatedAt: nowIso,
        });

        return { storeId: draftStoreId, alreadyExisted: false };
      });

      revalidateCacheTags([CACHE_TAGS.STORES, CACHE_TAGS.ADMIN_OVERVIEW]);
      return NextResponse.json({ ok: true, ...txResult });
    }

    if (action === 'GENERATE_CLAIM_LINK') {
      const snap = await leadRef.get();
      if (!snap.exists) {
        return NextResponse.json({ error: 'Seller lead not found.' }, { status: 404 });
      }
      const lead = snap.data() as SellerLead;
      if (lead.optedOut || lead.leadStatus === 'rejected') {
        return NextResponse.json(
          { error: 'Outreach is disabled for opted-out or rejected leads.' },
          { status: 409 }
        );
      }

      const locale = body.locale === 'kn' ? 'kn' : 'en';
      const { claimUrl, expiresAtIso } = buildLeadClaimUrl({
        origin: req.nextUrl.origin,
        locale,
        leadId,
        placeId: lead.placeId || '',
      });

      await leadRef.update({
        claimTokenIssuedAt: nowIso,
        outreachHistory: appendOutreach(lead.outreachHistory, {
          at: nowIso,
          channel: body.channel === 'whatsapp' ? 'whatsapp' : 'claim_link',
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          note:
            body.channel === 'whatsapp'
              ? `Generated claim link for WhatsApp invite (expires ${expiresAtIso.slice(0, 10)})`
              : `Generated signed claim link (expires ${expiresAtIso.slice(0, 10)})`,
        }),
        updatedAt: nowIso,
      });

      return NextResponse.json({ ok: true, claimUrl, expiresAtIso });
    }

    const updated = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(leadRef);
      if (!snap.exists) {
        throw new ApiAuthenticationError('Seller lead not found.', 404, 'LEAD_NOT_FOUND');
      }
      const lead = snap.data() as SellerLead;
      const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';

      if (action === 'OPT_OUT_REJECT') {
        tx.update(leadRef, {
          leadStatus: 'rejected',
          optedOut: true,
          outreachHistory: appendOutreach(lead.outreachHistory, {
            at: nowIso,
            channel: 'note',
            actorUid: identity.uid,
            actorEmail: identity.email || '',
            note: cleanNote || 'Marked opted-out / rejected by Admin',
          }),
          updatedAt: nowIso,
        });
        return { leadStatus: 'rejected' as SellerLeadStatus, optedOut: true };
      }

      if (lead.optedOut || lead.leadStatus === 'rejected') {
        throw new ApiAuthenticationError(
          'Outreach is disabled because this merchant opted out or was rejected.',
          409,
          'LEAD_OPTED_OUT'
        );
      }

      const nextStatus: SellerLeadStatus =
        lead.leadStatus === 'converted' || lead.leadStatus === 'onboarding_started'
          ? lead.leadStatus
          : action === 'MARK_INTERESTED'
            ? 'interested'
            : 'contacted';

      tx.update(leadRef, {
        leadStatus: nextStatus,
        outreachHistory: appendOutreach(lead.outreachHistory, {
          at: nowIso,
          channel: body.channel || 'call',
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          note:
            cleanNote ||
            (action === 'MARK_INTERESTED'
              ? 'Marked interested by Admin'
              : 'Marked contacted by Admin'),
        }),
        updatedAt: nowIso,
      });
      return { leadStatus: nextStatus, optedOut: false };
    });

    return NextResponse.json({ ok: true, ...updated });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/leads POST] error:', error);
    return NextResponse.json({ error: 'Could not update seller lead.' }, { status: 500 });
  }
}
