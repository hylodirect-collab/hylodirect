import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import {
  isValidDisplayTemplate,
  isValidTemplateAccent,
  normalizeDisplayTemplate,
  normalizeTemplateAccent,
  resolveSystemDefaultTemplate,
} from '@/lib/store/display-templates';
import { DEFAULT_STORE_THEME, normalizeStoreThemeConfig, validateAndSanitizeTheme } from '@/lib/store/theme-guardrails';
import type { StoreThemeStatus } from '@/types/phase4';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[vendor/theme] Request failed:', error);
  return NextResponse.json({ error: 'Could not save store theme.' }, { status: 500 });
}

async function getOwnerStore(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireStoreOwnerRole(identity);
  const snap = await adminDb.collection('stores').doc(identity.uid).get();
  if (!snap.exists) {
    throw new ApiAuthenticationError('Create your store profile first.', 404, 'STORE_REQUIRED');
  }
  return { identity, snap, data: snap.data()! };
}

export async function GET(req: NextRequest) {
  try {
    const [{ snap, data }, settings] = await Promise.all([getOwnerStore(req), getPlatformSettings()]);
    const sys = resolveSystemDefaultTemplate(
      {
        id: snap.id,
        name: data.name || { en: 'Store', kn: 'ಅಂಗಡಿ' },
        storeCategory: typeof data.storeCategory === 'string' ? data.storeCategory : undefined,
        topCategoryIds: Array.isArray(data.topCategoryIds) ? data.topCategoryIds : undefined,
      },
      settings.verticalTemplateDefaults || null
    );
    return NextResponse.json({
      theme: data.theme ? normalizeStoreThemeConfig(data.theme) : DEFAULT_STORE_THEME,
      requireThemeApproval: Boolean(settings.requireThemeApproval),
      storeCategory: typeof data.storeCategory === 'string' ? data.storeCategory : '',
      name: data.name || { en: 'My Store', kn: '' },
      displayTemplate: isValidDisplayTemplate(data.displayTemplate) ? data.displayTemplate : undefined,
      adminTemplateOverride: isValidDisplayTemplate(data.adminTemplateOverride)
        ? data.adminTemplateOverride
        : undefined,
      templateAccent: isValidTemplateAccent(data.templateAccent) ? data.templateAccent : 'navy',
      recommendedTemplate: sys.template,
      verticalId: sys.verticalId,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { identity, snap, data } = await getOwnerStore(req);
    const settings = await getPlatformSettings();
    const requireApproval = Boolean(settings.requireThemeApproval);

    const body = (await req.json()) as Record<string, unknown>;
    const intent = body.intent === 'draft' ? 'draft' : 'publish';
    const nextStatus: StoreThemeStatus =
      intent === 'draft'
        ? 'DRAFT'
        : requireApproval
          ? 'PENDING_REVIEW'
          : 'APPROVED';

    const { theme, errors } = validateAndSanitizeTheme(body, nextStatus);
    if (errors.length > 0) {
      return NextResponse.json({ error: errors[0], errors }, { status: 400 });
    }

    const displayTemplate = isValidDisplayTemplate(body.displayTemplate)
      ? normalizeDisplayTemplate(body.displayTemplate)
      : undefined;
    const templateAccent = isValidTemplateAccent(body.templateAccent)
      ? normalizeTemplateAccent(body.templateAccent)
      : undefined;

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      theme,
      updatedAt: nowIso,
    };
    if (displayTemplate) {
      updatePayload.displayTemplate = displayTemplate;
    }
    if (templateAccent) {
      updatePayload.templateAccent = templateAccent;
    }

    if (nextStatus === 'APPROVED') {
      updatePayload.accentHex = theme.accentHex;
      if (theme.logoUrl) updatePayload.logoUrl = theme.logoUrl;
      if (theme.coverBannerUrl) updatePayload.bannerUrl = theme.coverBannerUrl;
    }

    await snap.ref.update(updatePayload);
    await adminDb.collection('store_audit_logs').add({
      storeId: snap.id,
      actorUid: identity.uid,
      actorRole: identity.role,
      action: nextStatus === 'DRAFT' ? 'THEME_SAVED_DRAFT' : `THEME_${nextStatus}`,
      presetId: theme.presetId,
      accentHex: theme.accentHex,
      ...(displayTemplate ? { displayTemplate } : {}),
      ...(templateAccent ? { templateAccent } : {}),
      createdAt: nowIso,
    });

    revalidateCacheTags([
      CACHE_TAGS_P4.STORE_THEMES,
      CACHE_TAGS.STORES,
      storeTag(snap.id),
      cityCatalogTag(String(data.cityId || 'shiggaon')),
    ]);

    return NextResponse.json({
      theme,
      displayTemplate: displayTemplate || data.displayTemplate,
      templateAccent: templateAccent || data.templateAccent || 'navy',
      message:
        nextStatus === 'PENDING_REVIEW'
          ? 'Store design & theme submitted for Admin review.'
          : nextStatus === 'APPROVED'
            ? 'Store design & template is now live on your storefront!'
            : 'Store design saved as draft.',
    });
  } catch (error) {
    return failure(error);
  }
}
