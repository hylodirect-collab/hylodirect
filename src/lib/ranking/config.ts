import { unstable_cache } from 'next/cache';
import { adminDb, isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  getCachedCities,
  rankingConfigTag,
} from '@/lib/cache/firestore-cache.server';
import type { CityConfig } from '@/types/admin';
import {
  DEFAULT_TIMEZONE,
  type PlanBoostConfig,
  type RankingConfig,
  type RankingTimeSlot,
  type RankingWeights,
  type ResolvedRankingConfig,
  type TownRankingConfigOverride,
} from './types';

export const RANKING_CONFIG_COLLECTION = 'ranking_config';
export const RANKING_CONFIG_GLOBAL_DOC = 'global';
export const RANKING_CONFIG_TOWNS_SUBCOLLECTION = 'towns';

const IN_MEMORY_CACHE_TTL_MS = 5 * 60 * 1000;
const IN_MEMORY_CACHE_MAX_ENTRIES = 100;

export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  affinity: 0.3,
  reorder: 0.25,
  popularity: 0.2,
  qualityTrust: 0.15,
  timeOfDay: 0.1,
};

export const DEFAULT_RANKING_TIME_SLOTS: RankingTimeSlot[] = [
  {
    id: 'morning_essentials',
    label: 'Morning Essentials',
    startHour: 5,
    endHour: 11,
    categoryBoosts: {
      'dairy-bakery': 1.0,
      'fresh-vegetables': 0.85,
      'tea-coffee-snacks': 0.75,
      'pooja-daily-needs': 0.7,
    },
  },
  {
    id: 'midday_staples',
    label: 'Midday Cooking & Staples',
    startHour: 11,
    endHour: 16,
    categoryBoosts: {
      'rice-atta-grains': 1.0,
      'dals-pulses': 0.95,
      'oils-ghee': 0.85,
      'spices-masalas': 0.85,
      'fresh-vegetables': 0.8,
      'groceries-kirana': 0.7,
    },
  },
  {
    id: 'evening_snacks',
    label: 'Evening Tea & Snacks',
    startHour: 16,
    endHour: 21,
    categoryBoosts: {
      'tea-coffee-snacks': 1.0,
      'dairy-bakery': 0.85,
      'sauces-pickles-instant': 0.8,
      'fresh-vegetables': 0.65,
    },
  },
  {
    id: 'late_convenience',
    label: 'Late Convenience & Care',
    startHour: 21,
    endHour: 5,
    categoryBoosts: {
      'home-personal-care': 0.9,
      'sauces-pickles-instant': 0.85,
      'groceries-kirana': 0.75,
      'dairy-bakery': 0.6,
    },
  },
];

export const DEFAULT_PLAN_BOOST_CONFIG: PlanBoostConfig = {
  enabled: false,
  growthBoost: 0,
  powerBoost: 0,
};

export function sanitizePlanBoostConfig(raw: unknown): PlanBoostConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PLAN_BOOST_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const growthRaw = Number(obj.growthBoost);
  const powerRaw = Number(obj.powerBoost);
  return {
    enabled: obj.enabled === true,
    growthBoost:
      Number.isFinite(growthRaw) ? Math.min(10, Math.max(0, Math.round(growthRaw * 10) / 10)) : 0,
    powerBoost:
      Number.isFinite(powerRaw) ? Math.min(15, Math.max(0, Math.round(powerRaw * 10) / 10)) : 0,
  };
}

export const DEFAULT_RANKING_CONFIG: RankingConfig = {
  version: '1',
  enabled: true,
  weights: { ...DEFAULT_RANKING_WEIGHTS },
  epsilon: 0.15,
  maxConsecutiveCategory: 3,
  newItemDays: 7,
  maxShelfItems: 12,
  timeSlots: DEFAULT_RANKING_TIME_SLOTS,
  planBoost: { ...DEFAULT_PLAN_BOOST_CONFIG },
};

interface CachedConfigEntry {
  value: ResolvedRankingConfig;
  cachedAt: number;
}

const g = globalThis as {
  __hyloRankingConfigCache?: Map<string, CachedConfigEntry>;
};

function getInMemoryConfigCache(): Map<string, CachedConfigEntry> {
  if (!g.__hyloRankingConfigCache) {
    g.__hyloRankingConfigCache = new Map();
  }
  return g.__hyloRankingConfigCache;
}

export function clearRankingConfigCache(cityId?: string): void {
  const cache = getInMemoryConfigCache();
  if (!cityId) {
    cache.clear();
    return;
  }
  const cleanPrefix = `${sanitizeCityId(cityId)}:`;
  for (const key of cache.keys()) {
    if (key.startsWith(cleanPrefix)) {
      cache.delete(key);
    }
  }
}

export function sanitizeCityId(cityId: string | null | undefined): string {
  const clean = typeof cityId === 'string' ? cityId.trim().toLowerCase() : '';
  if (!clean || clean.includes('/') || clean.length > 80) return '';
  return clean;
}

/**
 * Logical spec paths are `ranking_config/global` and `ranking_config/towns/{cityId}`.
 * Because Firestore requires an even number of path segments for documents, the per-town
 * document lives at `ranking_config/global/towns/{cityId}`.
 */
export function getRankingConfigFirestorePaths(cityId: string): {
  globalDocPath: string;
  townDocPath: string;
  logicalTownPath: string;
} {
  const cleanCity = sanitizeCityId(cityId);
  return {
    globalDocPath: `${RANKING_CONFIG_COLLECTION}/${RANKING_CONFIG_GLOBAL_DOC}`,
    townDocPath: `${RANKING_CONFIG_COLLECTION}/${RANKING_CONFIG_GLOBAL_DOC}/${RANKING_CONFIG_TOWNS_SUBCOLLECTION}/${cleanCity}`,
    logicalTownPath: `${RANKING_CONFIG_COLLECTION}/${RANKING_CONFIG_TOWNS_SUBCOLLECTION}/${cleanCity}`,
  };
}

export function isValidIanaTimezone(tz: string | null | undefined): tz is string {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() }).format(0);
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz: string | null | undefined): string {
  if (isValidIanaTimezone(tz)) return tz.trim();
  return DEFAULT_TIMEZONE;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeWeights(
  raw: Partial<RankingWeights> | null | undefined,
  base: RankingWeights
): RankingWeights {
  if (!raw || typeof raw !== 'object') return { ...base };
  return {
    affinity: clampFinite(raw.affinity, 0, 1, base.affinity),
    reorder: clampFinite(raw.reorder, 0, 1, base.reorder),
    popularity: clampFinite(raw.popularity, 0, 1, base.popularity),
    qualityTrust: clampFinite(raw.qualityTrust, 0, 1, base.qualityTrust),
    timeOfDay: clampFinite(raw.timeOfDay, 0, 1, base.timeOfDay),
  };
}

function sanitizeTimeSlots(
  raw: unknown,
  fallback: RankingTimeSlot[]
): RankingTimeSlot[] {
  if (!Array.isArray(raw)) return fallback;
  const cleaned: RankingTimeSlot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<RankingTimeSlot>;
    const startHour = Number(item.startHour);
    const endHour = Number(item.endHour);
    if (
      !Number.isInteger(startHour) ||
      startHour < 0 ||
      startHour > 23 ||
      !Number.isInteger(endHour) ||
      endHour < 0 ||
      endHour > 24
    ) {
      continue;
    }
    const boosts: Record<string, number> = {};
    if (item.categoryBoosts && typeof item.categoryBoosts === 'object') {
      for (const [catId, score] of Object.entries(item.categoryBoosts)) {
        const cleanCat = catId.trim();
        if (!cleanCat) continue;
        boosts[cleanCat] = clampFinite(score, 0, 1, 0);
      }
    }
    const boostedCategoryIds = Array.isArray(item.boostedCategoryIds)
      ? item.boostedCategoryIds
          .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          .map((c) => c.trim())
      : undefined;
    cleaned.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `slot_${cleaned.length + 1}`,
      ...(typeof item.label === 'string' && item.label.trim() ? { label: item.label.trim() } : {}),
      startHour,
      endHour,
      ...(Object.keys(boosts).length > 0 ? { categoryBoosts: boosts } : {}),
      ...(boostedCategoryIds && boostedCategoryIds.length > 0 ? { boostedCategoryIds } : {}),
    });
  }
  return cleaned.length > 0 ? cleaned : fallback;
}

export function resolveRankingConfigFromDocs(params: {
  cityId: string;
  globalRaw?: Partial<RankingConfig> | Record<string, unknown> | null;
  townRaw?: Partial<TownRankingConfigOverride> | Record<string, unknown> | null;
  cityTimezone?: string | null;
  configVersion?: string;
}): ResolvedRankingConfig {
  const cleanCityId = sanitizeCityId(params.cityId) || 'unknown';
  const globalRaw = params.globalRaw && typeof params.globalRaw === 'object'
    ? (params.globalRaw as Partial<RankingConfig>)
    : null;

  const globalEnabled = globalRaw?.enabled !== false;
  const globalBase: RankingConfig = globalRaw && globalEnabled
    ? {
        version: String(globalRaw.version ?? params.configVersion ?? DEFAULT_RANKING_CONFIG.version),
        enabled: true,
        weights: sanitizeWeights(globalRaw.weights, DEFAULT_RANKING_CONFIG.weights),
        epsilon: clampFinite(globalRaw.epsilon, 0, 0.5, DEFAULT_RANKING_CONFIG.epsilon),
        maxConsecutiveCategory: Math.floor(
          clampFinite(
            globalRaw.maxConsecutiveCategory,
            1,
            20,
            DEFAULT_RANKING_CONFIG.maxConsecutiveCategory
          )
        ),
        newItemDays: Math.floor(
          clampFinite(globalRaw.newItemDays, 1, 90, DEFAULT_RANKING_CONFIG.newItemDays)
        ),
        maxShelfItems: Math.floor(
          clampFinite(globalRaw.maxShelfItems, 1, 40, DEFAULT_RANKING_CONFIG.maxShelfItems)
        ),
        timeSlots: sanitizeTimeSlots(globalRaw.timeSlots, DEFAULT_RANKING_CONFIG.timeSlots),
        planBoost: sanitizePlanBoostConfig(globalRaw.planBoost),
        ...(typeof globalRaw.updatedAt === 'string' ? { updatedAt: globalRaw.updatedAt } : {}),
      }
    : {
        ...DEFAULT_RANKING_CONFIG,
        version: String(params.configVersion ?? DEFAULT_RANKING_CONFIG.version),
        weights: { ...DEFAULT_RANKING_CONFIG.weights },
        timeSlots: [...DEFAULT_RANKING_CONFIG.timeSlots],
        planBoost: sanitizePlanBoostConfig(globalRaw?.planBoost),
      };

  const townRaw =
    params.townRaw && typeof params.townRaw === 'object'
      ? (params.townRaw as Partial<TownRankingConfigOverride>)
      : null;

  const townCityMatches =
    !townRaw?.cityId || sanitizeCityId(townRaw.cityId) === cleanCityId;
  const townEnabled = Boolean(townRaw && townRaw.enabled !== false && townCityMatches);

  const resolvedTimezone = normalizeTimezone(
    (townEnabled && townRaw?.timezone) || params.cityTimezone || DEFAULT_TIMEZONE
  );

  if (!townEnabled || !townRaw) {
    return {
      ...globalBase,
      cityId: cleanCityId,
      timezone: resolvedTimezone,
      source: globalRaw && globalEnabled ? 'global_doc' : 'global_default',
      townOverrideApplied: false,
    };
  }

  return {
    version: String(townRaw.version ?? globalBase.version),
    enabled: true,
    weights: sanitizeWeights(townRaw.weights, globalBase.weights),
    epsilon: clampFinite(townRaw.epsilon, 0, 0.5, globalBase.epsilon),
    maxConsecutiveCategory: Math.floor(
      clampFinite(townRaw.maxConsecutiveCategory, 1, 20, globalBase.maxConsecutiveCategory)
    ),
    newItemDays: Math.floor(clampFinite(townRaw.newItemDays, 1, 90, globalBase.newItemDays)),
    maxShelfItems: Math.floor(clampFinite(townRaw.maxShelfItems, 1, 40, globalBase.maxShelfItems)),
    timeSlots: sanitizeTimeSlots(townRaw.timeSlots, globalBase.timeSlots),
    ...(typeof townRaw.updatedAt === 'string'
      ? { updatedAt: townRaw.updatedAt }
      : globalBase.updatedAt
        ? { updatedAt: globalBase.updatedAt }
        : {}),
    cityId: cleanCityId,
    timezone: resolvedTimezone,
    source: 'town_override',
    townOverrideApplied: true,
  };
}

export async function resolveCityTimezone(
  cityId: string,
  citiesList?: Array<Partial<CityConfig> & { id: string }>
): Promise<string> {
  const cleanCity = sanitizeCityId(cityId);
  if (!cleanCity) return DEFAULT_TIMEZONE;

  if (Array.isArray(citiesList)) {
    const match = citiesList.find((c) => sanitizeCityId(c.id) === cleanCity);
    if (match && typeof match.timezone === 'string') {
      return normalizeTimezone(match.timezone);
    }
  }

  if (!isFirebaseAdminConfigured) {
    return DEFAULT_TIMEZONE;
  }

  try {
    const cachedCities = await getCachedCities().catch(() => []);
    const cachedMatch = cachedCities.find((c) => sanitizeCityId(c.id) === cleanCity);
    const cachedTz = cachedMatch ? (cachedMatch as { timezone?: unknown }).timezone : undefined;
    if (typeof cachedTz === 'string' && cachedTz.trim()) {
      return normalizeTimezone(cachedTz);
    }
    if (!cachedMatch) {
      const citySnap = await adminDb.collection('cities').doc(cleanCity).get();
      if (citySnap.exists) {
        const tz = citySnap.get('timezone');
        if (typeof tz === 'string' && tz.trim()) {
          return normalizeTimezone(tz);
        }
      }
    }
  } catch {
    // Graceful fallback when Firestore or Next cache is unavailable
  }

  return DEFAULT_TIMEZONE;
}

async function fetchPublicConfigVersionUncached(): Promise<string> {
  if (!isFirebaseAdminConfigured) return '1';
  try {
    const snap = await adminDb.collection('platform_settings').doc('public_config_meta').get();
    return snap.exists ? String(snap.data()?.version || '1') : '1';
  } catch {
    return '1';
  }
}

async function getConfigVersionCached(): Promise<string> {
  try {
    const runner = unstable_cache(
      fetchPublicConfigVersionUncached,
      ['hylo-ranking-public-config-version-v1'],
      { tags: [CACHE_TAGS.SETTINGS, CACHE_TAGS.RANKING_CONFIG], revalidate: 300 }
    );
    return await runner();
  } catch {
    return fetchPublicConfigVersionUncached();
  }
}

async function loadRankingConfigFromFirestore(
  cleanCityId: string,
  configVersion: string,
  citiesList?: Array<Partial<CityConfig> & { id: string }>,
  explicitTimezone?: string
): Promise<ResolvedRankingConfig> {
  const timezonePromise = explicitTimezone
    ? Promise.resolve(normalizeTimezone(explicitTimezone))
    : resolveCityTimezone(cleanCityId, citiesList);

  if (!isFirebaseAdminConfigured || !cleanCityId) {
    const timezone = await timezonePromise;
    return resolveRankingConfigFromDocs({
      cityId: cleanCityId || 'unknown',
      cityTimezone: timezone,
      configVersion,
    });
  }

  const globalRef = adminDb.collection(RANKING_CONFIG_COLLECTION).doc(RANKING_CONFIG_GLOBAL_DOC);
  const townRef = globalRef.collection(RANKING_CONFIG_TOWNS_SUBCOLLECTION).doc(cleanCityId);

  const [globalSnap, townSnap, cityTimezone] = await Promise.all([
    globalRef.get().catch(() => null),
    townRef.get().catch(() => null),
    timezonePromise,
  ]);

  return resolveRankingConfigFromDocs({
    cityId: cleanCityId,
    globalRaw: globalSnap?.exists ? (globalSnap.data() as Record<string, unknown>) : null,
    townRaw: townSnap?.exists ? (townSnap.data() as Record<string, unknown>) : null,
    cityTimezone,
    configVersion,
  });
}

export async function getRankingConfig(
  cityId: string,
  options?: {
    configVersion?: string;
    citiesList?: Array<Partial<CityConfig> & { id: string }>;
    timezone?: string;
    bypassCache?: boolean;
  }
): Promise<ResolvedRankingConfig> {
  const cleanCityId = sanitizeCityId(cityId);
  if (!cleanCityId) {
    return resolveRankingConfigFromDocs({
      cityId: 'unknown',
      cityTimezone: options?.timezone || DEFAULT_TIMEZONE,
      configVersion: options?.configVersion || '1',
    });
  }

  const versionKey = String(options?.configVersion || (await getConfigVersionCached()));
  const cacheKey = `${cleanCityId}:${versionKey}`;
  const now = Date.now();
  const memCache = getInMemoryConfigCache();

  if (!options?.bypassCache) {
    const memHit = memCache.get(cacheKey);
    if (memHit && now - memHit.cachedAt < IN_MEMORY_CACHE_TTL_MS) {
      if (options?.timezone) {
        const requestedTz = normalizeTimezone(options.timezone);
        if (memHit.value.timezone !== requestedTz) {
          return { ...memHit.value, timezone: requestedTz };
        }
      }
      return memHit.value;
    }
  }

  let resolved: ResolvedRankingConfig;
  if (options?.bypassCache || !isFirebaseAdminConfigured) {
    resolved = await loadRankingConfigFromFirestore(
      cleanCityId,
      versionKey,
      options?.citiesList,
      options?.timezone
    );
  } else {
    try {
      const nextCached = unstable_cache(
        async () =>
          loadRankingConfigFromFirestore(
            cleanCityId,
            versionKey,
            options?.citiesList
          ),
        ['hylo-ranking-config-v1', cleanCityId, versionKey],
        {
          tags: [
            CACHE_TAGS.RANKING_CONFIG,
            CACHE_TAGS.SETTINGS,
            CACHE_TAGS.CITIES,
            rankingConfigTag(cleanCityId),
          ],
          revalidate: 900,
        }
      );
      resolved = await nextCached();
    } catch {
      resolved = await loadRankingConfigFromFirestore(
        cleanCityId,
        versionKey,
        options?.citiesList
      );
    }
    if (options?.timezone) {
      resolved = {
        ...resolved,
        timezone: normalizeTimezone(options.timezone),
      };
    }
  }

  if (memCache.size >= IN_MEMORY_CACHE_MAX_ENTRIES && !memCache.has(cacheKey)) {
    const oldestKey = memCache.keys().next().value;
    if (oldestKey) memCache.delete(oldestKey);
  }
  memCache.set(cacheKey, { value: resolved, cachedAt: now });

  return resolved;
}
