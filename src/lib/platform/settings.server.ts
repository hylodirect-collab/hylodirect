import { adminDb } from '@/lib/firebase/admin';
import type { PlatformSettings, StoreApprovalStatus } from '@/types/platform';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  minProductsBeforeSubmission: 10,
  requireStoreLogoAndBanner: false,
  requireBankDetails: false,
  requireProductApproval: true,
  requireNewSkuReview: true,
  autoSyncMasterUpdatesToSeller: true,
  allowedImageMimeTypes: ['image/webp', 'image/jpeg', 'image/png', 'image/avif'],
  maxImageSizeMb: 5,
  maxImagesPerProduct: 5,
  storeSuspensionRules: {
    maxPendingDuesInr: 2500,
    autoPauseOnHighCancellations: 5,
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

export async function getPlatformSettings(): Promise<PlatformSettings> {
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
    storeSuspensionRules: {
      ...DEFAULT_PLATFORM_SETTINGS.storeSuspensionRules,
      ...(typeof raw.storeSuspensionRules === 'object' && raw.storeSuspensionRules ? raw.storeSuspensionRules : {}),
    },
    notificationTemplates: {
      ...DEFAULT_PLATFORM_SETTINGS.notificationTemplates,
      ...(typeof raw.notificationTemplates === 'object' && raw.notificationTemplates ? raw.notificationTemplates : {}),
    },
  };
}

export async function pushUserNotification(input: {
  uid: string;
  title: string;
  message: string;
  category: 'store_approval' | 'product_moderation' | 'sku_sync' | 'orders' | 'system';
  referenceId?: string;
  actionHref?: string;
}): Promise<void> {
  if (!input.uid) return;
  await adminDb.collection('user_notifications').add({
    uid: input.uid,
    title: input.title,
    message: input.message,
    category: input.category,
    referenceId: input.referenceId || '',
    actionHref: input.actionHref || '',
    read: false,
    createdAt: new Date().toISOString(),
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
