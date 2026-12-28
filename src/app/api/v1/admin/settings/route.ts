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
import { isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import {
  getPhoneOtpVerificationSettings,
  VERIFICATION_SETTINGS_CACHE_TAG,
} from '@/lib/platform/verification-settings.server';
import { inspectPhoneOtpProviderReadiness } from '@/lib/verification/phone-otp-adapter';
import {
  FULFILLMENT_SETTINGS_CACHE_TAG,
  getFulfillmentSettings,
} from '@/lib/platform/fulfillment-settings.server';
import {
  isValidCustomerBgThemeInput,
  isValidSellerBgThemeInput,
  normalizeCustomerBgTheme,
  normalizeSellerBgTheme,
} from '@/lib/theme/smart-backgrounds';
import { mergeVerticalTemplateMap } from '@/lib/store/display-templates';
import { normalizePriceCompareMarketplaces } from '@/lib/priceCompare/marketplaces';
import type {
  PhoneOtpProviderType,
  PhoneOtpVerificationSettings,
  FulfillmentSettings,
  PlatformSettings,
  PlatformSettingsAuditLog,
} from '@/types/platform';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isPhoneOtpProvider(value: unknown): value is PhoneOtpProviderType {
  return (
    value === 'firebase' ||
    value === 'msg91' ||
    value === 'fast2sms' ||
    value === 'none' ||
    value === 'wa_assisted'
  );
}

function getPhoneOtpProviderReadiness() {
  return inspectPhoneOtpProviderReadiness(isFirebaseAdminConfigured);
}

function parsePhoneOtpSettings(
  value: unknown,
  current: PhoneOtpVerificationSettings
): { settings?: PhoneOtpVerificationSettings; error?: string } {
  if (!isRecord(value)) {
    return { error: 'Provide valid phone verification settings.' };
  }
  const raw = value;
  const phoneOtpEnabled = raw.phoneOtpEnabled;
  const enforceCustomerOtpOnCheckout = raw.enforceCustomerOtpOnCheckout;
  if (typeof phoneOtpEnabled !== 'boolean' || typeof enforceCustomerOtpOnCheckout !== 'boolean') {
    return { error: 'Phone verification toggles must be enabled or disabled.' };
  }

  const provider = raw.phoneOtpProvider;
  if (!isPhoneOtpProvider(provider)) {
    return { error: 'Choose a supported phone OTP provider.' };
  }

  const numericFields = [
    ['otpLength', 4, 9],
    ['otpExpirySeconds', 60, 600],
    ['resendCooldownSeconds', 15, 300],
    ['maxVerificationAttempts', 1, 10],
    ['dailySendLimit', 1, 20],
    ['hourlySendLimit', 1, 10],
  ] as const;
  const parsedNumbers: Partial<PhoneOtpVerificationSettings> = {};
  for (const [key, min, max] of numericFields) {
    const candidate = raw[key];
    if (
      typeof candidate !== 'number' ||
      !Number.isInteger(candidate) ||
      candidate < min ||
      candidate > max
    ) {
      return { error: `Phone OTP ${key} must be a whole number between ${min} and ${max}.` };
    }
    parsedNumbers[key] = candidate;
  }

  const settings: PhoneOtpVerificationSettings = {
    ...current,
    ...parsedNumbers,
    phoneOtpEnabled,
    phoneOtpProvider: provider,
    enforceCustomerOtpOnCheckout,
  };
  const isSmsProvider =
    provider === 'firebase' || provider === 'msg91' || provider === 'fast2sms';
  if (
    settings.enforceCustomerOtpOnCheckout &&
    (!settings.phoneOtpEnabled || !isSmsProvider)
  ) {
    return {
      error: 'Checkout OTP enforcement requires an active SMS OTP provider.',
    };
  }
  if (
    process.env.NODE_ENV === 'production' &&
    settings.phoneOtpEnabled &&
    (provider === 'msg91' || provider === 'fast2sms')
  ) {
    const readiness = getPhoneOtpProviderReadiness()[provider];
    if (!readiness?.ready) {
      return {
        error: `Cannot enable ${provider.toUpperCase()} in production until DLT Entity ID, 6-alpha Sender ID (e.g. HYLODR), Template ID, and API key are configured.`,
      };
    }
  }
  return { settings };
}

function parseFulfillmentSettings(
  value: unknown,
  current: FulfillmentSettings
): { settings?: FulfillmentSettings; error?: string } {
  if (!isRecord(value)) return { error: 'Provide valid delivery and fulfillment settings.' };
  const booleanKeys = ['runnerEnabled', 'storeDeliveryEnabled', 'selfPickupEnabled'] as const;
  if (!booleanKeys.every((key) => typeof value[key] === 'boolean')) {
    return { error: 'Fulfillment modes must be enabled or disabled.' };
  }
  if (!booleanKeys.some((key) => value[key] === true)) {
    return { error: 'At least one fulfillment mode must remain enabled.' };
  }

  const limits = [
    ['defaultPickupPrepMinutes', 5, 120],
    ['defaultDeliveryFee', 0, 500],
    ['defaultFreeDeliveryMinCart', 0, 50000],
  ] as const;
  const numbers: Partial<FulfillmentSettings> = {};
  for (const [key, min, max] of limits) {
    const candidate = value[key];
    if (
      typeof candidate !== 'number' ||
      !Number.isInteger(candidate) ||
      candidate < min ||
      candidate > max
    ) {
      return { error: `${key} must be a whole number between ${min} and ${max}.` };
    }
    numbers[key] = candidate;
  }
  if (typeof value.runnerNote !== 'string' || value.runnerNote.trim().length > 240) {
    return { error: 'Runner note must be text no longer than 240 characters.' };
  }

  return {
    settings: {
      ...current,
      ...numbers,
      runnerEnabled: value.runnerEnabled as boolean,
      storeDeliveryEnabled: value.storeDeliveryEnabled as boolean,
      selfPickupEnabled: value.selfPickupEnabled as boolean,
      runnerNote: value.runnerNote.trim(),
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const [caller, settings, verificationSettings, fulfillmentSettings, auditSnap] = await Promise.all([
      getCallerAdminPermissions(identity),
      getPlatformSettings(),
      getPhoneOtpVerificationSettings(),
      getFulfillmentSettings(),
      adminDb
        .collection('platform_settings_audit_logs')
        .orderBy('createdAt', 'desc')
        .limit(40)
        .get(),
    ]);

    const auditLogs: PlatformSettingsAuditLog[] = auditSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PlatformSettingsAuditLog, 'id'>),
    }));

    return NextResponse.json(
      {
        settings,
        verificationSettings,
        fulfillmentSettings,
        providerReadiness: getPhoneOtpProviderReadiness(),
        auditLogs,
        callerSubRole: caller.subRole,
        canManageSettings: caller.permissions.canManageSettings,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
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

    const body = (await req.json()) as Partial<PlatformSettings> & {
      verificationSettings?: unknown;
      fulfillmentSettings?: unknown;
    };
    const current = await getPlatformSettings();
    const [currentVerification, currentFulfillment] = await Promise.all([
      body.verificationSettings === undefined ? undefined : getPhoneOtpVerificationSettings(),
      body.fulfillmentSettings === undefined ? undefined : getFulfillmentSettings(),
    ]);
    const verificationResult =
      currentVerification && body.verificationSettings !== undefined
        ? parsePhoneOtpSettings(body.verificationSettings, currentVerification)
        : undefined;
    if (verificationResult?.error) {
      return NextResponse.json(
        { error: verificationResult.error, code: 'INVALID_VERIFICATION_SETTINGS' },
        { status: 400 }
      );
    }
    const fulfillmentResult =
      currentFulfillment && body.fulfillmentSettings !== undefined
        ? parseFulfillmentSettings(body.fulfillmentSettings, currentFulfillment)
        : undefined;
    if (fulfillmentResult?.error) {
      return NextResponse.json(
        { error: fulfillmentResult.error, code: 'INVALID_FULFILLMENT_SETTINGS' },
        { status: 400 }
      );
    }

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

    const rawCustomerOrderRestrictions =
      body.customerOrderRestrictions ?? current.customerOrderRestrictions;
    if (!isRecord(rawCustomerOrderRestrictions)) {
      return NextResponse.json(
        { error: 'Provide valid customer order restriction settings.' },
        { status: 400 }
      );
    }
    const riskRestrictionFields = [
      ['noShowThreshold', 1, 20],
      ['noShowWindowDays', 1, 365],
      ['restrictionDays', 1, 365],
    ] as const;
    const customerOrderRestrictions: PlatformSettings['customerOrderRestrictions'] = {
      ...current.customerOrderRestrictions,
    };
    for (const [key, min, max] of riskRestrictionFields) {
      const candidate = rawCustomerOrderRestrictions[key];
      if (
        typeof candidate !== 'number' ||
        !Number.isInteger(candidate) ||
        candidate < min ||
        candidate > max
      ) {
        return NextResponse.json(
          { error: `${key} must be a whole number between ${min} and ${max}.` },
          { status: 400 }
        );
      }
      customerOrderRestrictions[key] = candidate;
    }

    const rawOrderInactivityTimeouts = body.orderInactivityTimeouts ?? current.orderInactivityTimeouts;
    if (!isRecord(rawOrderInactivityTimeouts)) {
      return NextResponse.json(
        { error: 'Provide valid order inactivity timeout settings.' },
        { status: 400 }
      );
    }
    const orderInactivityTimeouts: PlatformSettings['orderInactivityTimeouts'] = {
      ...current.orderInactivityTimeouts,
    };
    for (const key of Object.keys(orderInactivityTimeouts) as Array<
      keyof PlatformSettings['orderInactivityTimeouts']
    >) {
      const candidate = rawOrderInactivityTimeouts[key];
      if (
        typeof candidate !== 'number' ||
        !Number.isInteger(candidate) ||
        candidate < 0 ||
        candidate > 1440
      ) {
        return NextResponse.json(
          { error: `${key} must be a whole number between 0 and 1440 minutes.` },
          { status: 400 }
        );
      }
      orderInactivityTimeouts[key] = candidate;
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
    const nextVerificationSettings = verificationResult?.settings
      ? {
          ...verificationResult.settings,
          lastProviderCheckAt: nowIso,
        }
      : undefined;
    const nextFulfillmentSettings = fulfillmentResult?.settings;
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
      priceCompareMarketplaces:
        body.priceCompareMarketplaces !== undefined
          ? normalizePriceCompareMarketplaces(body.priceCompareMarketplaces)
          : normalizePriceCompareMarketplaces(current.priceCompareMarketplaces),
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
      customerOrderRestrictions,
      orderInactivityTimeouts,
      notificationTemplates: {
        ...current.notificationTemplates,
        ...(body.notificationTemplates || {}),
      },
      ...(body.payments !== undefined
        ? {
            payments: (() => {
              const rawPay =
                body.payments && typeof body.payments === 'object'
                  ? (body.payments as Record<string, unknown>)
                  : {};
              const upiId =
                typeof rawPay.upiId === 'string' ? rawPay.upiId.trim().slice(0, 120) : current.payments?.upiId || '';
              if (upiId && !/^[\w.-]+@[\w.-]+$/.test(upiId)) {
                throw new Error('INVALID_PLATFORM_UPI_ID');
              }
              const upiName =
                typeof rawPay.upiName === 'string' ? rawPay.upiName.trim().slice(0, 100) : current.payments?.upiName || '';
              const rawQr =
                typeof rawPay.qrImageUrl === 'string' ? rawPay.qrImageUrl.trim().slice(0, 500) : '';
              const qrImageUrl =
                rawQr && (/^https:\/\//i.test(rawQr) || rawQr.startsWith('/')) ? rawQr : '';
              const bankNote =
                typeof rawPay.bankNote === 'string' ? rawPay.bankNote.trim().slice(0, 300) : '';
              return { upiId, upiName, qrImageUrl, bankNote };
            })(),
          }
        : current.payments
          ? { payments: current.payments }
          : {}),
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
      'priceCompareMarketplaces',
      'allowedImageMimeTypes',
      'storeSuspensionRules',
      'customerOrderRestrictions',
      'orderInactivityTimeouts',
      'notificationTemplates',
      'payments',
    ];

    const batch = adminDb.batch();
    batch.set(adminDb.collection('platform_settings').doc('global'), nextSettings);
    if (nextVerificationSettings && currentVerification) {
      batch.set(
        adminDb.collection('platform_config').doc('verification'),
        {
          ...nextVerificationSettings,
          updatedAt: nowIso,
          updatedByUid: identity.uid,
          updatedByEmail: identity.email || '',
        },
        { merge: true }
      );
    }
    if (nextFulfillmentSettings) {
      batch.set(
        adminDb.collection('platform_config').doc('fulfillment'),
        {
          ...nextFulfillmentSettings,
          updatedAt: nowIso,
          updatedByUid: identity.uid,
          updatedByEmail: identity.email || '',
        },
        { merge: true }
      );
      if (currentFulfillment) {
        for (const key of Object.keys(nextFulfillmentSettings) as Array<keyof FulfillmentSettings>) {
          const previousValue = currentFulfillment[key];
          const nextValue = nextFulfillmentSettings[key];
          if (JSON.stringify(previousValue) !== JSON.stringify(nextValue)) {
            batch.set(adminDb.collection('platform_settings_audit_logs').doc(), {
              actorUid: identity.uid,
              actorEmail: identity.email || '',
              settingKey: `fulfillment.${key}`,
              previousValue,
              nextValue,
              createdAt: nowIso,
            });
          }
        }
      }
    }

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
    if (nextVerificationSettings && currentVerification) {
      const verificationKeys: Array<keyof PhoneOtpVerificationSettings> = [
        'phoneOtpEnabled',
        'phoneOtpProvider',
        'enforceCustomerOtpOnCheckout',
        'otpLength',
        'otpExpirySeconds',
        'resendCooldownSeconds',
        'maxVerificationAttempts',
        'dailySendLimit',
        'hourlySendLimit',
      ];
      for (const key of verificationKeys) {
        const previousValue = currentVerification[key];
        const nextValue = nextVerificationSettings[key];
        if (JSON.stringify(previousValue) !== JSON.stringify(nextValue)) {
          batch.set(adminDb.collection('platform_settings_audit_logs').doc(), {
            actorUid: identity.uid,
            actorEmail: identity.email || '',
            settingKey: `verification.${key}`,
            previousValue,
            nextValue,
            createdAt: nowIso,
          });
        }
      }
    }

    await batch.commit();
    await bumpPublicConfigVersion('platform_settings_updated', identity.email || '');
    revalidateCacheTags([
      CACHE_TAGS.SETTINGS,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.CITIES,
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...(nextVerificationSettings ? [VERIFICATION_SETTINGS_CACHE_TAG] : []),
      ...(nextFulfillmentSettings ? [FULFILLMENT_SETTINGS_CACHE_TAG] : []),
    ]);

    return NextResponse.json({
      settings: nextSettings,
      ...(nextVerificationSettings ? { verificationSettings: nextVerificationSettings } : {}),
      ...(nextFulfillmentSettings ? { fulfillmentSettings: nextFulfillmentSettings } : {}),
      providerReadiness: getPhoneOtpProviderReadiness(),
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    if (error instanceof Error && error.message === 'INVALID_PLATFORM_UPI_ID') {
      return NextResponse.json(
        { error: 'Enter a valid receiving UPI ID (example: name@bank).' },
        { status: 400 }
      );
    }
    console.error('[admin/settings PUT] error:', error);
    return NextResponse.json({ error: 'Could not save platform settings.' }, { status: 500 });
  }
}
