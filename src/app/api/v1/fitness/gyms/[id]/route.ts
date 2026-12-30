import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  getOptionalApiIdentity,
  requireApiIdentity,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { autoTranslateToKannada } from '@/lib/i18n/autoTranslateKn';
import {
  invalidateFitnessCache,
  toPublicServiceBusiness,
} from '@/lib/fitness/store.server';
import {
  SERVICE_BUSINESSES_COLLECTION,
  type CanonicalPlanKey,
  type ServiceBusiness,
  type ServiceBusinessStatus,
} from '@/lib/fitness/types';
import {
  validateGymAnnouncementPayload,
  validateGymPayload,
} from '@/lib/fitness/validation';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json({ error: 'Invalid gym ID.', code: 'INVALID_ID' }, { status: 400 });
    }

    const snap = await adminDb.collection(SERVICE_BUSINESSES_COLLECTION).doc(cleanId).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Gym not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    const biz = {
      ...(snap.data() as Omit<ServiceBusiness, 'id'>),
      id: snap.id,
    } as ServiceBusiness;

    const identity = await getOptionalApiIdentity(req);
    const isAdmin = identity ? getIdentityRoles(identity).includes('admin') : false;
    const isOwner = Boolean(identity && identity.uid === biz.ownerUid);

    if (biz.status !== 'active' && !isAdmin && !isOwner) {
      return NextResponse.json({ error: 'Gym is not available.', code: 'NOT_FOUND' }, { status: 404 });
    }

    return NextResponse.json({
      item: toPublicServiceBusiness(biz, {
        viewerUid: identity?.uid ?? null,
        viewerIsAdmin: isAdmin,
      }),
    });
  } catch (error) {
    console.error('[fitness/gyms/[id] GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load gym details.', code: 'FITNESS_READ_ERROR' },
      { status: 500 }
    );
  }
}

export async function PATCH(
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

    const docRef = adminDb.collection(SERVICE_BUSINESSES_COLLECTION).doc(cleanId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Gym not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    const current = {
      ...(snap.data() as Omit<ServiceBusiness, 'id'>),
      id: snap.id,
    } as ServiceBusiness;

    const isAdmin = getIdentityRoles(identity).includes('admin');
    const isOwner = identity.uid === current.ownerUid;

    if (!isAdmin && !isOwner) {
      return NextResponse.json(
        { error: 'You do not have permission to edit this listing.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    const nowIso = new Date().toISOString();
    const action = typeof body.action === 'string' ? body.action : '';

    // Lightweight admin / owner lifecycle actions
    if (action === 'approve') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Admin access required.', code: 'FORBIDDEN' }, { status: 403 });
      }
      const patch = {
        status: 'active' as ServiceBusinessStatus,
        isVerified: true,
        updatedAt: nowIso,
      };
      await docRef.update(patch);
      invalidateFitnessCache(current.townId);
      return NextResponse.json({
        item: toPublicServiceBusiness(
          { ...current, ...patch },
          { viewerUid: identity.uid, viewerIsAdmin: isAdmin }
        ),
      });
    }

    if (action === 'pause') {
      const patch = { status: 'paused' as ServiceBusinessStatus, updatedAt: nowIso };
      await docRef.update(patch);
      invalidateFitnessCache(current.townId);
      return NextResponse.json({
        item: toPublicServiceBusiness(
          { ...current, ...patch },
          { viewerUid: identity.uid, viewerIsAdmin: isAdmin }
        ),
      });
    }

    if (action === 'activate') {
      if (!isAdmin && current.status === 'pending') {
        return NextResponse.json(
          { error: 'Pending listings require admin approval first.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
      const patch = { status: 'active' as ServiceBusinessStatus, updatedAt: nowIso };
      await docRef.update(patch);
      invalidateFitnessCache(current.townId);
      return NextResponse.json({
        item: toPublicServiceBusiness(
          { ...current, ...patch },
          { viewerUid: identity.uid, viewerIsAdmin: isAdmin }
        ),
      });
    }

    if (action === 'set_plan' && isAdmin) {
      const planId = body.planId;
      if (planId !== 'starter' && planId !== 'growth' && planId !== 'power') {
        return NextResponse.json({ error: 'Invalid planId.', code: 'INVALID_PLAN' }, { status: 400 });
      }
      const patch = { planId: planId as CanonicalPlanKey, updatedAt: nowIso };
      await docRef.update(patch);
      invalidateFitnessCache(current.townId);
      return NextResponse.json({
        item: toPublicServiceBusiness(
          { ...current, ...patch },
          { viewerUid: identity.uid, viewerIsAdmin: isAdmin }
        ),
      });
    }

    if (action === 'set_announcement') {
      const parsedAnn = validateGymAnnouncementPayload(body.announcement);
      if (!parsedAnn.ok) {
        return NextResponse.json(
          { error: parsedAnn.error, code: parsedAnn.code },
          { status: 400 }
        );
      }
      const [titleKn, bodyKn] = await Promise.all([
        autoTranslateToKannada(parsedAnn.data.title),
        parsedAnn.data.body
          ? autoTranslateToKannada(parsedAnn.data.body)
          : Promise.resolve(''),
      ]);
      const announcement = {
        kind: parsedAnn.data.kind,
        title: parsedAnn.data.title,
        titleKn: titleKn || parsedAnn.data.title,
        ...(parsedAnn.data.body
          ? { body: parsedAnn.data.body, bodyKn: bodyKn || parsedAnn.data.body }
          : {}),
        ...(parsedAnn.data.expiresAt ? { expiresAt: parsedAnn.data.expiresAt } : {}),
        updatedAt: nowIso,
      };
      await docRef.update({ announcement, updatedAt: nowIso });
      invalidateFitnessCache(current.townId);
      return NextResponse.json({
        item: toPublicServiceBusiness(
          { ...current, announcement, updatedAt: nowIso },
          { viewerUid: identity.uid, viewerIsAdmin: isAdmin }
        ),
      });
    }

    if (action === 'clear_announcement') {
      await docRef.update({ announcement: null, updatedAt: nowIso });
      invalidateFitnessCache(current.townId);
      const nextBiz = { ...current, updatedAt: nowIso };
      delete nextBiz.announcement;
      return NextResponse.json({
        item: toPublicServiceBusiness(nextBiz, { viewerUid: identity.uid, viewerIsAdmin: isAdmin }),
      });
    }

    // Full profile edit (owner or admin) with fail-soft auto-Kannada translation
    const parsed = validateGymPayload({
      ...current,
      ...body,
      townId: typeof body.townId === 'string' && body.townId ? body.townId : current.townId,
      townName: typeof body.townName === 'string' && body.townName ? body.townName : (current.townName || current.townId),
    });
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const [nameKn, aboutKn, translatedBatches] = await Promise.all([
      data.name !== current.name || !current.nameKn
        ? autoTranslateToKannada(data.name)
        : Promise.resolve(current.nameKn),
      data.about && (data.about !== current.about || !current.aboutKn)
        ? autoTranslateToKannada(data.about)
        : Promise.resolve(data.about ? current.aboutKn : ''),
      Promise.all(
        data.batches.map(async (batch) => ({
          ...batch,
          labelKn: await autoTranslateToKannada(batch.label),
        }))
      ),
    ]);

    const patch: Record<string, unknown> = {
      townId: data.townId,
      townName: data.townName,
      name: data.name,
      nameKn: nameKn || data.name,
      about: data.about,
      aboutKn: aboutKn || data.about,
      landmark: data.landmark,
      address: data.address,
      phone: data.phone,
      whatsapp: data.whatsapp ?? null,
      instagram: data.instagram ?? null,
      upiId: data.upiId ?? null,
      coverImage: data.coverImage ?? null,
      facilities: data.facilities,
      highlights: data.highlights,
      coaches: data.coaches,
      batches: translatedBatches,
      plans: data.plans,
      admissionFeeInr: data.admissionFeeInr ?? null,
      updatedAt: nowIso,
    };

    await docRef.update(patch);
    invalidateFitnessCache(current.townId);
    if (data.townId !== current.townId) invalidateFitnessCache(data.townId);

    const updated: ServiceBusiness = {
      ...current,
      townId: data.townId,
      townName: data.townName,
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
      updatedAt: nowIso,
    };
    if (!data.whatsapp) delete updated.whatsapp;
    if (!data.instagram) delete updated.instagram;
    if (!data.upiId) delete updated.upiId;
    if (!data.coverImage) delete updated.coverImage;
    if (data.admissionFeeInr === undefined) delete updated.admissionFeeInr;

    return NextResponse.json({
      item: toPublicServiceBusiness(updated, {
        viewerUid: identity.uid,
        viewerIsAdmin: isAdmin,
      }),
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/gyms/[id] PATCH] error:', error);
    return NextResponse.json(
      { error: 'Could not update gym profile.', code: 'FITNESS_UPDATE_ERROR' },
      { status: 500 }
    );
  }
}
