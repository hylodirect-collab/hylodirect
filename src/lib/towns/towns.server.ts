import 'server-only';
import { adminDb } from '@/lib/firebase/admin';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { normalizeKarnatakaTown } from '@/lib/towns/karnataka';
import { mergeTownPromoConfig, type TownClockState } from '@/lib/towns/launch-promo';

export const TOWNS_COLLECTION = 'towns';

/**
 * Idempotently provisions `towns/{townId}` without ever overwriting an existing
 * town's `launchedAt`, `activeStoreCount`, `promoSlotsClaimed`, or `interestCount`.
 */
export async function ensureTownDoc(
  rawTownId: string,
  meta?: { name?: string; district?: string; pinCode?: string }
): Promise<TownClockState> {
  const norm = normalizeKarnatakaTown({
    townId: rawTownId,
    townName: meta?.name || rawTownId,
    district: meta?.district || '',
    pinCode: meta?.pinCode || '',
  });
  const townId = norm.townId || rawTownId.trim().toLowerCase();
  const ref = adminDb.collection(TOWNS_COLLECTION).doc(townId);
  const nowIso = new Date().toISOString();

  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) {
      const d = snap.data() || {};
      return {
        townId,
        name: typeof d.name === 'string' && d.name ? d.name : norm.name,
        district: typeof d.district === 'string' ? d.district : norm.district,
        state: 'Karnataka',
        status: d.status === 'live' ? 'live' : 'open_for_sellers',
        launchedAt: typeof d.launchedAt === 'string' ? d.launchedAt : null,
        activeStoreCount: Math.max(0, Math.floor(Number(d.activeStoreCount) || 0)),
        promoSlotsClaimed: Math.max(0, Math.floor(Number(d.promoSlotsClaimed) || 0)),
        interestCount: Math.max(0, Math.floor(Number(d.interestCount) || 0)),
        launchPromoOverride:
          d.launchPromoOverride && typeof d.launchPromoOverride === 'object'
            ? (d.launchPromoOverride as TownClockState['launchPromoOverride'])
            : null,
      };
    }

    const fresh: Record<string, unknown> = {
      townId,
      name: norm.name || townId,
      district: norm.district || '',
      state: 'Karnataka',
      status: 'open_for_sellers',
      launchedAt: null,
      activeStoreCount: 0,
      promoSlotsClaimed: 0,
      interestCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    tx.set(ref, fresh);
    return {
      townId,
      name: String(fresh.name),
      district: String(fresh.district),
      state: 'Karnataka',
      status: 'open_for_sellers',
      launchedAt: null,
      activeStoreCount: 0,
      promoSlotsClaimed: 0,
      interestCount: 0,
      launchPromoOverride: null,
    };
  });
}

export async function getTownPromoStatus(townId: string) {
  const norm = normalizeKarnatakaTown({ townId, townName: townId });
  const safeId = norm.townId || townId.trim().toLowerCase();
  const [snap, globalConfig] = await Promise.all([
    adminDb.collection(TOWNS_COLLECTION).doc(safeId).get(),
    getGlobalConfig(),
  ]);
  const data = snap.exists ? snap.data() || {} : {};
  const promo = mergeTownPromoConfig(
    globalConfig.launch.townPromoDefault,
    data.launchPromoOverride && typeof data.launchPromoOverride === 'object'
      ? (data.launchPromoOverride as TownClockState['launchPromoOverride'])
      : null
  );
  const claimed = Math.max(0, Math.floor(Number(data.promoSlotsClaimed) || 0));
  const remaining = Math.max(0, promo.firstNSellers - claimed);
  return {
    townId: safeId,
    townName: typeof data.name === 'string' && data.name ? data.name : norm.name,
    status: data.status === 'live' ? 'live' : 'open_for_sellers',
    launchedAt: typeof data.launchedAt === 'string' ? data.launchedAt : null,
    activeStoreCount: Math.max(0, Math.floor(Number(data.activeStoreCount) || 0)),
    interestCount: Math.max(0, Math.floor(Number(data.interestCount) || 0)),
    promoEnabled: promo.enabled,
    promoPlan: promo.promoPlan,
    firstNSellers: promo.firstNSellers,
    promoSlotsClaimed: claimed,
    remainingSpots: remaining,
    launchWindowDays: promo.launchWindowDays,
  };
}
