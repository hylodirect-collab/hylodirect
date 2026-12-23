import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import {
  CACHE_TAGS,
  cityCatalogTag,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import {
  getCachedSubscriptionPlans,
  resolveStorePlanLimits,
} from '@/lib/platform/plans.server';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const [plans, storeSnap, itemsAgg] = await Promise.all([
      getCachedSubscriptionPlans(false),
      adminDb.collection('stores').doc(identity.uid).get(),
      adminDb.collection('store_items').where('storeId', '==', identity.uid).count().get(),
    ]);

    const storeData = storeSnap.exists ? (storeSnap.data() as Record<string, unknown>) : {};
    const activeLimits = await resolveStorePlanLimits(storeData);

    return NextResponse.json(
      {
        plans,
        activeLimits,
        usedItemsCount: Number(itemsAgg.data().count || 0),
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
    console.error('Subscription plans load error:', error);
    return NextResponse.json({ error: 'Failed to load plans.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const { planId } = (await req.json()) as { planId?: string };
    const cleanPlanId = typeof planId === 'string' ? planId.trim() : '';
    if (!cleanPlanId) {
      return NextResponse.json({ error: 'planId is required.' }, { status: 400 });
    }

    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const [storeSnap, activePlans] = await Promise.all([
      storeRef.get(),
      getCachedSubscriptionPlans(false),
    ]);
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }

    const plan = activePlans.find((p) => p.id === cleanPlanId);
    if (!plan) {
      return NextResponse.json({ error: 'Selected subscription plan is not available.' }, { status: 404 });
    }

    const now = new Date();
    const durationDays = Math.max(1, Number(plan.durationDays || 30));
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const graceUntil = new Date(expiresAt.getTime() + 3 * 24 * 60 * 60 * 1000);

    const snapshotLimits = {
      planId: plan.id,
      planNameEn: plan.nameEn,
      maxItems: plan.maxItems,
      searchBoostWeight: plan.searchBoostWeight,
      startsAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      graceUntil: graceUntil.toISOString(),
    };

    const cityId = String(storeSnap.get('cityId') || 'shiggaon').trim().toLowerCase() || 'shiggaon';

    await storeRef.set(
      {
        subscriptionPlanId: plan.id,
        snapshotLimits,
        searchBoostWeight: snapshotLimits.searchBoostWeight,
        updatedAt: now.toISOString(),
      },
      { merge: true }
    );

    revalidateCacheTags([
      CACHE_TAGS.STORES,
      CACHE_TAGS.CITY_CATALOG,
      storeTag(identity.uid),
      cityCatalogTag(cityId),
    ]);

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
