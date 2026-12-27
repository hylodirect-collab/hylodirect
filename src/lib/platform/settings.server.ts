import { revalidatePath, unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import { normalizeCustomerBgTheme, normalizeSellerBgTheme } from '@/lib/theme/smart-backgrounds';
import {
  DEFAULT_VERTICAL_TEMPLATE_MAP,
  mergeVerticalTemplateMap,
} from '@/lib/store/display-templates';
import type { NotificationCategoryId } from '@/types/notifications';
import type { PlatformSettings, StoreApprovalStatus } from '@/types/platform';
import { DEFAULT_CUSTOMER_ORDER_RESTRICTIONS } from '@/types/platform';
import { normalizeCustomerOrderRestrictions } from '@/lib/orders/customer-risk.server';
import {
  DEFAULT_PRICE_COMPARE_MARKETPLACES,
  normalizePriceCompareMarketplaces,
} from '@/lib/priceCompare/marketplaces';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  minProductsBeforeSubmission: 10,
  requireStoreLogoAndBanner: false,
  requireBankDetails: false,
  requireProductApproval: true,
  requireNewSkuReview: true,
  autoSyncMasterUpdatesToSeller: true,
  requireBannerApproval: true,
  requireThemeApproval: false,
  allowedImageMimeTypes: ['image/webp', 'image/jpeg', 'image/png', 'image/avif'],
  maxImageSizeMb: 5,
  maxImagesPerProduct: 5,
  trashRetentionDays: 30,
  sessionDurationDays: 7,
  platformFeeInr: 0,
  launchAnimation: {
    enabled: true,
    mode: 'auto',
    minDurationMs: 1200,
    maxDurationMs: 3200,
  },
  uiAppearance: {
    glowIntensity: 'low',
    accentToken: 'navy_amber',
    cardElevation: 'soft',
    animatedPendingHighlights: true,
    customerBgTheme: 'shiggaon_ivory',
    sellerBgTheme: 'trust_blue_mist',
  },
  policyOverrides: {
    aboutEn: '',
    termsEn: '',
    privacyEn: '',
    refundEn: '',
    helpEn: '',
    supportPhone: '',
    supportEmail: '',
  },
  footerCreditCopy: 'Crafted with ❤️',
  verticalTemplateDefaults: { ...DEFAULT_VERTICAL_TEMPLATE_MAP },
  priceCompareMarketplaces: DEFAULT_PRICE_COMPARE_MARKETPLACES.map((m) => ({ ...m })),
  storeSuspensionRules: {
    maxPendingDuesInr: 2500,
    autoPauseOnHighCancellations: 5,
  },
  customerOrderRestrictions: DEFAULT_CUSTOMER_ORDER_RESTRICTIONS,
  orderInactivityTimeouts: {
    pendingAcceptanceMinutes: 20,
    acceptedMinutes: 20,
    preparingMinutes: 20,
    readyForPickupMinutes: 20,
    outForDeliveryMinutes: 0,
    deliveredMinutes: 20,
  },
  notificationTemplates: {
    storeSubmittedTitle: 'Store application submitted for review',
    storeApprovedTitle: 'Congratulations! Your store is approved',
    storeChangesTitle: 'Action required on your store application',
    skuApprovedTitle: 'New SKU approved & added to Master Catalogue',
    skuMatchedTitle: 'Your SKU was matched to Master Catalogue',
  },
  updatedAt: new Date(0).toISOString(),
};

export const getPlatformSettings = unstable_cache(
  async (): Promise<PlatformSettings> => {
    const snap = await adminDb.collection('platform_settings').doc('global').get();
    if (!snap.exists) return DEFAULT_PLATFORM_SETTINGS;
    const raw = snap.data() || {};
    const minProductsRaw = Number(raw.minProductsBeforeSubmission);
    return {
      ...DEFAULT_PLATFORM_SETTINGS,
      ...raw,
      minProductsBeforeSubmission:
        Number.isFinite(minProductsRaw) && minProductsRaw >= 1 && minProductsRaw <= 100
          ? Math.floor(minProductsRaw)
          : DEFAULT_PLATFORM_SETTINGS.minProductsBeforeSubmission,
      allowedImageMimeTypes: Array.isArray(raw.allowedImageMimeTypes) && raw.allowedImageMimeTypes.length > 0
        ? raw.allowedImageMimeTypes.filter((x): x is string => typeof x === 'string')
        : DEFAULT_PLATFORM_SETTINGS.allowedImageMimeTypes,
      maxImageSizeMb:
        Number.isFinite(Number(raw.maxImageSizeMb)) && Number(raw.maxImageSizeMb) >= 1 && Number(raw.maxImageSizeMb) <= 20
          ? Number(raw.maxImageSizeMb)
          : DEFAULT_PLATFORM_SETTINGS.maxImageSizeMb,
      maxImagesPerProduct:
        Number.isFinite(Number(raw.maxImagesPerProduct)) && Number(raw.maxImagesPerProduct) >= 1 && Number(raw.maxImagesPerProduct) <= 10
          ? Math.floor(Number(raw.maxImagesPerProduct))
          : DEFAULT_PLATFORM_SETTINGS.maxImagesPerProduct,
      trashRetentionDays:
        Number.isFinite(Number(raw.trashRetentionDays)) && Number(raw.trashRetentionDays) >= 7 && Number(raw.trashRetentionDays) <= 365
          ? Math.floor(Number(raw.trashRetentionDays))
          : DEFAULT_PLATFORM_SETTINGS.trashRetentionDays,
      sessionDurationDays:
        Number.isFinite(Number(raw.sessionDurationDays)) && Number(raw.sessionDurationDays) >= 1 && Number(raw.sessionDurationDays) <= 30
          ? Math.floor(Number(raw.sessionDurationDays))
          : DEFAULT_PLATFORM_SETTINGS.sessionDurationDays,
      platformFeeInr:
        Number.isFinite(Number(raw.platformFeeInr)) && Number(raw.platformFeeInr) >= 0 && Number(raw.platformFeeInr) <= 100
          ? Number(raw.platformFeeInr)
          : DEFAULT_PLATFORM_SETTINGS.platformFeeInr,
      launchAnimation: {
        enabled:
          typeof (raw.launchAnimation as { enabled?: unknown } | undefined)?.enabled === 'boolean'
            ? Boolean((raw.launchAnimation as { enabled?: boolean }).enabled)
            : DEFAULT_PLATFORM_SETTINGS.launchAnimation!.enabled,
        mode: ['auto', 'full', 'reduced', 'instant'].includes(
          String((raw.launchAnimation as { mode?: unknown } | undefined)?.mode || '')
        )
          ? ((raw.launchAnimation as { mode: 'auto' | 'full' | 'reduced' | 'instant' }).mode)
          : DEFAULT_PLATFORM_SETTINGS.launchAnimation!.mode,
        minDurationMs:
          Number.isFinite(Number((raw.launchAnimation as { minDurationMs?: unknown } | undefined)?.minDurationMs))
            ? Math.min(2500, Math.max(0, Math.round(Number((raw.launchAnimation as { minDurationMs?: unknown }).minDurationMs))))
            : DEFAULT_PLATFORM_SETTINGS.launchAnimation!.minDurationMs,
        maxDurationMs:
          Number.isFinite(Number((raw.launchAnimation as { maxDurationMs?: unknown } | undefined)?.maxDurationMs))
            ? Math.min(6000, Math.max(800, Math.round(Number((raw.launchAnimation as { maxDurationMs?: unknown }).maxDurationMs))))
            : DEFAULT_PLATFORM_SETTINGS.launchAnimation!.maxDurationMs,
      },
      uiAppearance: {
        glowIntensity: ['off', 'low', 'medium'].includes(
          String((raw.uiAppearance as { glowIntensity?: unknown } | undefined)?.glowIntensity || '')
        )
          ? ((raw.uiAppearance as { glowIntensity: 'off' | 'low' | 'medium' }).glowIntensity)
          : DEFAULT_PLATFORM_SETTINGS.uiAppearance!.glowIntensity,
        accentToken: ['navy_amber', 'emerald_gold', 'indigo_sky', 'crimson_warm'].includes(
          String((raw.uiAppearance as { accentToken?: unknown } | undefined)?.accentToken || '')
        )
          ? ((raw.uiAppearance as { accentToken: 'navy_amber' | 'emerald_gold' | 'indigo_sky' | 'crimson_warm' }).accentToken)
          : DEFAULT_PLATFORM_SETTINGS.uiAppearance!.accentToken,
        cardElevation: ['flat', 'soft', 'elevated'].includes(
          String((raw.uiAppearance as { cardElevation?: unknown } | undefined)?.cardElevation || '')
        )
          ? ((raw.uiAppearance as { cardElevation: 'flat' | 'soft' | 'elevated' }).cardElevation)
          : DEFAULT_PLATFORM_SETTINGS.uiAppearance!.cardElevation,
        animatedPendingHighlights:
          typeof (raw.uiAppearance as { animatedPendingHighlights?: unknown } | undefined)
            ?.animatedPendingHighlights === 'boolean'
            ? Boolean(
                (raw.uiAppearance as { animatedPendingHighlights?: boolean })
                  .animatedPendingHighlights
              )
            : DEFAULT_PLATFORM_SETTINGS.uiAppearance!.animatedPendingHighlights,
        customerBgTheme: normalizeCustomerBgTheme(
          (raw.uiAppearance as { customerBgTheme?: unknown } | undefined)?.customerBgTheme
        ),
        sellerBgTheme: normalizeSellerBgTheme(
          (raw.uiAppearance as { sellerBgTheme?: unknown } | undefined)?.sellerBgTheme
        ),
      },
      policyOverrides: {
        ...DEFAULT_PLATFORM_SETTINGS.policyOverrides,
        ...(typeof raw.policyOverrides === 'object' && raw.policyOverrides ? raw.policyOverrides : {}),
      },
      footerCreditCopy:
        typeof raw.footerCreditCopy === 'string' && raw.footerCreditCopy.trim()
          ? raw.footerCreditCopy.trim().slice(0, 80)
          : DEFAULT_PLATFORM_SETTINGS.footerCreditCopy,
      verticalTemplateDefaults: mergeVerticalTemplateMap(
        typeof raw.verticalTemplateDefaults === 'object' && raw.verticalTemplateDefaults
          ? (raw.verticalTemplateDefaults as Record<string, unknown>)
          : null
      ),
      priceCompareMarketplaces: normalizePriceCompareMarketplaces(raw.priceCompareMarketplaces),
      storeSuspensionRules: {
        ...DEFAULT_PLATFORM_SETTINGS.storeSuspensionRules,
        ...(typeof raw.storeSuspensionRules === 'object' && raw.storeSuspensionRules ? raw.storeSuspensionRules : {}),
      },
      customerOrderRestrictions: normalizeCustomerOrderRestrictions(raw.customerOrderRestrictions),
      orderInactivityTimeouts: {
        pendingAcceptanceMinutes: normalizeOrderTimeout(
          (raw.orderInactivityTimeouts as Record<string, unknown> | undefined)?.pendingAcceptanceMinutes,
          DEFAULT_PLATFORM_SETTINGS.orderInactivityTimeouts.pendingAcceptanceMinutes
        ),
        acceptedMinutes: normalizeOrderTimeout(
          (raw.orderInactivityTimeouts as Record<string, unknown> | undefined)?.acceptedMinutes,
          DEFAULT_PLATFORM_SETTINGS.orderInactivityTimeouts.acceptedMinutes
        ),
        preparingMinutes: normalizeOrderTimeout(
          (raw.orderInactivityTimeouts as Record<string, unknown> | undefined)?.preparingMinutes,
          DEFAULT_PLATFORM_SETTINGS.orderInactivityTimeouts.preparingMinutes
        ),
        readyForPickupMinutes: normalizeOrderTimeout(
          (raw.orderInactivityTimeouts as Record<string, unknown> | undefined)?.readyForPickupMinutes,
          DEFAULT_PLATFORM_SETTINGS.orderInactivityTimeouts.readyForPickupMinutes
        ),
        outForDeliveryMinutes: normalizeOrderTimeout(
          (raw.orderInactivityTimeouts as Record<string, unknown> | undefined)?.outForDeliveryMinutes,
          DEFAULT_PLATFORM_SETTINGS.orderInactivityTimeouts.outForDeliveryMinutes
        ),
        deliveredMinutes: normalizeOrderTimeout(
          (raw.orderInactivityTimeouts as Record<string, unknown> | undefined)?.deliveredMinutes,
          DEFAULT_PLATFORM_SETTINGS.orderInactivityTimeouts.deliveredMinutes
        ),
      },
      notificationTemplates: {
        ...DEFAULT_PLATFORM_SETTINGS.notificationTemplates,
        ...(typeof raw.notificationTemplates === 'object' && raw.notificationTemplates ? raw.notificationTemplates : {}),
      },
    };
  },
  ['hylo-cached-platform-settings-v1'],
  { tags: ['platform-settings', 'city-catalog'], revalidate: 900 }
);

function normalizeOrderTimeout(value: unknown, fallback: number): number {
  const timeout = Number(value);
  return Number.isInteger(timeout) && timeout >= 0 && timeout <= 1440 ? timeout : fallback;
}

export async function pushUserNotification(input: {
  uid: string;
  title: string;
  message: string;
  category: 'store_approval' | 'product_moderation' | 'sku_sync' | 'orders' | 'system';
  referenceId?: string;
  actionHref?: string;
  critical?: boolean;
}): Promise<void> {
  if (!input.uid) return;
  const catMap: Record<typeof input.category, NotificationCategoryId> = {
    store_approval: 'seller_onboarding',
    product_moderation: 'product_approvals',
    sku_sync: 'product_approvals',
    orders: 'orders',
    system: 'account_security',
  };
  await dispatchPersonalizedNotification({
    uid: input.uid,
    category: catMap[input.category] || 'orders',
    title: input.title,
    message: input.message,
    referenceId: input.referenceId,
    actionHref: input.actionHref,
    critical: input.critical,
  });
}

export function deriveStoreApprovalStatus(store: Record<string, unknown> | null | undefined): StoreApprovalStatus {
  if (!store) return 'DRAFT';
  const explicit = typeof store.approvalStatus === 'string' ? store.approvalStatus : '';
  const valid: StoreApprovalStatus[] = [
    'DRAFT',
    'ONBOARDING_IN_PROGRESS',
    'READY_FOR_SUBMISSION',
    'SUBMITTED',
    'UNDER_REVIEW',
    'CHANGES_REQUESTED',
    'APPROVED',
    'REJECTED',
    'SUSPENDED',
  ];
  if (valid.includes(explicit as StoreApprovalStatus)) {
    return explicit as StoreApprovalStatus;
  }
  if (store.isPausedForDues === true || store.isActive === false) return 'SUSPENDED';
  if (store.isApproved === true) return 'APPROVED';
  return 'ONBOARDING_IN_PROGRESS';
}

export async function bumpPublicConfigVersion(reason: string, actorEmail?: string): Promise<string> {
  const version = String(Date.now());
  const nowIso = new Date().toISOString();
  (globalThis as { __hyloPublicConfigCache?: unknown }).__hyloPublicConfigCache = undefined;
  try {
    await adminDb
      .collection('platform_settings')
      .doc('public_config_meta')
      .set(
        {
          version,
          reason,
          updatedByEmail: actorEmail || '',
          updatedAt: nowIso,
        },
        { merge: true }
      );
  } catch (err) {
    console.warn('[bumpPublicConfigVersion] could not write meta:', err);
  }
  try {
    revalidatePath('/api/v1/config/public');
    revalidatePath('/api/v1/catalog/shiggaon');
    revalidatePath('/en', 'layout');
    revalidatePath('/kn', 'layout');
  } catch {
    // ignore outside request cache context
  }
  return version;
}
