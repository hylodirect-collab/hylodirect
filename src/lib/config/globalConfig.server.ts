import 'server-only';
import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import {
  deepMergeGlobalConfig,
  GLOBAL_CONFIG_DEFAULTS,
  globalConfigSchema,
  type GlobalConfig,
  type GlobalConfigSnapshot,
} from '@/lib/config/globalConfigSchema';

export const GLOBAL_CONFIG_CACHE_TAG = 'global-config';
export const MAX_GLOBAL_CONFIG_SNAPSHOTS = 5;

export interface StoredGlobalConfigRecord {
  config: GlobalConfig;
  version: number;
  updatedAt: string;
  updatedByUid: string;
  updatedByEmail: string;
  snapshots: GlobalConfigSnapshot[];
}

function normalizeSnapshots(raw: unknown): GlobalConfigSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const valid: GlobalConfigSnapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const parsed = globalConfigSchema.safeParse(row.config);
    if (!parsed.success) continue;
    const version =
      typeof row.version === 'number' && Number.isFinite(row.version)
        ? Math.max(1, Math.floor(row.version))
        : 1;
    valid.push({
      version,
      config: parsed.data,
      savedAt: typeof row.savedAt === 'string' ? row.savedAt : '',
      savedByEmail: typeof row.savedByEmail === 'string' ? row.savedByEmail : '',
      ...(typeof row.note === 'string' && row.note.trim() ? { note: row.note.trim() } : {}),
    });
  }
  return valid
    .sort((a, b) => b.version - a.version)
    .slice(0, MAX_GLOBAL_CONFIG_SNAPSHOTS);
}

/**
 * Uncached direct Admin SDK point-read used by write/rollback/reset handlers
 * so mutations never read stale cached versions.
 */
export async function readGlobalConfigUncached(): Promise<StoredGlobalConfigRecord> {
  try {
    const snap = await adminDb.collection('platform_settings').doc('global').get();
    if (!snap.exists) {
      return {
        config: structuredClone(GLOBAL_CONFIG_DEFAULTS),
        version: 1,
        updatedAt: new Date(0).toISOString(),
        updatedByUid: '',
        updatedByEmail: '',
        snapshots: [],
      };
    }
    const raw = snap.data() || {};
    // Prefer nested globalConfigJson when present, otherwise seed businessRules from existing flat fields.
    const rawNested =
      raw.globalConfigJson && typeof raw.globalConfigJson === 'object'
        ? (raw.globalConfigJson as Record<string, unknown>)
        : {};
    const fallbackBusinessRules: Record<string, unknown> = {};
    if (
      raw.commissionRate !== undefined &&
      Number.isFinite(Number(raw.commissionRate)) &&
      Number(raw.commissionRate) >= 0 &&
      Number(raw.commissionRate) <= 0.2
    ) {
      fallbackBusinessRules.commissionRate = Number(raw.commissionRate);
    }
    if (
      raw.gracePeriodDays !== undefined &&
      Number.isInteger(Number(raw.gracePeriodDays)) &&
      Number(raw.gracePeriodDays) >= 1 &&
      Number(raw.gracePeriodDays) <= 30
    ) {
      fallbackBusinessRules.gracePeriodDays = Number(raw.gracePeriodDays);
    }
    const overrideSource = {
      ...rawNested,
      businessRules: {
        ...fallbackBusinessRules,
        ...(rawNested.businessRules && typeof rawNested.businessRules === 'object'
          ? (rawNested.businessRules as Record<string, unknown>)
          : {}),
      },
    };
    const config = deepMergeGlobalConfig(GLOBAL_CONFIG_DEFAULTS, overrideSource);
    const version =
      typeof raw.globalConfigVersion === 'number' && Number.isFinite(raw.globalConfigVersion)
        ? Math.max(1, Math.floor(raw.globalConfigVersion))
        : 1;

    return {
      config,
      version,
      updatedAt:
        typeof raw.globalConfigUpdatedAt === 'string'
          ? raw.globalConfigUpdatedAt
          : typeof raw.updatedAt === 'string'
            ? raw.updatedAt
            : '',
      updatedByUid:
        typeof raw.globalConfigUpdatedByUid === 'string'
          ? raw.globalConfigUpdatedByUid
          : typeof raw.updatedByUid === 'string'
            ? raw.updatedByUid
            : '',
      updatedByEmail:
        typeof raw.globalConfigUpdatedByEmail === 'string'
          ? raw.globalConfigUpdatedByEmail
          : typeof raw.updatedByEmail === 'string'
            ? raw.updatedByEmail
            : '',
      snapshots: normalizeSnapshots(raw.globalConfigSnapshots),
    };
  } catch (error) {
    console.error('[globalConfig.server] readGlobalConfigUncached failed, using defaults:', error);
    return {
      config: structuredClone(GLOBAL_CONFIG_DEFAULTS),
      version: 1,
      updatedAt: '',
      updatedByUid: '',
      updatedByEmail: '',
      snapshots: [],
    };
  }
}

/**
 * Cached server loader backed by `unstable_cache` with tag `global-config` (120s TTL).
 * Fails soft to checked-in defaults when `platform_settings/global` is missing or unreadable.
 */
export const getGlobalConfig = unstable_cache(
  async (): Promise<GlobalConfig> => {
    const record = await readGlobalConfigUncached();
    return record.config;
  },
  ['hylo-global-config-v1'],
  {
    tags: [GLOBAL_CONFIG_CACHE_TAG, 'platform-settings'],
    revalidate: 120,
  }
);
