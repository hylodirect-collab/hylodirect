import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { invalidateFitnessCache } from '@/lib/fitness/store.server';
import {
  SERVICE_BUSINESSES_COLLECTION,
  type ServiceBusiness,
} from '@/lib/fitness/types';
import { isValidTownId } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

/**
 * Idempotent admin helper: seeds 2 sample test gyms for any active town
 * without hardcoding pilot town names or PIN codes.
 */
export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageFitness',
      'You do not have permission to manage Fitness & Gyms.'
    );

    const body = (await req.json().catch(() => ({}))) as {
      townId?: unknown;
      townName?: unknown;
    };
    const rawTownId = typeof body.townId === 'string' ? body.townId : '';
    const rawTownName = typeof body.townName === 'string' ? body.townName.trim() : '';

    if (!isValidTownId(rawTownId) || rawTownName.length < 2) {
      return NextResponse.json(
        { error: 'Valid townId and townName are required.', code: 'INVALID_TOWN_INPUT' },
        { status: 400 }
      );
    }

    const townId = rawTownId.trim().toLowerCase();
    const townName = rawTownName.slice(0, 80);
    const nowIso = new Date().toISOString();

    const docs: ServiceBusiness[] = [
      {
        id: `seed_${townId}_gym_1`,
        townId,
        townName,
        ownerUid: identity.uid,
        category: 'gym_fitness',
        name: `${townName} Iron & Pulse Fitness`,
        nameKn: `${townName} ಐರನ್ ಮತ್ತು ಪಲ್ಸ್ ಫಿಟ್‌ನೆಸ್`,
        about: 'Modern air-conditioned strength and cardio floor with guided beginner routines, clean locker rooms, and dedicated ladies workout timings.',
        aboutKn: 'ಆಧುನಿಕ ಎಸಿ ಸ್ಟ್ರೆಂತ್ ಮತ್ತು ಕಾರ್ಡಿಯೋ ಜಿಮ್, ಮಾರ್ಗದರ್ಶಿತ ಆರಂಭಿಕ ತರಬೇತಿ ಮತ್ತು ಮಹಿಳೆಯರಿಗಾಗಿ ಪ್ರತ್ಯೇಕ ಸಮಯ ಲಭ್ಯವಿದೆ.',
        landmark: 'Near Main Circle',
        address: `1st Floor, Market Road, ${townName}`,
        phone: '0000000000',
        whatsapp: '0000000000',
        instagram: `@${townId.replace(/[^a-z0-9]/g, '')}_ironpulse`,
        facilities: ['AC', 'Cardio', 'Weights', 'Locker', 'Ladies Timing'],
        highlights: ['Certified Trainers', 'Clean Showers', 'Morning & Evening Batches'],
        coaches: [
          { name: 'Rohan K', specialty: 'Strength & Fat Loss' },
          { name: 'Sneha M', specialty: 'Ladies Conditioning' },
        ],
        batches: [
          { label: 'Morning Batch', labelKn: 'ಬೆಳಗಿನ ಬ್ಯಾಚ್', startTime: '05:30', endTime: '10:30', gender: 'unisex' },
          { label: 'Ladies Only', labelKn: 'ಮಹಿಳೆಯರಿಗೆ ಮಾತ್ರ', startTime: '10:30', endTime: '13:00', gender: 'ladies' },
          { label: 'Evening Batch', labelKn: 'ಸಂಜೆಯ ಬ್ಯಾಚ್', startTime: '16:30', endTime: '21:30', gender: 'unisex' },
        ],
        plans: [
          { durationLabel: '1 Month', priceInr: 1200, months: 1 },
          { durationLabel: '3 Months', priceInr: 2999, months: 3 },
          { durationLabel: '12 Months', priceInr: 8999, months: 12 },
        ],
        admissionFeeInr: 300,
        status: 'active',
        isVerified: true,
        planId: 'growth',
        isSeedData: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: `seed_${townId}_gym_2`,
        townId,
        townName,
        ownerUid: identity.uid,
        category: 'gym_fitness',
        name: `${townName} Active Zone Gym`,
        nameKn: `${townName} ಆ್ಯಕ್ಟಿವ್ ಜೋನ್ ಜಿಮ್`,
        about: 'Community-friendly strength, functional fitness, and morning conditioning studio with affordable student and annual memberships.',
        aboutKn: 'ಸಮುದಾಯ ಸ್ನೇಹಿ ಸ್ಟ್ರೆಂತ್, ಫಂಕ್ಷನಲ್ ಫಿಟ್‌ನೆಸ್ ಮತ್ತು ಬೆಳಗಿನ ವ್ಯಾಯಾಮ ಸ್ಟುಡಿಯೋ — ಕೈಗೆಟುಕುವ ಮಾಸಿಕ ಹಾಗೂ ವಾರ್ಷಿಕ ಪ್ಲಾನ್‌ಗಳು.',
        landmark: 'Opposite Bus Stand',
        address: `Station Road, ${townName}`,
        phone: '0000000000',
        whatsapp: '0000000000',
        facilities: ['Weights', 'Cardio', 'CrossFit', 'Parking'],
        highlights: ['Open Early 5:30 AM', 'Beginner Friendly', 'Free Parking'],
        coaches: [
          { name: 'Vikram S', specialty: 'Functional Training' },
        ],
        batches: [
          { label: 'Early Morning', labelKn: 'ಮುಂಜಾನೆ ಬ್ಯಾಚ್', startTime: '05:30', endTime: '09:30', gender: 'unisex' },
          { label: 'Evening Power', labelKn: 'ಸಂಜೆಯ ಪವರ್ ಬ್ಯಾಚ್', startTime: '17:00', endTime: '21:30', gender: 'unisex' },
        ],
        plans: [
          { durationLabel: '1 Month', priceInr: 800, months: 1 },
          { durationLabel: '3 Months', priceInr: 2100, months: 3 },
          { durationLabel: '12 Months', priceInr: 6999, months: 12 },
        ],
        admissionFeeInr: 0,
        status: 'active',
        isVerified: true,
        planId: 'starter',
        isSeedData: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    const batch = adminDb.batch();
    for (const doc of docs) {
      const ref = adminDb.collection(SERVICE_BUSINESSES_COLLECTION).doc(doc.id);
      batch.set(ref, doc);
    }
    await batch.commit();
    invalidateFitnessCache(townId);

    return NextResponse.json({ ok: true, seeded: docs.length });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/fitness/seed POST] error:', error);
    return NextResponse.json(
      { error: 'Could not seed test gyms.', code: 'SEED_FAILED' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageFitness',
      'You do not have permission to delete seeded Fitness & Gyms data.'
    );

    const rawTownId = req.nextUrl.searchParams.get('townId') || '';
    if (!isValidTownId(rawTownId)) {
      return NextResponse.json(
        { error: 'A valid townId query parameter is required.', code: 'INVALID_TOWN' },
        { status: 400 }
      );
    }
    const townId = rawTownId.trim().toLowerCase();

    const snap = await adminDb
      .collection(SERVICE_BUSINESSES_COLLECTION)
      .where('townId', '==', townId)
      .where('isSeedData', '==', true)
      .limit(50)
      .get();

    if (snap.empty) {
      return NextResponse.json({ ok: true, deleted: 0 });
    }

    const batch = adminDb.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    invalidateFitnessCache(townId);

    return NextResponse.json({ ok: true, deleted: snap.size });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/fitness/seed DELETE] error:', error);
    return NextResponse.json(
      { error: 'Could not clear test gyms.', code: 'CLEAR_SEED_FAILED' },
      { status: 500 }
    );
  }
}
