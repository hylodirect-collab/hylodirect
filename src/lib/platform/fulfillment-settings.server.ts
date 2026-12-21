import 'server-only';
import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import {
  DEFAULT_FULFILLMENT_SETTINGS,
  type FulfillmentSettings,
} from '@/types/platform';

export const FULFILLMENT_SETTINGS_CACHE_TAG = 'fulfillment-settings';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export function normalizeFulfillmentSettings(rawValue: unknown): FulfillmentSettings {
  const raw = isRecord(rawValue) ? rawValue : {};
  return {
    runnerEnabled:
      typeof raw.runnerEnabled === 'boolean'
        ? raw.runnerEnabled
        : DEFAULT_FULFILLMENT_SETTINGS.runnerEnabled,
    storeDeliveryEnabled:
      typeof raw.storeDeliveryEnabled === 'boolean'
        ? raw.storeDeliveryEnabled
        : DEFAULT_FULFILLMENT_SETTINGS.storeDeliveryEnabled,
    selfPickupEnabled:
      typeof raw.selfPickupEnabled === 'boolean'
        ? raw.selfPickupEnabled
        : DEFAULT_FULFILLMENT_SETTINGS.selfPickupEnabled,
    runnerNote:
      typeof raw.runnerNote === 'string'
        ? raw.runnerNote.trim().slice(0, 240)
        : DEFAULT_FULFILLMENT_SETTINGS.runnerNote,
    defaultPickupPrepMinutes: boundedNumber(
      raw.defaultPickupPrepMinutes,
      DEFAULT_FULFILLMENT_SETTINGS.defaultPickupPrepMinutes,
      5,
      120
    ),
    defaultDeliveryFee: boundedNumber(
      raw.defaultDeliveryFee,
      DEFAULT_FULFILLMENT_SETTINGS.defaultDeliveryFee,
      0,
      500
    ),
    defaultFreeDeliveryMinCart: boundedNumber(
      raw.defaultFreeDeliveryMinCart,
      DEFAULT_FULFILLMENT_SETTINGS.defaultFreeDeliveryMinCart,
      0,
      50000
    ),
  };
}

export const getFulfillmentSettings = unstable_cache(
  async (): Promise<FulfillmentSettings> => {
    const snapshot = await adminDb.collection('platform_config').doc('fulfillment').get();
    return normalizeFulfillmentSettings(snapshot.exists ? snapshot.data() : undefined);
  },
  ['hylo-cached-fulfillment-settings-v1'],
  { tags: [FULFILLMENT_SETTINGS_CACHE_TAG], revalidate: 900 }
);
