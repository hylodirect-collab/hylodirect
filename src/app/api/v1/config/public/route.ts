import { NextRequest, NextResponse } from 'next/server';
import { getCachedCities } from '@/lib/cache/firestore-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { pickPublicGlobalConfig } from '@/lib/config/globalConfigSchema';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { getFulfillmentSettings } from '@/lib/platform/fulfillment-settings.server';
import { getPhoneOtpVerificationSettings } from '@/lib/platform/verification-settings.server';

export const dynamic = 'force-dynamic';

interface CachedPublicConfig {
  expiresAt: number;
  payload: Record<string, unknown>;
}

interface CachedConfigMeta {
  expiresAt: number;
  configVersion: string;
  updatedAt: string;
}

const g = globalThis as {
  __hyloPublicConfigCache?: CachedPublicConfig;
  __hyloPublicConfigMetaCache?: CachedConfigMeta;
};

export async function GET(req: NextRequest) {
  try {
    const versionOnly = req.nextUrl.searchParams.get('versionOnly') === '1';
    const now = Date.now();
    let configVersion = '1';
    let updatedAt = '';

    const cachedMeta = g.__hyloPublicConfigMetaCache;
    if (versionOnly && cachedMeta && cachedMeta.expiresAt > now) {
      configVersion = cachedMeta.configVersion;
      updatedAt = cachedMeta.updatedAt;
    } else {
      const metaSnap = await adminDb.collection('platform_settings').doc('public_config_meta').get();
      const meta = metaSnap.exists ? metaSnap.data() || {} : {};
      configVersion = String(meta.version || '1');
      updatedAt = String(meta.updatedAt || '');
      g.__hyloPublicConfigMetaCache = {
        expiresAt: now + 30_000,
        configVersion,
        updatedAt,
      };
    }

    if (versionOnly) {
      return NextResponse.json(
        { configVersion, updatedAt },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
          },
        }
      );
    }

    const cached = g.__hyloPublicConfigCache;
    if (
      cached &&
      cached.expiresAt > now &&
      String(cached.payload.configVersion || '') === configVersion
    ) {
      return NextResponse.json(cached.payload, {
        headers: {
          'Cache-Control': 'public, max-age=5, must-revalidate',
          ETag: `"${String(cached.payload.configVersion || '1')}"`,
        },
      });
    }

    const [settings, cachedCities, fulfillment, verification, globalConfig] = await Promise.all([
      getPlatformSettings(),
      getCachedCities(),
      getFulfillmentSettings(),
      getPhoneOtpVerificationSettings(),
      getGlobalConfig(),
    ]);

    const cities: Record<
      string,
      {
        id: string;
        name: { en: string; kn: string };
        pincodes: string[];
        systemDeliveryFee: number;
        autoCancelMinutes: number;
        isActive: boolean;
        timezone: string;
      }
    > = {};

    const defaultPendingMinutes = Math.min(
      60,
      Math.max(5, Number(settings.orderInactivityTimeouts?.pendingAcceptanceMinutes ?? 20))
    );

    for (const data of cachedCities) {
      const rawCancel = data.autoCancelMinutes;
      const parsedCancel =
        rawCancel !== undefined && rawCancel !== null && rawCancel !== ''
          ? Number(rawCancel)
          : NaN;
      cities[data.id] = {
        id: data.id,
        name: (data.name as { en: string; kn: string }) || { en: data.id, kn: data.id },
        pincodes: Array.isArray(data.pincodes) ? data.pincodes : [],
        systemDeliveryFee: Math.max(0, Number(data.systemDeliveryFee ?? 25)),
        autoCancelMinutes:
          Number.isFinite(parsedCancel) && parsedCancel > 0
            ? Math.min(60, Math.max(5, Math.floor(parsedCancel)))
            : defaultPendingMinutes,
        isActive: data.isActive !== false,
        timezone:
          typeof data.timezone === 'string' && data.timezone.trim()
            ? data.timezone.trim()
            : 'Asia/Kolkata',
      };
    }

    const payload = {
      configVersion,
      updatedAt: updatedAt || settings.updatedAt,
      currency: 'INR',
      platformFeeInr: Math.max(0, Number(settings.platformFeeInr ?? 0)),
      commissionRate:
        Number.isFinite(Number(settings.commissionRate)) &&
        Number(settings.commissionRate) >= 0 &&
        Number(settings.commissionRate) <= 0.2
          ? Number(settings.commissionRate)
          : 0,
      gracePeriodDays:
        Number.isInteger(Number(settings.gracePeriodDays)) &&
        Number(settings.gracePeriodDays) >= 1 &&
        Number(settings.gracePeriodDays) <= 30
          ? Number(settings.gracePeriodDays)
          : 3,
      maxPendingDuesInr: Math.max(500, Number(settings.storeSuspensionRules?.maxPendingDuesInr ?? 2500)),
      minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
      maxImageSizeMb: settings.maxImageSizeMb,
      trashRetentionDays: settings.trashRetentionDays ?? 30,
      launchAnimation: settings.launchAnimation || {
        enabled: true,
        mode: 'auto',
        minDurationMs: 1200,
        maxDurationMs: 3200,
      },
      policyOverrides: settings.policyOverrides || {},
      footerCreditCopy: settings.footerCreditCopy || 'Crafted with ❤️',
      verticalTemplateDefaults: settings.verticalTemplateDefaults || {},
      priceCompareMarketplaces: settings.priceCompareMarketplaces || [],
      fulfillment,
      verification: {
        phoneOtpEnabled: verification.phoneOtpEnabled,
        phoneOtpProvider: verification.phoneOtpProvider,
      },
      globalConfig: pickPublicGlobalConfig(globalConfig),
      cities,
    };
    g.__hyloPublicConfigCache = {
      expiresAt: Date.now() + 60_000,
      payload,
    };

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
        ETag: `"${configVersion}"`,
      },
    });
  } catch (error) {
    console.error('[config/public GET] error:', error);
    return NextResponse.json({ error: 'Unable to load public configuration.' }, { status: 500 });
  }
}
