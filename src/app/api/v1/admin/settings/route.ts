import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { DEFAULT_PLATFORM_SETTINGS, getPlatformSettings } from '@/lib/platform/settings.server';
import type { PlatformSettings, PlatformSettingsAuditLog } from '@/types/platform';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const [settings, auditSnap] = await Promise.all([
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

    return NextResponse.json({ settings, auditLogs });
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

    return NextResponse.json({ settings: nextSettings });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/settings PUT] error:', error);
    return NextResponse.json({ error: 'Could not save platform settings.' }, { status: 500 });
  }
}
