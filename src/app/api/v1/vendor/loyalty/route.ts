import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  DEFAULT_LOYALTY_CONFIG,
  normalizeLoyaltyConfigForPlan,
  STARTER_PRESET_REWARDS,
  type LoyaltyCardRecord,
} from '@/lib/loyalty/stamp-cards';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }

    const storeData = (storeSnap.data() || {}) as StorePlanLike & {
      loyaltyConfig?: unknown;
      name?: { en?: string; kn?: string };
    };
    const plan = resolveEffectivePlan(storeData);
    const loyaltyConfig = normalizeLoyaltyConfigForPlan(
      storeData.loyaltyConfig ?? DEFAULT_LOYALTY_CONFIG,
      plan
    );

    // Power-only bounded single-field query for near-complete regulars (stampsRequired - 1)
    let nearCompleteRegulars: Array<Pick<LoyaltyCardRecord, 'id' | 'buyerName' | 'buyerPhone' | 'stamps' | 'stampsRequired' | 'rewardReady'>> = [];
    if (plan === 'POWER' && loyaltyConfig.enabled) {
      const cardsSnap = await adminDb
        .collection('loyalty_cards')
        .where('storeId', '==', storeSnap.id)
        .limit(25)
        .get();
      nearCompleteRegulars = cardsSnap.docs
        .map((doc) => {
          const d = doc.data() || {};
          return {
            id: doc.id,
            buyerName: typeof d.buyerName === 'string' ? d.buyerName : '',
            buyerPhone: typeof d.buyerPhone === 'string' ? d.buyerPhone : '',
            stamps: Math.max(0, Math.floor(Number(d.stamps) || 0)),
            stampsRequired: Math.max(3, Math.floor(Number(d.stampsRequired) || loyaltyConfig.stampsRequired)),
            rewardReady: d.rewardReady === true,
          };
        })
        .filter((c) => c.stamps === c.stampsRequired - 1 || c.rewardReady);
    }

    return NextResponse.json({
      plan: plan.toLowerCase(),
      loyaltyConfig,
      nearCompleteRegulars,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not load stamp card settings.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const storeSnap = await storeRef.get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }

    const storeData = (storeSnap.data() || {}) as StorePlanLike;
    const plan = resolveEffectivePlan(storeData);
    const body = (await req.json()) as Record<string, unknown>;

    // Explicit bounds validation for custom Growth/Power rules
    if (plan === 'STARTER') {
      if (
        body.rewardValue !== undefined &&
        !STARTER_PRESET_REWARDS.includes(Number(body.rewardValue) as 25 | 50)
      ) {
        return NextResponse.json(
          { error: 'Starter plan supports ₹25 or ₹50 preset rewards only.' },
          { status: 400 }
        );
      }
    } else {
      const stampsReq = Number(body.stampsRequired ?? 5);
      if (!Number.isFinite(stampsReq) || stampsReq < 3 || stampsReq > 10) {
        return NextResponse.json(
          { error: 'stampsRequired must be between 3 and 10.' },
          { status: 400 }
        );
      }
      const rewardType = body.rewardType === 'percent' ? 'percent' : 'flat';
      const rewardVal = Number(body.rewardValue ?? 25);
      if (rewardType === 'flat' && (!Number.isFinite(rewardVal) || rewardVal < 20 || rewardVal > 100)) {
        return NextResponse.json(
          { error: 'Flat reward must be between ₹20 and ₹100.' },
          { status: 400 }
        );
      }
      if (rewardType === 'percent' && (!Number.isFinite(rewardVal) || rewardVal < 5 || rewardVal > 25)) {
        return NextResponse.json(
          { error: 'Percent reward must be between 5% and 25%.' },
          { status: 400 }
        );
      }
    }

    const nextConfig = normalizeLoyaltyConfigForPlan(body, plan);
    await storeRef.set(
      {
        loyaltyConfig: nextConfig,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    return NextResponse.json({
      ok: true,
      plan: plan.toLowerCase(),
      loyaltyConfig: nextConfig,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not save stamp card settings.' }, { status: 500 });
  }
}
