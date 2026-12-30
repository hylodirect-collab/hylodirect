import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  SERVICE_BUSINESSES_COLLECTION,
  SERVICE_LEADS_COLLECTION,
  type ServiceBusiness,
  type ServiceLead,
} from '@/lib/fitness/types';
import { validateTrialBookingPayload } from '@/lib/fitness/validation';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json({ error: 'Invalid gym ID.', code: 'INVALID_ID' }, { status: 400 });
    }

    const body = (await req.json()) as unknown;
    const parsed = validateTrialBookingPayload(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }

    const bizSnap = await adminDb
      .collection(SERVICE_BUSINESSES_COLLECTION)
      .doc(cleanId)
      .get();
    if (!bizSnap.exists) {
      return NextResponse.json({ error: 'Gym not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    const biz = bizSnap.data() as ServiceBusiness;
    if (biz.status !== 'active') {
      return NextResponse.json(
        { error: 'Free trials are paused for this gym.', code: 'GYM_INACTIVE' },
        { status: 400 }
      );
    }

    // Deterministic doc ID per (businessId, userUid) prevents duplicate active trial spam
    const leadId = `${cleanId}_${identity.uid}`;
    const leadRef = adminDb.collection(SERVICE_LEADS_COLLECTION).doc(leadId);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const existingSnap = await tx.get(leadRef);
      if (existingSnap.exists) {
        const existing = existingSnap.data() as ServiceLead;
        if (existing.status === 'booked') {
          return { kind: 'existing' as const, lead: { ...existing, id: leadRef.id } };
        }
      }

      const passCode = String(crypto.randomInt(1000, 10000));
      const nowIso = new Date().toISOString();
      const lead: ServiceLead = {
        id: leadRef.id,
        businessId: cleanId,
        businessName: biz.name,
        townId: biz.townId,
        userUid: identity.uid,
        userName: parsed.data.userName,
        userPhone: parsed.data.userPhone,
        preferredSlot: parsed.data.preferredSlot,
        passCode,
        status: 'booked',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.set(leadRef, lead);
      return { kind: 'created' as const, lead };
    });

    return NextResponse.json(
      {
        ok: true,
        alreadyBooked: outcome.kind === 'existing',
        lead: outcome.lead,
      },
      { status: outcome.kind === 'existing' ? 200 : 201 }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/gyms/[id]/trial POST] error:', error);
    return NextResponse.json(
      { error: 'Could not book free trial pass.', code: 'TRIAL_BOOK_ERROR' },
      { status: 500 }
    );
  }
}
