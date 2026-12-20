import { NextRequest, NextResponse } from 'next/server';
import { getCachedCities } from '@/lib/cache/firestore-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { getPlatformSettings } from '@/lib/platform/settings.server';

export const dynamic = 'force-dynamic';

interface CachedPublicConfig {
  expiresAt: number;
  payload: Record<string, unknown>;
}

const g = globalThis as { __hyloPublicConfigCache?: CachedPublicConfig };

export async function GET(req: NextRequest) {
  try {
    const versionOnly = req.nextUrl.searchParams.get('versionOnly') === '1';
    const now = Date.now();
    const cached = g.__hyloPublicConfigCache;
    if (cached && cached.expiresAt > now) {
      if (versionOnly) {
        return NextResponse.json(
          { configVersion: cached.payload.configVersion, updatedAt: cached.payload.updatedAt },
          { headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }
      return NextResponse.json(cached.payload, {
        headers: {
          'Cache-Control': 'public, max-age=5, must-revalidate',
          ETag: `"${String(cached.payload.configVersion || '1')}"`,
        },
      });
    }

    const metaSnap = await adminDb.collection('platform_settings').doc('public_config_meta').get();
    const meta = metaSnap.exists ? metaSnap.data() || {} : {};
    const configVersion = String(meta.version || '1');
    const updatedAt = String(meta.updatedAt || '');

    if (versionOnly) {
      return NextResponse.json(
        { configVersion, updatedAt },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
          },
        }
      );
    }

    const [settings, cachedCities] = await Promise.all([
      getPlatformSettings(),
      getCachedCities(),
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
      }
    > = {};

    for (const data of cachedCities) {
      cities[data.id] = {
        id: data.id,
        name: (data.name as { en: string; kn: string }) || { en: data.id, kn: data.id },
        pincodes: Array.isArray(data.pincodes) ? data.pincodes : [],
        systemDeliveryFee: Math.max(0, Number(data.systemDeliveryFee ?? 25)),
        autoCancelMinutes: Math.min(60, Math.max(5, Number(data.autoCancelMinutes ?? 25))),
        isActive: data.isActive !== false,
      };
    }

    const payload = {
      configVersion,
      updatedAt: updatedAt || settings.updatedAt,
      currency: 'INR',
      platformFeeInr: Math.max(0, Number(settings.platformFeeInr ?? 0)),
      minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
      maxImageSizeMb: settings.maxImageSizeMb,
      trashRetentionDays: settings.trashRetentionDays ?? 30,
      launchAnimation: settings.launchAnimation || {
        enabled: true,
        mode: 'auto',
        minDurationMs: 1200,
        maxDurationMs: 3200,
      },
      uiAppearance: {
        glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
        accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
        cardElevation: settings.uiAppearance?.cardElevation || 'soft',
        animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
        customerBgTheme: settings.uiAppearance?.customerBgTheme || 'shiggaon_ivory',
        sellerBgTheme: settings.uiAppearance?.sellerBgTheme || 'merchant_slate',
      },
      policyOverrides: settings.policyOverrides || {},
      footerCreditCopy: settings.footerCreditCopy || 'Crafted with ❤️',
      verticalTemplateDefaults: settings.verticalTemplateDefaults || {},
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
