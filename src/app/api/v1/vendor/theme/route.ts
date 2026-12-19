import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { DEFAULT_STORE_THEME, validateAndSanitizeTheme } from '@/lib/store/theme-guardrails';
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
    const [{ data }, settings] = await Promise.all([getOwnerStore(req), getPlatformSettings()]);
    return NextResponse.json({
      theme: data.theme || DEFAULT_STORE_THEME,
      requireThemeApproval: Boolean(settings.requireThemeApproval),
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

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      theme,
      updatedAt: nowIso,
    };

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
      createdAt: nowIso,
    });

    revalidateCacheTags([
      CACHE_TAGS_P4.STORE_THEMES,
      CACHE_TAGS.STORES,
      cityCatalogTag(String(data.cityId || 'shiggaon')),
    ]);

    return NextResponse.json({
      theme,
      message:
        nextStatus === 'PENDING_REVIEW'
          ? 'Store theme submitted for Admin review.'
          : nextStatus === 'APPROVED'
            ? 'Store theme is now live on your storefront!'
            : 'Store theme saved as draft.',
    });
  } catch (error) {
    return failure(error);
  }
}
