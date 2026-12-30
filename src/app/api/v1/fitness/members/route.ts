import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { queryFitnessMembersPage } from '@/lib/fitness/store.server';
import {
  FITNESS_MAX_QUERY_LIMIT,
  FITNESS_MEMBERS_COLLECTION,
  SERVICE_BUSINESSES_COLLECTION,
  SERVICE_LEADS_COLLECTION,
  type FitnessMember,
  type FitnessMemberFilter,
  type ServiceBusiness,
} from '@/lib/fitness/types';
import { validateFitnessMemberPayload } from '@/lib/fitness/validation';
import { notifyFitnessMemberEvent } from '@/lib/notifications/membership-alerts.server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const sp = req.nextUrl.searchParams;
    const businessId = (sp.get('businessId') || '').trim();
    if (!businessId || businessId.includes('/')) {
      return NextResponse.json(
        { error: 'A valid businessId is required.', code: 'INVALID_BUSINESS_ID' },
        { status: 400 }
      );
    }

    const bizSnap = await adminDb
      .collection(SERVICE_BUSINESSES_COLLECTION)
      .doc(businessId)
      .get();
    if (!bizSnap.exists) {
      return NextResponse.json({ error: 'Gym not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    const biz = bizSnap.data() as ServiceBusiness;
    const isAdmin = getIdentityRoles(identity).includes('admin');
    if (!isAdmin && biz.ownerUid !== identity.uid) {
      return NextResponse.json(
        { error: 'You do not have permission to view these members.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const rawFilter = sp.get('filter') || 'active';
    const filter: FitnessMemberFilter =
      rawFilter === 'expiring' ||
      rawFilter === 'active' ||
      rawFilter === 'expired' ||
      rawFilter === 'paused'
        ? rawFilter
        : 'active';
    const cursor = (sp.get('cursor') || '').trim() || null;

    const result = await queryFitnessMembersPage({
      businessId,
      ownerUid: biz.ownerUid,
      filter,
      cursor,
      limit: FITNESS_MAX_QUERY_LIMIT,
    });

    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/members GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load members.', code: 'MEMBERS_READ_ERROR' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json()) as Record<string, unknown>;
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    if (!businessId || businessId.includes('/')) {
      return NextResponse.json(
        { error: 'A valid businessId is required.', code: 'INVALID_BUSINESS_ID' },
        { status: 400 }
      );
    }

    const parsed = validateFitnessMemberPayload(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }

    const bizSnap = await adminDb
      .collection(SERVICE_BUSINESSES_COLLECTION)
      .doc(businessId)
      .get();
    if (!bizSnap.exists) {
      return NextResponse.json({ error: 'Gym not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    const biz = bizSnap.data() as ServiceBusiness;
    const isAdmin = getIdentityRoles(identity).includes('admin');
    if (!isAdmin && biz.ownerUid !== identity.uid) {
      return NextResponse.json(
        { error: 'You do not have permission to add members.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const memberRef = adminDb.collection(FITNESS_MEMBERS_COLLECTION).doc();
    const record: FitnessMember = {
      id: memberRef.id,
      businessId,
      townId: biz.townId,
      ownerUid: biz.ownerUid,
      name: parsed.data.name,
      phone: parsed.data.phone,
      planLabel: parsed.data.planLabel,
      amountPaidInr: parsed.data.amountPaidInr,
      startDate: parsed.data.startDate,
      expiryDate: parsed.data.expiryDate,
      batchLabel: parsed.data.batchLabel,
      status: parsed.data.status,
      ...(parsed.data.sourceLeadId ? { sourceLeadId: parsed.data.sourceLeadId } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Atomic Lead -> Member conversion when sourceLeadId is supplied
    if (parsed.data.sourceLeadId) {
      const leadRef = adminDb
        .collection(SERVICE_LEADS_COLLECTION)
        .doc(parsed.data.sourceLeadId);
      await adminDb.runTransaction(async (tx) => {
        const leadSnap = await tx.get(leadRef);
        if (leadSnap.exists && String(leadSnap.get('businessId') || '') === businessId) {
          tx.update(leadRef, { status: 'converted', updatedAt: nowIso });
        }
        tx.set(memberRef, record);
      });
    } else {
      await memberRef.set(record);
    }

    // Fire fail-soft FCM push (+ in-app mirror) immediately after write succeeds.
    await notifyFitnessMemberEvent({
      event: 'activated',
      member: record,
      gymName: biz.name,
      gymNameKn: biz.nameKn,
    });

    return NextResponse.json({ ok: true, member: record }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/members POST] error:', error);
    return NextResponse.json(
      { error: 'Could not save member.', code: 'MEMBER_WRITE_ERROR' },
      { status: 500 }
    );
  }
}
