import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  DEFAULT_LOYALTY_CONFIG,
  isLoyaltyCardExpired,
  normalizeLoyaltyConfigForPlan,
  type LoyaltyCardRecord,
} from '@/lib/loyalty/stamp-cards';
import { getLoyaltyCardRef } from '@/lib/loyalty/stamp-cards.server';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const storeId = (req.nextUrl.searchParams.get('storeId') || '').trim();

    // Single point-read path for Storefront / Checkout (zero scans!)
    if (storeId) {
      if (storeId.includes('/')) {
        return NextResponse.json({ error: 'Invalid storeId.' }, { status: 400 });
      }
      const [storeSnap, cardSnap] = await Promise.all([
        adminDb.collection('stores').doc(storeId).get(),
        getLoyaltyCardRef(storeId, identity.uid).get(),
      ]);
      if (!storeSnap.exists) {
        return NextResponse.json({ loyaltyConfig: null, card: null });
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
      if (!loyaltyConfig.enabled) {
        return NextResponse.json({ loyaltyConfig: null, card: null });
      }
      if (!cardSnap.exists) {
        return NextResponse.json({ loyaltyConfig, card: null });
      }
      const d = cardSnap.data() || {};
      const expired = isLoyaltyCardExpired(typeof d.expiresAt === 'string' ? d.expiresAt : undefined);
      const card: LoyaltyCardRecord = {
        id: cardSnap.id,
        storeId,
        buyerUid: identity.uid,
        stamps: expired ? 0 : Math.max(0, Math.floor(Number(d.stamps) || 0)),
        stampsRequired: loyaltyConfig.stampsRequired,
        rewardReady: !expired && d.rewardReady === true,
        lastStampDateIst: String(d.lastStampDateIst || ''),
        expiresAt: String(d.expiresAt || ''),
        updatedAt: String(d.updatedAt || ''),
        storeName: storeData.name ?? { en: 'Store', kn: 'ಅಂಗಡಿ' },
      };
      return NextResponse.json({ loyaltyConfig, card });
    }

    // Bounded single-field buyerUid query for /account hub strip (zero composite indexes!)
    const snap = await adminDb
      .collection('loyalty_cards')
      .where('buyerUid', '==', identity.uid)
      .limit(20)
      .get();

    const cards: LoyaltyCardRecord[] = snap.docs
      .map((doc) => {
        const d = doc.data() || {};
        return {
          id: doc.id,
          storeId: String(d.storeId || ''),
          buyerUid: identity.uid,
          stamps: Math.max(0, Math.floor(Number(d.stamps) || 0)),
          stampsRequired: Math.max(3, Math.floor(Number(d.stampsRequired) || 5)),
          rewardReady: d.rewardReady === true,
          lastStampDateIst: String(d.lastStampDateIst || ''),
          expiresAt: String(d.expiresAt || ''),
          updatedAt: String(d.updatedAt || ''),
          ...(d.storeName && typeof d.storeName === 'object'
            ? { storeName: d.storeName as { en?: string; kn?: string } }
            : {}),
        };
      })
      .filter((c) => c.storeId && !isLoyaltyCardExpired(c.expiresAt) && (c.stamps > 0 || c.rewardReady));

    return NextResponse.json({ cards });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not load stamp cards.' }, { status: 500 });
  }
}
