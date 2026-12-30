import 'server-only';
import { adminDb } from '@/lib/firebase/admin';
import {
  buildLoyaltyCardDocId,
  getIstDateKey,
  isLoyaltyCardExpired,
  normalizeLoyaltyConfigForPlan,
  type StoreLoyaltyConfig,
} from '@/lib/loyalty/stamp-cards';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';

export function getLoyaltyCardRef(storeId: string, buyerUid: string) {
  return adminDb
    .collection('loyalty_cards')
    .doc(buildLoyaltyCardDocId(storeId, buyerUid));
}

export interface PreparedLoyaltyStampAward {
  eligible: boolean;
  cardRef?: FirebaseFirestore.DocumentReference;
  nextStamps?: number;
  stampsRequired?: number;
  rewardReady?: boolean;
  lastStampDateIst?: string;
  expiresAt?: string;
  storeId?: string;
  buyerUid?: string;
  storeName?: { en?: string; kn?: string };
  buyerName?: string;
  buyerPhone?: string;
}

/**
 * Reads store loyaltyConfig + buyer loyalty_card inside a Firestore transaction.
 * Fail-soft: never throws or blocks order delivery/completion.
 */
export async function prepareLoyaltyStampAwardInTx(
  tx: FirebaseFirestore.Transaction,
  params: {
    storeId: string;
    buyerUid: string;
    orderSubtotal: number;
    alreadyAwarded: boolean;
    buyerName?: string;
    buyerPhone?: string;
    now?: Date;
  }
): Promise<PreparedLoyaltyStampAward> {
  if (params.alreadyAwarded || !params.storeId || !params.buyerUid) {
    return { eligible: false };
  }
  try {
    const storeRef = adminDb.collection('stores').doc(params.storeId);
    const cardRef = getLoyaltyCardRef(params.storeId, params.buyerUid);
    const [storeSnap, cardSnap] = await Promise.all([tx.get(storeRef), tx.get(cardRef)]);
    if (!storeSnap.exists) return { eligible: false };

    const storeData = (storeSnap.data() || {}) as StorePlanLike & {
      loyaltyConfig?: unknown;
      name?: { en?: string; kn?: string };
    };
    const plan = resolveEffectivePlan(storeData);
    const config: StoreLoyaltyConfig = normalizeLoyaltyConfigForPlan(storeData.loyaltyConfig, plan);
    if (!config.enabled) return { eligible: false };
    if (!Number.isFinite(params.orderSubtotal) || params.orderSubtotal < config.minOrderAmount) {
      return { eligible: false };
    }

    const now = params.now ?? new Date();
    const todayIst = getIstDateKey(now);
    const cardData = cardSnap.exists ? cardSnap.data() || {} : {};
    if (String(cardData.lastStampDateIst || '') === todayIst) {
      return { eligible: false };
    }

    const expired = isLoyaltyCardExpired(
      typeof cardData.expiresAt === 'string' ? cardData.expiresAt : undefined,
      now.getTime()
    );
    const prevStamps = expired ? 0 : Math.max(0, Math.floor(Number(cardData.stamps) || 0));
    const nextStamps = Math.min(config.stampsRequired, prevStamps + 1);
    const rewardReady = expired
      ? nextStamps >= config.stampsRequired
      : cardData.rewardReady === true || nextStamps >= config.stampsRequired;
    const expiresAt = new Date(now.getTime() + config.expiryDays * 24 * 60 * 60 * 1000).toISOString();

    return {
      eligible: true,
      cardRef,
      nextStamps,
      stampsRequired: config.stampsRequired,
      rewardReady,
      lastStampDateIst: todayIst,
      expiresAt,
      storeId: params.storeId,
      buyerUid: params.buyerUid,
      storeName: storeData.name ?? { en: 'Store', kn: 'ಅಂಗಡಿ' },
      ...(params.buyerName ? { buyerName: params.buyerName.slice(0, 60) } : {}),
      ...(params.buyerPhone ? { buyerPhone: params.buyerPhone.slice(0, 16) } : {}),
    };
  } catch {
    return { eligible: false };
  }
}

export function applyLoyaltyStampAwardWritesInTx(
  tx: FirebaseFirestore.Transaction,
  prepared: PreparedLoyaltyStampAward,
  orderRef: FirebaseFirestore.DocumentReference,
  nowIso: string
): boolean {
  if (!prepared.eligible || !prepared.cardRef) return false;
  tx.set(
    prepared.cardRef,
    {
      storeId: prepared.storeId,
      buyerUid: prepared.buyerUid,
      stamps: prepared.nextStamps,
      stampsRequired: prepared.stampsRequired,
      rewardReady: prepared.rewardReady,
      lastStampDateIst: prepared.lastStampDateIst,
      expiresAt: prepared.expiresAt,
      storeName: prepared.storeName,
      ...(prepared.buyerName ? { buyerName: prepared.buyerName } : {}),
      ...(prepared.buyerPhone ? { buyerPhone: prepared.buyerPhone } : {}),
      updatedAt: nowIso,
    },
    { merge: true }
  );
  tx.update(orderRef, {
    loyaltyStampAwarded: true,
    updatedAt: nowIso,
  });
  return true;
}
