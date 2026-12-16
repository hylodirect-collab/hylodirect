import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    if (identity.role !== 'vendor' && identity.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const { planId } = (await req.json()) as { planId?: string };
    if (!planId) {
      return NextResponse.json({ error: 'planId is required.' }, { status: 400 });
    }

    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const storeSnap = await storeRef.get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }

    const planSnap = await adminDb.collection('subscription_plans').doc(planId).get();
    if (!planSnap.exists) {
      return NextResponse.json({ error: 'Subscription plan not found.' }, { status: 404 });
    }

    const plan = planSnap.data()!;
    const now = new Date();
    const durationDays = Math.max(1, Number(plan.durationDays || 30));
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const graceUntil = new Date(expiresAt.getTime() + 3 * 24 * 60 * 60 * 1000);

    const snapshotLimits = {
      planId: planSnap.id,
      planNameEn: String(plan.nameEn || planSnap.id),
      maxItems: Number(plan.maxItems || 100),
      searchBoostWeight: Number(plan.searchBoostWeight || 1),
      startsAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      graceUntil: graceUntil.toISOString(),
    };

    await storeRef.set(
      {
        subscriptionPlanId: planSnap.id,
        snapshotLimits,
        searchBoostWeight: snapshotLimits.searchBoostWeight,
        updatedAt: now.toISOString(),
      },
      { merge: true }
    );

    return NextResponse.json({ ok: true, snapshotLimits });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Subscription activation error:', error);
    return NextResponse.json({ error: 'Failed to activate plan' }, { status: 500 });
  }
}