import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  queryBusinessLeads,
  queryUserActiveTrialPasses,
} from '@/lib/fitness/store.server';
import {
  FITNESS_MAX_QUERY_LIMIT,
  SERVICE_BUSINESSES_COLLECTION,
  type ServiceBusiness,
} from '@/lib/fitness/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const sp = req.nextUrl.searchParams;

    if (sp.get('mine') === '1') {
      const items = await queryUserActiveTrialPasses(identity.uid, 10);
      return NextResponse.json(
        { items },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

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
        { error: 'You do not have permission to view these leads.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const rawLimit = Number(sp.get('limit') || FITNESS_MAX_QUERY_LIMIT);
    const items = await queryBusinessLeads(
      businessId,
      Number.isFinite(rawLimit) ? rawLimit : FITNESS_MAX_QUERY_LIMIT
    );

    return NextResponse.json(
      { items },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/leads GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load trial leads.', code: 'LEADS_READ_ERROR' },
      { status: 500 }
    );
  }
}
