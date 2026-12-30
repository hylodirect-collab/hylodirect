import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { autoTranslateToKannada } from '@/lib/i18n/autoTranslateKn';
import {
  invalidateFitnessCache,
  queryActiveGymsCached,
  queryGymsForAdmin,
  queryOwnerGyms,
  toPublicServiceBusiness,
} from '@/lib/fitness/store.server';
import {
  FITNESS_MAX_QUERY_LIMIT,
  SERVICE_BUSINESSES_COLLECTION,
  type ServiceBusiness,
  type ServiceBusinessStatus,
} from '@/lib/fitness/types';
import { validateGymPayload } from '@/lib/fitness/validation';
import { isValidTownId } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;

    if (sp.get('mine') === '1') {
      const identity = await requireApiIdentity(req);
      const items = await queryOwnerGyms(identity.uid, 10);
      return NextResponse.json(
        { items },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rawTownId = sp.get('townId') || '';
    if (!isValidTownId(rawTownId)) {
      return NextResponse.json(
        { error: 'A valid townId query parameter is required.', code: 'INVALID_TOWN' },
        { status: 400 }
      );
    }
    const townId = rawTownId.trim().toLowerCase();

    if (sp.get('admin') === '1') {
      const identity = await requireApiIdentity(req);
      requireAdminRole(identity);
      const statusRaw = sp.get('status') || '';
      const status: ServiceBusinessStatus | undefined =
        statusRaw === 'pending' || statusRaw === 'active' || statusRaw === 'paused'
          ? statusRaw
          : undefined;
      const items = await queryGymsForAdmin(townId, status, FITNESS_MAX_QUERY_LIMIT);
      return NextResponse.json(
        { items },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rawLimit = Number(sp.get('limit') || FITNESS_MAX_QUERY_LIMIT);
    const items = await queryActiveGymsCached(
      townId,
      Number.isFinite(rawLimit) ? rawLimit : FITNESS_MAX_QUERY_LIMIT
    );

    return NextResponse.json(
      { items },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
        },
      }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/gyms GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load gyms directory.', code: 'FITNESS_READ_ERROR' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const isAdmin = getIdentityRoles(identity).includes('admin');
    const body = (await req.json()) as unknown;

    const parsed = validateGymPayload(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }

    const data = parsed.data;
    // Fail-soft automatic Kannada translation (English-only owner input)
    const [nameKn, aboutKn, translatedBatches] = await Promise.all([
      autoTranslateToKannada(data.name),
      data.about ? autoTranslateToKannada(data.about) : Promise.resolve(''),
      Promise.all(
        data.batches.map(async (batch) => ({
          ...batch,
          labelKn: await autoTranslateToKannada(batch.label),
        }))
      ),
    ]);

    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection(SERVICE_BUSINESSES_COLLECTION).doc();

    const record: ServiceBusiness = {
      id: docRef.id,
      townId: data.townId,
      townName: data.townName,
      ownerUid: identity.uid,
      category: 'gym_fitness',
      name: data.name,
      nameKn: nameKn || data.name,
      about: data.about,
      aboutKn: aboutKn || data.about,
      landmark: data.landmark,
      address: data.address,
      phone: data.phone,
      ...(data.whatsapp ? { whatsapp: data.whatsapp } : {}),
      ...(data.instagram ? { instagram: data.instagram } : {}),
      ...(data.upiId ? { upiId: data.upiId } : {}),
      ...(data.coverImage ? { coverImage: data.coverImage } : {}),
      facilities: data.facilities,
      highlights: data.highlights,
      coaches: data.coaches,
      batches: translatedBatches,
      plans: data.plans,
      ...(data.admissionFeeInr !== undefined ? { admissionFeeInr: data.admissionFeeInr } : {}),
      status: isAdmin ? 'active' : 'pending',
      isVerified: isAdmin,
      planId: 'starter',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await docRef.set(record);
    invalidateFitnessCache(record.townId);

    return NextResponse.json(
      {
        item: toPublicServiceBusiness(record, {
          viewerUid: identity.uid,
          viewerIsAdmin: isAdmin,
        }),
        requiresApproval: !isAdmin,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/gyms POST] error:', error);
    return NextResponse.json(
      { error: 'Could not save gym profile.', code: 'FITNESS_WRITE_ERROR' },
      { status: 500 }
    );
  }
}
