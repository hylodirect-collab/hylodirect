import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions, requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { CACHE_TAGS, cityCatalogTag, clampPageSize, queryCollectionCursorPage, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4, storeBannersTag, storeBundlesTag } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { pushUserNotification } from '@/lib/platform/settings.server';
import { sanitizeSafeText } from '@/lib/store/theme-guardrails';
import type { SellerOfferBanner, StoreBundle, StoreThemeConfig } from '@/types/phase4';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[admin/phase4] error:', error);
  return NextResponse.json({ error: 'Could not load or update moderation queue.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    if (!permissions.canModerateProducts && !permissions.canApproveStores) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) does not have permission to view phase 4 moderation queues.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const limit = clampPageSize(req.nextUrl.searchParams.get('limit'), 25, 1, 50);
    const view = req.nextUrl.searchParams.get('view') === 'processed' ? 'processed' : 'pending';
    const bannerStatuses = view === 'pending'
      ? ['PENDING_REVIEW']
      : ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'];
    const bundleStatuses = view === 'pending'
      ? ['PENDING_APPROVAL']
      : ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'];
    const themeStatuses = view === 'pending'
      ? ['PENDING_REVIEW']
      : ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'];
    const bannerCursor = req.nextUrl.searchParams.get('bannerCursor')?.trim() || null;
    const bundleCursor = req.nextUrl.searchParams.get('bundleCursor')?.trim() || null;
    const themeCursor = req.nextUrl.searchParams.get('themeCursor')?.trim() || null;

    const [bannerPage, bundlePage, storesThemePage] = await Promise.all([
      queryCollectionCursorPage<SellerOfferBanner>({
        collectionName: 'seller_banners',
        baseQuery: adminDb.collection('seller_banners').where('status', 'in', bannerStatuses),
        pageSize: limit,
        cursor: bannerCursor,
        useDocumentIdOrder: true,
      }),
      queryCollectionCursorPage<StoreBundle>({
        collectionName: 'store_bundles',
        baseQuery: adminDb.collection('store_bundles').where('status', 'in', bundleStatuses),
        pageSize: limit,
        cursor: bundleCursor,
        useDocumentIdOrder: true,
      }),
      queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
        collectionName: 'stores',
        baseQuery: adminDb.collection('stores').where('theme.status', 'in', themeStatuses),
        pageSize: limit,
        cursor: themeCursor,
        useDocumentIdOrder: true,
      }),
    ]);

    const rankStatus = (status: string) =>
      status === 'PENDING_REVIEW' || status === 'PENDING_APPROVAL'
        ? 0
        : status === 'CHANGES_REQUESTED'
          ? 1
          : status === 'APPROVED'
            ? 2
            : 3;

    const banners = bannerPage.items
      .filter((b) => !b.isDeleted)
      .sort((a, b) => rankStatus(a.status) - rankStatus(b.status) || b.updatedAt.localeCompare(a.updatedAt));

    const bundles = bundlePage.items
      .filter((b) => !b.isDeleted)
      .sort((a, b) => rankStatus(a.status) - rankStatus(b.status) || b.updatedAt.localeCompare(a.updatedAt));

    const themes = storesThemePage.items
      .filter((s) => Boolean(s.theme && typeof s.theme === 'object'))
      .map((s) => ({
        storeId: s.id,
        storeNameEn: String((s.name as { en?: string } | undefined)?.en || s.id),
        cityId: String(s.cityId || 'shiggaon'),
        ownerUid: String(s.ownerUid || s.id),
        theme: s.theme as StoreThemeConfig,
      }))
      .sort((a, b) => rankStatus(a.theme.status) - rankStatus(b.theme.status));

    return NextResponse.json({
      view,
      banners,
      nextBannerCursor: bannerPage.nextCursor,
      hasMoreBanners: bannerPage.hasMore,
      bundles,
      nextBundleCursor: bundlePage.nextCursor,
      hasMoreBundles: bundlePage.hasMore,
      themes,
      nextThemeCursor: storesThemePage.nextCursor,
      hasMoreThemes: storesThemePage.hasMore,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateProducts',
      'You do not have moderation permissions for store promotions or themes.'
    );

    const body = (await req.json()) as {
      entityType?: 'banner' | 'bundle' | 'theme';
      entityId?: string;
      action?: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES';
      note?: string;
    };

    const { entityType, entityId, action } = body;
    if (
      !entityType ||
      !['banner', 'bundle', 'theme'].includes(entityType) ||
      !entityId ||
      entityId.includes('/') ||
      !action ||
      !['APPROVE', 'REJECT', 'REQUEST_CHANGES'].includes(action)
    ) {
      return NextResponse.json({ error: 'Invalid moderation payload.' }, { status: 400 });
    }

    const note = sanitizeSafeText(body.note, 320);
    if ((action === 'REJECT' || action === 'REQUEST_CHANGES') && !note) {
      return NextResponse.json({ error: 'Please include a clear note for rejection or change request.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    if (entityType === 'banner') {
      const ref = adminDb.collection('seller_banners').doc(entityId);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: 'Banner not found.' }, { status: 404 });
      const banner = snap.data() as SellerOfferBanner;
      const nextStatus =
        action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CHANGES_REQUESTED';

      await ref.update({
        status: nextStatus,
        moderationNote: note,
        reviewedAt: nowIso,
        reviewedBy: identity.email || identity.uid,
        ...(action === 'APPROVE' ? { approvedAt: nowIso } : {}),
        updatedAt: nowIso,
      });

      await adminDb.collection('store_audit_logs').add({
        storeId: banner.storeId,
        actorUid: identity.uid,
        actorRole: identity.role,
        action: `ADMIN_BANNER_${action}`,
        bannerId: entityId,
        note,
        createdAt: nowIso,
      });

      await pushUserNotification({
        uid: banner.ownerUid || banner.storeId,
        title:
          action === 'APPROVE'
            ? `Banner "${banner.title}" Approved`
            : `Banner "${banner.title}" Needs Attention`,
        message:
          action === 'APPROVE'
            ? 'Your store offer banner is approved and will display during its active schedule.'
            : note,
        category: 'store_approval',
        referenceId: entityId,
      });

      revalidateCacheTags([
        CACHE_TAGS_P4.SELLER_BANNERS,
        storeBannersTag(banner.storeId),
        cityCatalogTag(banner.cityId || 'shiggaon'),
      ]);

      return NextResponse.json({ ok: true, status: nextStatus });
    }

    if (entityType === 'bundle') {
      const ref = adminDb.collection('store_bundles').doc(entityId);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: 'Bundle not found.' }, { status: 404 });
      const bundle = snap.data() as StoreBundle;
      const nextStatus =
        action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CHANGES_REQUESTED';

      await ref.update({
        status: nextStatus,
        moderationNote: note,
        reviewedAt: nowIso,
        reviewedBy: identity.email || identity.uid,
        updatedAt: nowIso,
      });

      await adminDb.collection('store_audit_logs').add({
        storeId: bundle.storeId,
        actorUid: identity.uid,
        actorRole: identity.role,
        action: `ADMIN_BUNDLE_${action}`,
        bundleId: entityId,
        note,
        createdAt: nowIso,
      });

      await pushUserNotification({
        uid: bundle.ownerUid || bundle.storeId,
        title:
          action === 'APPROVE'
            ? `Combo "${bundle.name.en}" Approved`
            : `Combo "${bundle.name.en}" Needs Attention`,
        message: action === 'APPROVE' ? 'Your bundled product is now live in your store catalog.' : note,
        category: 'product_moderation',
        referenceId: entityId,
      });

      revalidateCacheTags([
        CACHE_TAGS_P4.STORE_BUNDLES,
        storeBundlesTag(bundle.storeId),
        cityCatalogTag(bundle.cityId || 'shiggaon'),
        CACHE_TAGS.CITY_CATALOG,
      ]);

      return NextResponse.json({ ok: true, status: nextStatus });
    }

    // Store Theme moderation
    const storeRef = adminDb.collection('stores').doc(entityId);
    const storeSnap = await storeRef.get();
    if (!storeSnap.exists || !storeSnap.data()?.theme) {
      return NextResponse.json({ error: 'Store theme not found.' }, { status: 404 });
    }
    const storeData = storeSnap.data()!;
    const currentTheme = storeData.theme as StoreThemeConfig;
    const nextStatus =
      action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CHANGES_REQUESTED';

    await storeRef.update({
      'theme.status': nextStatus,
      'theme.moderationNote': note,
      'theme.updatedAt': nowIso,
      ...(action === 'APPROVE'
        ? {
            'theme.publishedAt': nowIso,
            accentHex: currentTheme.accentHex,
            ...(currentTheme.logoUrl ? { logoUrl: currentTheme.logoUrl } : {}),
            ...(currentTheme.coverBannerUrl ? { bannerUrl: currentTheme.coverBannerUrl } : {}),
          }
        : {}),
      updatedAt: nowIso,
    });

    await adminDb.collection('store_audit_logs').add({
      storeId: entityId,
      actorUid: identity.uid,
      actorRole: identity.role,
      action: `ADMIN_THEME_${action}`,
      note,
      createdAt: nowIso,
    });

    await pushUserNotification({
      uid: String(storeData.ownerUid || entityId),
      title: action === 'APPROVE' ? 'Store Theme Approved' : 'Store Theme Needs Changes',
      message: action === 'APPROVE' ? 'Your custom store theme is now live on your shop page.' : note,
      category: 'store_approval',
      referenceId: entityId,
    });

    revalidateCacheTags([
      CACHE_TAGS_P4.STORE_THEMES,
      CACHE_TAGS.STORES,
      cityCatalogTag(String(storeData.cityId || 'shiggaon')),
    ]);

    return NextResponse.json({ ok: true, status: nextStatus });
  } catch (error) {
    return failure(error);
  }
}
