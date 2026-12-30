import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  SERVICE_BUSINESSES_COLLECTION,
  SERVICE_LEADS_COLLECTION,
  type ServiceBusiness,
  type ServiceLead,
} from '@/lib/fitness/types';
import { isValidLeadStatus } from '@/lib/fitness/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json({ error: 'Invalid lead ID.', code: 'INVALID_ID' }, { status: 400 });
    }

    const body = (await req.json()) as { status?: unknown };
    if (!isValidLeadStatus(body.status)) {
      return NextResponse.json(
        { error: 'Invalid lead status.', code: 'INVALID_STATUS' },
        { status: 400 }
      );
    }

    const leadRef = adminDb.collection(SERVICE_LEADS_COLLECTION).doc(cleanId);
    const leadSnap = await leadRef.get();
    if (!leadSnap.exists) {
      return NextResponse.json({ error: 'Lead not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    const lead = {
      ...(leadSnap.data() as Omit<ServiceLead, 'id'>),
      id: leadSnap.id,
    } as ServiceLead;

    const bizSnap = await adminDb
      .collection(SERVICE_BUSINESSES_COLLECTION)
      .doc(lead.businessId)
      .get();
    const biz = bizSnap.exists ? (bizSnap.data() as ServiceBusiness) : null;
    const isAdmin = getIdentityRoles(identity).includes('admin');
    if (!isAdmin && (!biz || biz.ownerUid !== identity.uid)) {
      return NextResponse.json(
        { error: 'You do not have permission to update this lead.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const updatedAt = new Date().toISOString();
    await leadRef.update({ status: body.status, updatedAt });

    return NextResponse.json({
      ok: true,
      lead: { ...lead, status: body.status, updatedAt },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/leads/[id] PATCH] error:', error);
    return NextResponse.json(
      { error: 'Could not update lead status.', code: 'LEAD_UPDATE_ERROR' },
      { status: 500 }
    );
  }
}
