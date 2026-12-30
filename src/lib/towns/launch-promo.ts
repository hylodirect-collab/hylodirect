export type TownPromoMode = 'first_n_sellers' | 'days_from_town_launch' | 'both';
export type TownPromoDurationType = 'fixed_town_end' | 'rolling_from_approval';

export interface TownPromoConfig {
  enabled: boolean;
  promoPlan: 'growth' | 'power';
  mode: TownPromoMode;
  firstNSellers: number;
  launchWindowDays: number;
  grantDurationType: TownPromoDurationType;
  rollingFreeDays: number;
}

export interface LaunchPromoGrant {
  townId: string;
  slotNumber: number;
  mode: TownPromoMode;
  promoPlan: 'growth' | 'power';
  grantedAt: string;
}

export interface TownClockState {
  townId: string;
  name?: string;
  district?: string;
  state?: string;
  status?: 'open_for_sellers' | 'live';
  launchedAt: string | null;
  activeStoreCount: number;
  promoSlotsClaimed: number;
  interestCount?: number;
  launchPromoOverride?: Partial<TownPromoConfig> | null;
}

const DAY_MS = 86_400_000;

export function mergeTownPromoConfig(
  defaults: TownPromoConfig,
  override?: Partial<TownPromoConfig> | null
): TownPromoConfig {
  if (!override || typeof override !== 'object') {
    return { ...defaults };
  }
  return {
    enabled: typeof override.enabled === 'boolean' ? override.enabled : defaults.enabled,
    promoPlan:
      override.promoPlan === 'growth' || override.promoPlan === 'power'
        ? override.promoPlan
        : defaults.promoPlan,
    mode:
      override.mode === 'first_n_sellers' ||
      override.mode === 'days_from_town_launch' ||
      override.mode === 'both'
        ? override.mode
        : defaults.mode,
    firstNSellers:
      typeof override.firstNSellers === 'number' &&
      Number.isInteger(override.firstNSellers) &&
      override.firstNSellers >= 1 &&
      override.firstNSellers <= 500
        ? override.firstNSellers
        : defaults.firstNSellers,
    launchWindowDays:
      typeof override.launchWindowDays === 'number' &&
      Number.isInteger(override.launchWindowDays) &&
      override.launchWindowDays >= 1 &&
      override.launchWindowDays <= 365
        ? override.launchWindowDays
        : defaults.launchWindowDays,
    grantDurationType:
      override.grantDurationType === 'fixed_town_end' ||
      override.grantDurationType === 'rolling_from_approval'
        ? override.grantDurationType
        : defaults.grantDurationType,
    rollingFreeDays:
      typeof override.rollingFreeDays === 'number' &&
      Number.isInteger(override.rollingFreeDays) &&
      override.rollingFreeDays >= 1 &&
      override.rollingFreeDays <= 365
        ? override.rollingFreeDays
        : defaults.rollingFreeDays,
  };
}

export interface ApprovalTransitionResult {
  nextTownState: {
    townId: string;
    status: 'open_for_sellers' | 'live';
    launchedAt: string | null;
    activeStoreCount: number;
    promoSlotsClaimed: number;
    updatedAt: string;
  };
  storePromoPatch: {
    planId: 'growth' | 'power';
    subscriptionPlanId: 'growth' | 'power';
    planExpiresAt: string;
    launchPromoGranted: LaunchPromoGrant;
  } | null;
  granted: boolean;
  slotNumber: number | null;
  clockStartedNow: boolean;
}

/**
 * Pure, atomic-ready state transition invoked inside Admin store approval transactions.
 * - Never resets `launchedAt` once set.
 * - Never consumes a second slot if `storeAlreadyGranted` is true.
 * - Freezes grant metadata onto the store doc so later config edits cannot revoke it.
 */
export function evaluateTownApprovalTransition(input: {
  town: TownClockState;
  storeAlreadyApproved: boolean;
  storeAlreadyGranted: boolean;
  promoDefault: TownPromoConfig;
  minSellersToStartTownClock: number;
  nowIso: string;
}): ApprovalTransitionResult {
  const {
    town,
    storeAlreadyApproved,
    storeAlreadyGranted,
    promoDefault,
    minSellersToStartTownClock,
    nowIso,
  } = input;

  const promo = mergeTownPromoConfig(promoDefault, town.launchPromoOverride);
  const nowMs = Date.parse(nowIso);
  const safeMin = Math.max(1, Math.floor(minSellersToStartTownClock || 1));

  const nextActiveStoreCount = Math.max(0, Math.floor(town.activeStoreCount || 0)) + (storeAlreadyApproved ? 0 : 1);
  let nextLaunchedAt: string | null = town.launchedAt || null;
  let nextStatus: 'open_for_sellers' | 'live' = town.status === 'live' || nextLaunchedAt ? 'live' : 'open_for_sellers';
  let clockStartedNow = false;

  if (!nextLaunchedAt && nextActiveStoreCount >= safeMin) {
    nextLaunchedAt = nowIso;
    nextStatus = 'live';
    clockStartedNow = true;
  }

  let nextPromoSlotsClaimed = Math.max(0, Math.floor(town.promoSlotsClaimed || 0));
  let storePromoPatch: ApprovalTransitionResult['storePromoPatch'] = null;
  let granted = false;
  let slotNumber: number | null = null;

  if (promo.enabled && !storeAlreadyGranted) {
    const launchedMs = nextLaunchedAt ? Date.parse(nextLaunchedAt) : nowMs;
    const withinSlots = nextPromoSlotsClaimed < promo.firstNSellers;
    const withinWindow =
      Number.isFinite(launchedMs) &&
      Number.isFinite(nowMs) &&
      nowMs <= launchedMs + promo.launchWindowDays * DAY_MS;

    const eligible =
      promo.mode === 'first_n_sellers'
        ? withinSlots
        : promo.mode === 'days_from_town_launch'
          ? withinWindow
          : withinSlots && withinWindow;

    if (eligible) {
      nextPromoSlotsClaimed += 1;
      slotNumber = nextPromoSlotsClaimed;
      granted = true;

      const expiryMs =
        promo.grantDurationType === 'fixed_town_end' && Number.isFinite(launchedMs)
          ? launchedMs + promo.launchWindowDays * DAY_MS
          : nowMs + promo.rollingFreeDays * DAY_MS;

      storePromoPatch = {
        planId: promo.promoPlan,
        subscriptionPlanId: promo.promoPlan,
        planExpiresAt: new Date(expiryMs).toISOString(),
        launchPromoGranted: {
          townId: town.townId,
          slotNumber,
          mode: promo.mode,
          promoPlan: promo.promoPlan,
          grantedAt: nowIso,
        },
      };
    }
  }

  return {
    nextTownState: {
      townId: town.townId,
      status: nextStatus,
      launchedAt: nextLaunchedAt,
      activeStoreCount: nextActiveStoreCount,
      promoSlotsClaimed: nextPromoSlotsClaimed,
      updatedAt: nowIso,
    },
    storePromoPatch,
    granted,
    slotNumber,
    clockStartedNow,
  };
}
