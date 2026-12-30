import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
  requireStoreOwnerRole,
} from '@/lib/api/auth';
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
import { getPlatformSettings } from '@/lib/platform/settings.server';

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
    const roles = getIdentityRoles(identity);
    const isAdmin = roles.includes('admin');
    if (!isAdmin) {
      requireStoreOwnerRole(identity);
    }

    const body = (await req.json()) as {
      planId?: string;
      storeId?: string;
      paymentReference?: string;
    };
    const cleanPlanId = typeof body.planId === 'string' ? body.planId.trim() : '';
    if (!cleanPlanId) {
      return NextResponse.json({ error: 'planId is required.' }, { status: 400 });
    }
    const targetStoreId =
      isAdmin && typeof body.storeId === 'string' && body.storeId.trim() && !body.storeId.includes('/')
        ? body.storeId.trim()
        : identity.uid;
    const paymentReference = typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';

    const storeRef = adminDb.collection('stores').doc(targetStoreId);
    const verificationRef = adminDb
      .collection('subscription_payment_verifications')
      .doc(`${targetStoreId}_${cleanPlanId}`);
    const [storeSnap, activePlans, verificationSnap] = await Promise.all([
      storeRef.get(),
      getCachedSubscriptionPlans(false),
      verificationRef.get(),
    ]);
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }

    const plan = activePlans.find((p) => p.id === cleanPlanId);
    if (!plan) {
      return NextResponse.json({ error: 'Selected subscription plan is not available.' }, { status: 404 });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const isPaidPlan = Number(plan.priceInr || 0) > 0;
    let verifiedPaymentByAdmin = isAdmin;

    if (isPaidPlan && !isAdmin) {
      const storeVerifiedMap =
        storeSnap.get('verifiedPlanPayments') &&
        typeof storeSnap.get('verifiedPlanPayments') === 'object'
          ? (storeSnap.get('verifiedPlanPayments') as Record<string, Record<string, unknown>>)[cleanPlanId]
          : null;
      const vData = verificationSnap.exists ? verificationSnap.data()! : storeVerifiedMap || null;
      const vRefCode = typeof vData?.paymentReference === 'string' ? vData.paymentReference.trim() : '';
      const isMarkedVerified = vData?.paymentVerifiedByAdmin === true;
      const notYetConsumed = !vData?.consumedAt;
      const matchesReference =
        Boolean(vRefCode) && (!paymentReference || paymentReference === vRefCode);

      if (isMarkedVerified && notYetConsumed && matchesReference) {
        verifiedPaymentByAdmin = true;
      }
    }

    if (isPaidPlan && !verifiedPaymentByAdmin) {
      await adminDb.collection('admin_audit_logs').doc().set({
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        module: 'subscriptions',
        action: 'PAID_PLAN_ACTIVATION_BLOCKED',
        targetId: targetStoreId,
        planId: plan.id,
        priceInr: Number(plan.priceInr || 0),
        reason: 'PAYMENT_VERIFICATION_REQUIRED',
        createdAt: nowIso,
      });
      return NextResponse.json(
        {
          error: 'Payment verification by Admin is required before activating a paid plan.',
          code: 'PAYMENT_VERIFICATION_REQUIRED',
        },
        { status: 403 }
      );
    }

    const durationDays = Math.max(1, Number(plan.durationDays || 30));
    const settings = await getPlatformSettings();
    const graceDays = Math.max(1, Math.min(30, Number(settings.gracePeriodDays ?? 3)));
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const graceUntil = new Date(expiresAt.getTime() + graceDays * 24 * 60 * 60 * 1000);

    const snapshotLimits = {
      planId: plan.id,
      planNameEn: plan.nameEn,
      maxItems: plan.maxItems,
      searchBoostWeight: plan.searchBoostWeight,
      startsAt: nowIso,
      expiresAt: expiresAt.toISOString(),
      graceUntil: graceUntil.toISOString(),
    };

    const cityId = String(storeSnap.get('cityId') || 'shiggaon').trim().toLowerCase() || 'shiggaon';

    await adminDb.runTransaction(async (tx) => {
      const freshStore = await tx.get(storeRef);
      if (!freshStore.exists) {
        throw new Error('STORE_NOT_FOUND');
      }
      if (isPaidPlan && !isAdmin && verificationSnap.exists) {
        const freshVer = await tx.get(verificationRef);
        if (!freshVer.exists || freshVer.get('paymentVerifiedByAdmin') !== true || freshVer.get('consumedAt')) {
          throw new Error('PAYMENT_VERIFICATION_REQUIRED');
        }
        tx.update(verificationRef, { consumedAt: nowIso, updatedAt: nowIso });
      }
      tx.set(
        storeRef,
        {
          subscriptionPlanId: plan.id,
          snapshotLimits,
          searchBoostWeight: snapshotLimits.searchBoostWeight,
          updatedAt: nowIso,
        },
        { merge: true }
      );
      tx.set(adminDb.collection('admin_audit_logs').doc(), {
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        module: 'subscriptions',
        action: isAdmin ? 'ADMIN_ACTIVATED_PLAN' : 'PLAN_ACTIVATED',
        targetId: targetStoreId,
        planId: plan.id,
        priceInr: Number(plan.priceInr || 0),
        paymentReference: paymentReference || (isPaidPlan ? 'admin_verified' : 'free_tier'),
        createdAt: nowIso,
      });
    });

    revalidateCacheTags([
      CACHE_TAGS.STORES,
      CACHE_TAGS.CITY_CATALOG,
      storeTag(targetStoreId),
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
