import 'server-only';

import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS } from '@/lib/cache/firestore-cache.server';
import { isValidUpiId } from '@/lib/payments/upi';

export interface PlatformPaymentConfig {
  upiId: string;
  upiName: string;
  isConfigured: boolean;
  source: 'platform_settings' | 'platform_config' | 'env' | 'unset';
}

function readServerEnvPayments(): { upiId: string; upiName: string } {
  const upiId = (process.env.HYLODIRECT_UPI_ID || '').trim();
  const upiName = (process.env.HYLODIRECT_UPI_NAME || '').trim();
  return { upiId, upiName };
}

/**
 * Server-only helper resolving HyloDirect's business UPI config.
 * Reads `platform_settings/global.payments`, falls back to `platform_config/payments`
 * (and legacy `platform_configs/payments` if present), then server-only env vars
 * `HYLODIRECT_UPI_ID` and `HYLODIRECT_UPI_NAME` (never `NEXT_PUBLIC_*`).
 */
export const getPlatformPaymentConfig = unstable_cache(
  async (): Promise<PlatformPaymentConfig> => {
    const [globalSnap, configSnap] = await Promise.all([
      adminDb.collection('platform_settings').doc('global').get(),
      adminDb.collection('platform_config').doc('payments').get(),
    ]);

    const globalPayments =
      globalSnap.exists &&
      globalSnap.get('payments') &&
      typeof globalSnap.get('payments') === 'object'
        ? (globalSnap.get('payments') as Record<string, unknown>)
        : null;

    const configData = configSnap.exists ? (configSnap.data() as Record<string, unknown>) : null;
    const envFallback = readServerEnvPayments();

    const globalUpiId = typeof globalPayments?.upiId === 'string' ? globalPayments.upiId.trim() : '';
    const globalUpiName =
      typeof globalPayments?.upiName === 'string' ? globalPayments.upiName.trim() : '';

    if (globalUpiId && isValidUpiId(globalUpiId)) {
      return {
        upiId: globalUpiId,
        upiName: globalUpiName || envFallback.upiName || 'HyloDirect',
        isConfigured: true,
        source: 'platform_settings',
      };
    }

    const configUpiId = typeof configData?.upiId === 'string' ? configData.upiId.trim() : '';
    const configUpiName = typeof configData?.upiName === 'string' ? configData.upiName.trim() : '';

    if (configUpiId && isValidUpiId(configUpiId)) {
      return {
        upiId: configUpiId,
        upiName: configUpiName || envFallback.upiName || 'HyloDirect',
        isConfigured: true,
        source: 'platform_config',
      };
    }

    if (envFallback.upiId && isValidUpiId(envFallback.upiId)) {
      return {
        upiId: envFallback.upiId,
        upiName: envFallback.upiName || 'HyloDirect',
        isConfigured: true,
        source: 'env',
      };
    }

    return {
      upiId: '',
      upiName: globalUpiName || configUpiName || envFallback.upiName || 'HyloDirect',
      isConfigured: false,
      source: 'unset',
    };
  },
  ['hylo-platform-payment-config-v1'],
  { tags: [CACHE_TAGS.SETTINGS], revalidate: 300 }
);
