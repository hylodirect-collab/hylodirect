import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import {
  getCallerAdminPermissions,
  requireAdminModulePermission,
} from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import {
  bumpPublicConfigVersion,
  DEFAULT_PLATFORM_SETTINGS,
  getPlatformSettings,
} from '@/lib/platform/settings.server';
import {
  isValidCustomerBgThemeInput,
  isValidSellerBgThemeInput,
  normalizeCustomerBgTheme,
  normalizeSellerBgTheme,
} from '@/lib/theme/smart-backgrounds';
import { mergeVerticalTemplateMap } from '@/lib/store/display-templates';
import type { PlatformSettings, PlatformSettingsAuditLog } from '@/types/platform';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const [caller, settings, auditSnap] = await Promise.all([
      getCallerAdminPermissions(identity),
      getPlatformSettings(),
      adminDb
        .collection('platform_settings_audit_logs')
        .orderBy('createdAt', 'desc')
        .limit(40)
        .get()
        .catch(() => ({ docs: [] })),
    ]);

    const auditLogs: PlatformSettingsAuditLog[] = auditSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PlatformSettingsAuditLog, 'id'>),
    }));

    return NextResponse.json({
      settings,
      auditLogs,
      callerSubRole: caller.subRole,
      canManageSettings: caller.permissions.canManageSettings,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/settings GET] error:', error);
    return NextResponse.json({ error: 'Could not load platform settings.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'Only Settings Admin or Super Admin can modify platform settings.'
    );

    const body = (await req.json()) as Partial<PlatformSettings>;
    const current = await getPlatformSettings();

    const minProducts = Number(
      body.minProductsBeforeSubmission ?? current.minProductsBeforeSubmission
    );
    if (!Number.isInteger(minProducts) || minProducts < 1 || minProducts > 100) {
      return NextResponse.json(
        { error: 'Minimum products before submission must be a whole number between 1 and 100.' },
        { status: 400 }
      );
    }

    const maxSizeMb = Number(body.maxImageSizeMb ?? current.maxImageSizeMb);
    if (!Number.isFinite(maxSizeMb) || maxSizeMb < 1 || maxSizeMb > 20) {
      return NextResponse.json(
        { error: 'Max image size must be between 1 MB and 20 MB.' },
        { status: 400 }
      );
    }

    const maxPerProduct = Number(body.maxImagesPerProduct ?? current.maxImagesPerProduct);
    if (!Number.isInteger(maxPerProduct) || maxPerProduct < 1 || maxPerProduct > 10) {
      return NextResponse.json(
        { error: 'Max images per product must be between 1 and 10.' },
        { status: 400 }
      );
    }

    const trashRetentionDays = Number(body.trashRetentionDays ?? current.trashRetentionDays ?? 30);
    if (!Number.isInteger(trashRetentionDays) || trashRetentionDays < 7 || trashRetentionDays > 365) {
      return NextResponse.json(
        { error: 'Trash retention period must be between 7 and 365 days.' },
        { status: 400 }
      );
    }

    const sessionDurationDays = Number(body.sessionDurationDays ?? current.sessionDurationDays ?? 7);
    if (!Number.isInteger(sessionDurationDays) || sessionDurationDays < 1 || sessionDurationDays > 30) {
      return NextResponse.json(
        { error: 'Login session duration must be a whole number between 1 and 30 days.' },
        { status: 400 }
      );
    }

    const platformFeeInr = Number(body.platformFeeInr ?? current.platformFeeInr ?? 0);
    if (!Number.isFinite(platformFeeInr) || platformFeeInr < 0 || platformFeeInr > 100) {
      return NextResponse.json(
        { error: 'Platform fee must be between INR 0 and INR 100.' },
        { status: 400 }
      );
    }

    const currLaunch = current.launchAnimation || DEFAULT_PLATFORM_SETTINGS.launchAnimation!;
    const rawLaunch = body.launchAnimation;
    const launchMinMs = Math.min(
      2500,
      Math.max(0, Math.round(Number(rawLaunch?.minDurationMs ?? currLaunch.minDurationMs)))
    );
    const launchMaxMs = Math.min(
      6000,
      Math.max(launchMinMs, Math.round(Number(rawLaunch?.maxDurationMs ?? currLaunch.maxDurationMs)))
    );
    const launchMode =
      rawLaunch?.mode && ['auto', 'full', 'reduced', 'instant'].includes(rawLaunch.mode)
        ? rawLaunch.mode
        : currLaunch.mode;
    const nextLaunchAnimation = {
      enabled: typeof rawLaunch?.enabled === 'boolean' ? rawLaunch.enabled : currLaunch.enabled,
      mode: launchMode,
      minDurationMs: launchMinMs,
      maxDurationMs: launchMaxMs,
    };

    const currUi = current.uiAppearance || DEFAULT_PLATFORM_SETTINGS.uiAppearance!;
    const rawUi = body.uiAppearance;
    const nextUiAppearance = {
      glowIntensity:
        rawUi?.glowIntensity && ['off', 'low', 'medium'].includes(rawUi.glowIntensity)
          ? rawUi.glowIntensity
          : currUi.glowIntensity,
      accentToken:
        rawUi?.accentToken &&
        ['navy_amber', 'emerald_gold', 'indigo_sky', 'crimson_warm'].includes(rawUi.accentToken)
          ? rawUi.accentToken
          : currUi.accentToken,
      cardElevation:
        rawUi?.cardElevation && ['flat', 'soft', 'elevated'].includes(rawUi.cardElevation)
          ? rawUi.cardElevation
          : currUi.cardElevation,
      animatedPendingHighlights:
        typeof rawUi?.animatedPendingHighlights === 'boolean'
          ? rawUi.animatedPendingHighlights
          : currUi.animatedPendingHighlights,
      customerBgTheme: isValidCustomerBgThemeInput(rawUi?.customerBgTheme)
        ? normalizeCustomerBgTheme(rawUi?.customerBgTheme)
        : normalizeCustomerBgTheme(currUi.customerBgTheme),
      sellerBgTheme: isValidSellerBgThemeInput(rawUi?.sellerBgTheme)
        ? normalizeSellerBgTheme(rawUi?.sellerBgTheme)
        : normalizeSellerBgTheme(currUi.sellerBgTheme),
    };

    const sanitizePolicyText = (val: unknown, fallback = ''): string =>
      typeof val === 'string' ? val.trim().slice(0, 2000) : fallback;
    const rawPolicies = body.policyOverrides;
    const currPolicies = current.policyOverrides || DEFAULT_PLATFORM_SETTINGS.policyOverrides!;
    const nextPolicyOverrides = {
      aboutEn: sanitizePolicyText(rawPolicies?.aboutEn, currPolicies.aboutEn || ''),
      termsEn: sanitizePolicyText(rawPolicies?.termsEn, currPolicies.termsEn || ''),
      privacyEn: sanitizePolicyText(rawPolicies?.privacyEn, currPolicies.privacyEn || ''),
      refundEn: sanitizePolicyText(rawPolicies?.refundEn, currPolicies.refundEn || ''),
      helpEn: sanitizePolicyText(rawPolicies?.helpEn, currPolicies.helpEn || ''),
      supportPhone: sanitizePolicyText(rawPolicies?.supportPhone, currPolicies.supportPhone || '').slice(0, 32),
      supportEmail: sanitizePolicyText(rawPolicies?.supportEmail, currPolicies.supportEmail || '').slice(0, 120),
    };

    const nowIso = new Date().toISOString();
    const nextSettings: PlatformSettings = {
      ...DEFAULT_PLATFORM_SETTINGS,
      ...current,
      minProductsBeforeSubmission: minProducts,
      requireStoreLogoAndBanner:
        typeof body.requireStoreLogoAndBanner === 'boolean'
          ? body.requireStoreLogoAndBanner
          : current.requireStoreLogoAndBanner,
      requireBankDetails:
        typeof body.requireBankDetails === 'boolean'
          ? body.requireBankDetails
          : current.requireBankDetails,
      requireProductApproval:
        typeof body.requireProductApproval === 'boolean'
          ? body.requireProductApproval
          : current.requireProductApproval,
      requireNewSkuReview:
        typeof body.requireNewSkuReview === 'boolean'
          ? body.requireNewSkuReview
          : current.requireNewSkuReview,
      autoSyncMasterUpdatesToSeller:
        typeof body.autoSyncMasterUpdatesToSeller === 'boolean'
          ? body.autoSyncMasterUpdatesToSeller
          : current.autoSyncMasterUpdatesToSeller,
      allowedImageMimeTypes:
        Array.isArray(body.allowedImageMimeTypes) && body.allowedImageMimeTypes.length > 0
          ? body.allowedImageMimeTypes.filter((x): x is string => typeof x === 'string')
          : current.allowedImageMimeTypes,
      maxImageSizeMb: maxSizeMb,
      maxImagesPerProduct: maxPerProduct,
      trashRetentionDays,
      sessionDurationDays,
      platformFeeInr,
      launchAnimation: nextLaunchAnimation,
      uiAppearance: nextUiAppearance,
      policyOverrides: nextPolicyOverrides,
      footerCreditCopy:
        typeof body.footerCreditCopy === 'string' && body.footerCreditCopy.trim()
          ? body.footerCreditCopy.trim().slice(0, 80)
          : current.footerCreditCopy || 'Crafted with ❤️',
      verticalTemplateDefaults: mergeVerticalTemplateMap(
        body.verticalTemplateDefaults && typeof body.verticalTemplateDefaults === 'object'
          ? (body.verticalTemplateDefaults as Record<string, unknown>)
          : (current.verticalTemplateDefaults as Record<string, unknown> | undefined)
      ),
      storeSuspensionRules: {
        maxPendingDuesInr: Math.max(
          0,
          Number(
            body.storeSuspensionRules?.maxPendingDuesInr ??
              current.storeSuspensionRules.maxPendingDuesInr
          )
        ),
        autoPauseOnHighCancellations: Math.max(
          1,
          Math.floor(
            Number(
              body.storeSuspensionRules?.autoPauseOnHighCancellations ??
                current.storeSuspensionRules.autoPauseOnHighCancellations
            )
          )
        ),
      },
      notificationTemplates: {
        ...current.notificationTemplates,
        ...(body.notificationTemplates || {}),
      },
      updatedAt: nowIso,
      updatedByUid: identity.uid,
      updatedByEmail: identity.email || '',
    };

    const keysToAudit: Array<keyof PlatformSettings> = [
      'minProductsBeforeSubmission',
      'requireStoreLogoAndBanner',
      'requireBankDetails',
      'requireProductApproval',
      'requireNewSkuReview',
      'autoSyncMasterUpdatesToSeller',
      'maxImageSizeMb',
      'maxImagesPerProduct',
      'trashRetentionDays',
      'sessionDurationDays',
      'platformFeeInr',
      'launchAnimation',
      'uiAppearance',
      'policyOverrides',
      'footerCreditCopy',
      'verticalTemplateDefaults',
      'allowedImageMimeTypes',
      'storeSuspensionRules',
      'notificationTemplates',
    ];

    const batch = adminDb.batch();
    batch.set(adminDb.collection('platform_settings').doc('global'), nextSettings);

    for (const key of keysToAudit) {
      const prevStr = JSON.stringify(current[key]);
      const nextStr = JSON.stringify(nextSettings[key]);
      if (prevStr !== nextStr) {
        batch.set(adminDb.collection('platform_settings_audit_logs').doc(), {
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          settingKey: key,
          previousValue: current[key],
          nextValue: nextSettings[key],
          createdAt: nowIso,
        });
      }
    }

    await batch.commit();
    await bumpPublicConfigVersion('platform_settings_updated', identity.email || '');
    revalidateCacheTags([
      CACHE_TAGS.SETTINGS,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.CITIES,
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);

    return NextResponse.json({ settings: nextSettings });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/settings PUT] error:', error);
    return NextResponse.json({ error: 'Could not save platform settings.' }, { status: 500 });
  }
}
