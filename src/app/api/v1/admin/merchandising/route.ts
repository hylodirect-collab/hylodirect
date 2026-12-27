import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  getCachedAdminStoresSummary,
  getCachedCities,
  queryCollectionCursorPage,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4, storeBannersTag, storeBundlesTag } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { mergeMerchandisingConfig } from '@/lib/merchandising/defaults';
import { bumpPublicConfigVersion } from '@/lib/platform/settings.server';
import {
  DEFAULT_STORE_THEME,
  getReadableForegroundHex,
  isValidHexColor,
  sanitizeSafeText,
  STORE_THEME_PRESETS,
} from '@/lib/store/theme-guardrails';
import {
  normalizeDisplayTemplate,
  normalizeTemplateAccent,
  tryNormalizeDisplayTemplate,
} from '@/lib/store/display-templates';
import { STORE_VERTICALS, type StoreVerticalId } from '@/lib/store/verticals';
import type { StorefrontMerchandisingConfig } from '@/types/merchandising';
import type { SellerOfferBanner, StoreBundle } from '@/types/phase4';

function isSafeImageAssetUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/api/v1/media/') || url.startsWith('/assets/')) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && u.protocol === 'http:');
  } catch {
    return false;
  }
}

async function revalidateCatalogEverywhere(
  cityIds: string[],
  extraTags: string[] = [],
  extraStoreIds: string[] = []
) {
  const uniqueCities = [...new Set(cityIds.map((c) => c.trim().toLowerCase()).filter(Boolean))];
  if (uniqueCities.length === 0) uniqueCities.push('shiggaon');

  await bumpPublicConfigVersion('storefront_merchandising_updated').catch(() => undefined);

  revalidateCacheTags([
    CACHE_TAGS.STORES,
    CACHE_TAGS.STORE_ITEMS,
    CACHE_TAGS.CITY_CATALOG,
    CACHE_TAGS.ADMIN_OVERVIEW,
    CACHE_TAGS_P4.SELLER_BANNERS,
    CACHE_TAGS_P4.STORE_BUNDLES,
    CACHE_TAGS_P4.STORE_THEMES,
    ...uniqueCities.map(cityCatalogTag),
    ...extraTags,
  ]);

  try {
    revalidatePath('/en', 'layout');
    revalidatePath('/kn', 'layout');
    for (const c of uniqueCities) {
      revalidatePath(`/api/v1/catalog/${c}`);
      revalidatePath(`/api/v1/stores/public`);
    }
    for (const sid of extraStoreIds) {
      if (!sid) continue;
      revalidatePath(`/en/store/${sid}`);
      revalidatePath(`/kn/store/${sid}`);
      revalidatePath(`/api/v1/stores/${sid}`);
    }
  } catch {
    // Non-fatal outside request cache context
  }
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    if (
      !permissions.canManageSettings &&
      !permissions.canApproveStores &&
      !permissions.canManageMasterCatalog &&
      subRole !== 'marketing_admin'
    ) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) does not have permission to view merchandising config.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const sp = req.nextUrl.searchParams;
    const storeId = sp.get('storeId')?.trim() || '';
    const bannerCursor = sp.get('bannerCursor')?.trim() || null;
    const itemCursor = sp.get('itemCursor')?.trim() || null;
    const includeItems = sp.get('includeItems') === '1';
    const bannerLimit = clampPageSize(sp.get('bannerLimit'), 20, 5, 40);
    const itemLimit = clampPageSize(sp.get('itemLimit'), 15, 5, 30);

    const [merchSnap, storesSummary, bannersPage] = await Promise.all([
      adminDb.collection('platform_settings').doc('storefront_merchandising').get(),
      getCachedAdminStoresSummary(),
      queryCollectionCursorPage<SellerOfferBanner>({
        collectionName: 'seller_banners',
        baseQuery: adminDb.collection('seller_banners'),
        pageSize: bannerLimit,
        cursor: bannerCursor,
        useDocumentIdOrder: true,
      }),
    ]);

    const config = mergeMerchandisingConfig(
      merchSnap.exists ? (merchSnap.data() as Partial<StorefrontMerchandisingConfig>) : null
    );

    const stores = storesSummary.stores
      .filter((s) => {
        const raw = s as unknown as Record<string, unknown>;
        return s.approvalStatus === 'APPROVED' || Boolean(raw.isApproved);
      })
      .map((s) => {
        const raw = s as unknown as Record<string, unknown>;
        return {
          id: s.id,
          name: (raw.name as { en?: string; kn?: string }) || { en: s.id, kn: s.id },
          ownerName: String(raw.ownerName || ''),
          cityId: String(raw.cityId || 'shiggaon'),
          storeCategory: String(raw.storeCategory || ''),
          logoUrl: String(raw.logoUrl || ''),
          isOpen: typeof raw.isOpen === 'boolean' ? raw.isOpen : true,
          itemCount: s.productStats?.approved ?? s.productStats?.total ?? 0,
        };
      });

    const banners = bannersPage.items
      .filter((b) => !b.isDeleted)
      .sort(
        (a, b) =>
          (b.priority ?? 0) - (a.priority ?? 0) ||
          String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      );

    let selectedStore: Record<string, unknown> | null = null;
    let storeItems: Array<Record<string, unknown>> = [];
    const pinnedItemMeta: Record<string, Record<string, unknown>> = {};
    let storeBundles: StoreBundle[] = [];
    let nextItemCursor: string | null = null;
    let hasMoreItems = false;

    const mapStoreMenuItem = (it: Record<string, unknown> & { id: string }) => ({
      id: it.id,
      nameEn: String((it.name as { en?: string } | undefined)?.en || it.id),
      nameKn: String((it.name as { kn?: string } | undefined)?.kn || ''),
      unit: String(it.unit || ''),
      mrp: Number(it.mrp ?? it.sellingPrice ?? 0),
      sellingPrice: Number(it.sellingPrice ?? 0),
      stockQty: typeof it.stockQty === 'number' ? it.stockQty : null,
      isAvailable: it.isAvailable !== false,
      status: String(it.status || 'APPROVED'),
      categoryId: String(it.categoryId || ''),
    });

    if (storeId && !storeId.includes('/')) {
      const pinnedAndBestsellerIds = [
        ...new Set([
          ...(config.storePopularPins?.[storeId] || []),
          ...(config.storeBestsellers?.[storeId] || []),
        ]),
      ]
        .filter((id) => typeof id === 'string' && id.trim().length > 0 && !id.includes('/'))
        .slice(0, 18);

      const storeSnapPromise = itemCursor
        ? Promise.resolve(null)
        : adminDb.collection('stores').doc(storeId).get();
      const bundlesPromise = itemCursor
        ? Promise.resolve({ items: [] as StoreBundle[] })
        : queryCollectionCursorPage<StoreBundle>({
            collectionName: 'store_bundles',
            baseQuery: adminDb.collection('store_bundles').where('storeId', '==', storeId),
            pageSize: 20,
            cursor: null,
          });
      const itemsPromise = includeItems
        ? queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
            collectionName: 'store_items',
            baseQuery: adminDb.collection('store_items').where('storeId', '==', storeId),
            pageSize: itemLimit,
            cursor: itemCursor,
          })
        : Promise.resolve({
            items: [] as Array<Record<string, unknown> & { id: string }>,
            nextCursor: null,
            hasMore: false,
          });
      const pinnedMetaPromise =
        !includeItems && pinnedAndBestsellerIds.length > 0
          ? adminDb.getAll(...pinnedAndBestsellerIds.map((id) => adminDb.collection('store_items').doc(id)))
          : Promise.resolve([]);

      const [storeSnap, itemsPage, bundlesPage, pinnedSnaps] = await Promise.all([
        storeSnapPromise,
        itemsPromise,
        bundlesPromise,
        pinnedMetaPromise,
      ]);

      if (storeSnap && storeSnap.exists) {
        const d = storeSnap.data()!;
        const rawAccent = String(d.theme?.accentHex || d.accentHex || '#1E3A8A').trim();
        selectedStore = {
          id: storeSnap.id,
          name: d.name || { en: storeSnap.id, kn: storeSnap.id },
          cityId: String(d.cityId || 'shiggaon'),
          storeCategory: String(d.storeCategory || ''),
          logoUrl: String(d.logoUrl || ''),
          bannerUrl: String(d.bannerUrl || ''),
          primaryOfferPill: String(d.primaryOfferPill || ''),
          accentHex: isValidHexColor(rawAccent) ? rawAccent : '#1E3A8A',
          hasOwnDelivery: Boolean(d.hasOwnDelivery),
          deliveryFee: Number(d.deliveryFee ?? 0),
          freeDeliveryMinCart: Number(d.freeDeliveryMinCart ?? 0),
          minOrderValue: Number(d.minOrderValue ?? 0),
          pickupPrepMinutes: Number(d.pickupPrepMinutes ?? 15),
          searchBoostWeight: Number(d.searchBoostWeight ?? 1),
          openingHours: String(d.place?.openingHours || ''),
          displayTemplate: tryNormalizeDisplayTemplate(d.displayTemplate),
          adminTemplateOverride: tryNormalizeDisplayTemplate(d.adminTemplateOverride) || '',
          templateAccent: String(d.templateAccent || 'navy'),
          theme: d.theme || null,
        };
      }

      if (includeItems) {
        storeItems = itemsPage.items
          .filter((it) => it.isDeleted !== true)
          .map(mapStoreMenuItem);
        nextItemCursor = itemsPage.nextCursor;
        hasMoreItems = itemsPage.hasMore;
      }

      for (const snap of pinnedSnaps) {
        if (!snap.exists) continue;
        const d = snap.data();
        if (!d || d.isDeleted === true) continue;
        pinnedItemMeta[snap.id] = mapStoreMenuItem({ id: snap.id, ...d });
      }
      for (const item of storeItems) {
        pinnedItemMeta[String(item.id)] = item;
      }

      storeBundles = bundlesPage.items.filter((b) => !b.isDeleted);
    }

    return NextResponse.json({
      config,
      stores,
      banners,
      nextBannerCursor: bannersPage.nextCursor,
      hasMoreBanners: bannersPage.hasMore,
      selectedStore,
      storeItems,
      pinnedItemMeta,
      nextItemCursor,
      hasMoreItems,
      storeBundles,
      themePresets: STORE_THEME_PRESETS,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/merchandising GET] error:', error);
    return NextResponse.json({ error: 'Failed to load merchandising rules.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    if (!permissions.canManageSettings && !permissions.canManageMasterCatalog && subRole !== 'marketing_admin') {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) cannot edit global storefront merchandising rules.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const body = (await req.json()) as Partial<StorefrontMerchandisingConfig>;
    const existingSnap = await adminDb.collection('platform_settings').doc('storefront_merchandising').get();
    const existing = existingSnap.exists
      ? (existingSnap.data() as Partial<StorefrontMerchandisingConfig>)
      : {};
    const normalized = mergeMerchandisingConfig({
      ...existing,
      ...body,
    });
    const nowIso = new Date().toISOString();

    const payload: StorefrontMerchandisingConfig = {
      ...normalized,
      updatedAt: nowIso,
    };

    await adminDb
      .collection('platform_settings')
      .doc('storefront_merchandising')
      .set(payload, { merge: false });

    await adminDb.collection('admin_audit_logs').doc().set({
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      module: 'storefront_merchandising',
      action: 'UPDATE_GLOBAL_MERCHANDISING',
      createdAt: nowIso,
    });

    const cities = await getCachedCities().catch(() => []);
    await revalidateCatalogEverywhere(
      cities.filter((c) => c.isActive !== false).map((c) => c.id)
    );

    return NextResponse.json({ config: payload });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/merchandising PUT] Update failed:', error);
    return NextResponse.json({ error: 'Failed to save merchandising rules.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    const canEdit =
      permissions.canManageSettings ||
      permissions.canApproveStores ||
      permissions.canModerateProducts ||
      permissions.canManageMasterCatalog ||
      subRole === 'marketing_admin';
    if (!canEdit) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) cannot edit store or banner merchandising.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const nowIso = new Date().toISOString();

    if (action === 'UPDATE_STORE_MERCHANDISE') {
      const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
      if (!storeId || storeId.includes('/')) {
        return NextResponse.json({ error: 'Valid storeId is required.' }, { status: 400 });
      }
      const storeRef = adminDb.collection('stores').doc(storeId);
      const storeSnap = await storeRef.get();
      if (!storeSnap.exists) {
        return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
      }
      const current = storeSnap.data()!;
      const cityId = String(current.cityId || 'shiggaon').toLowerCase();

      const logoUrl = typeof body.logoUrl === 'string' ? body.logoUrl.trim() : '';
      const bannerUrl = typeof body.bannerUrl === 'string' ? body.bannerUrl.trim() : '';
      if (!isSafeImageAssetUrl(logoUrl) || !isSafeImageAssetUrl(bannerUrl)) {
        return NextResponse.json(
          { error: 'Logo and cover banner URLs must use https:// or local /api/v1/media/ paths.' },
          { status: 400 }
        );
      }

      const rawVertical = typeof body.storeCategory === 'string' ? body.storeCategory.trim() : '';
      const validVertical = STORE_VERTICALS.some((v) => v.id === (rawVertical as StoreVerticalId))
        ? rawVertical
        : sanitizeSafeText(rawVertical, 48);

      const rawAccentInput =
        typeof body.accentHex === 'string' ? body.accentHex.trim() : String(current.accentHex || '#1E3A8A');
      const presetByLabelOrId = STORE_THEME_PRESETS.find(
        (p) =>
          p.accentHex.toLowerCase() === rawAccentInput.toLowerCase() ||
          p.id.toLowerCase() === rawAccentInput.toLowerCase() ||
          p.label.toLowerCase() === rawAccentInput.toLowerCase()
      );
      const accentHex = isValidHexColor(rawAccentInput)
        ? rawAccentInput
        : presetByLabelOrId?.accentHex || '#1E3A8A';
      const matchingPreset =
        presetByLabelOrId ||
        STORE_THEME_PRESETS.find((p) => p.accentHex.toLowerCase() === accentHex.toLowerCase());
      const accentForegroundHex = getReadableForegroundHex(accentHex);
      const primaryOfferPill = sanitizeSafeText(body.primaryOfferPill, 60);
      const openingHours = sanitizeSafeText(body.openingHours, 60);

      const canMutateOpsPricing = Boolean(permissions.canManageSettings || permissions.canApproveStores);
      const currentDeliveryFee = Math.max(0, Math.min(500, Number(current.deliveryFee ?? 0)));
      const currentFreeDeliveryMinCart = Math.max(
        0,
        Math.min(10000, Number(current.freeDeliveryMinCart ?? 0))
      );
      const currentMinOrderValue = Math.max(0, Math.min(5000, Number(current.minOrderValue ?? 0)));
      const currentPickupPrepMinutes = Math.max(
        5,
        Math.min(120, Math.round(Number(current.pickupPrepMinutes ?? 15)))
      );
      const currentHasOwnDelivery = Boolean(current.hasOwnDelivery);
      const currentSearchBoostWeight = Math.max(
        0.5,
        Math.min(5, Number(current.searchBoostWeight ?? 1))
      );

      const requestedDeliveryFee = Math.max(
        0,
        Math.min(500, Number(body.deliveryFee ?? currentDeliveryFee))
      );
      const requestedFreeDeliveryMinCart = Math.max(
        0,
        Math.min(10000, Number(body.freeDeliveryMinCart ?? currentFreeDeliveryMinCart))
      );
      const requestedMinOrderValue = Math.max(
        0,
        Math.min(5000, Number(body.minOrderValue ?? currentMinOrderValue))
      );
      const requestedPickupPrepMinutes = Math.max(
        5,
        Math.min(120, Math.round(Number(body.pickupPrepMinutes ?? currentPickupPrepMinutes)))
      );
      const requestedHasOwnDelivery =
        typeof body.hasOwnDelivery === 'boolean' ? body.hasOwnDelivery : currentHasOwnDelivery;
      const requestedSearchBoostWeight = Math.max(
        0.5,
        Math.min(5, Number(body.searchBoostWeight ?? currentSearchBoostWeight))
      );

      const mutatesRestrictedOpsFields =
        requestedDeliveryFee !== currentDeliveryFee ||
        requestedFreeDeliveryMinCart !== currentFreeDeliveryMinCart ||
        requestedMinOrderValue !== currentMinOrderValue ||
        requestedPickupPrepMinutes !== currentPickupPrepMinutes ||
        requestedHasOwnDelivery !== currentHasOwnDelivery ||
        requestedSearchBoostWeight !== currentSearchBoostWeight;
      if (mutatesRestrictedOpsFields && !canMutateOpsPricing) {
        throw new ApiAuthenticationError(
          `Your admin role (${subRole}) cannot modify store fees, delivery rules, or fulfillment settings.`,
          403,
          'ADMIN_PERMISSION_DENIED'
        );
      }

      const deliveryFee = canMutateOpsPricing ? requestedDeliveryFee : currentDeliveryFee;
      const freeDeliveryMinCart = canMutateOpsPricing
        ? requestedFreeDeliveryMinCart
        : currentFreeDeliveryMinCart;
      const minOrderValue = canMutateOpsPricing ? requestedMinOrderValue : currentMinOrderValue;
      const pickupPrepMinutes = canMutateOpsPricing
        ? requestedPickupPrepMinutes
        : currentPickupPrepMinutes;
      const searchBoostWeight = canMutateOpsPricing
        ? requestedSearchBoostWeight
        : currentSearchBoostWeight;

      const currentTheme = (current.theme && typeof current.theme === 'object' ? current.theme : {}) as Record<
        string,
        unknown
      >;
      const existingBadges = Array.isArray(currentTheme.highlightBadges)
        ? currentTheme.highlightBadges
            .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
            .map((b) => sanitizeSafeText(b, 24))
            .filter(Boolean)
            .slice(0, 3)
        : [];
      const nextTheme = {
        ...DEFAULT_STORE_THEME,
        ...currentTheme,
        presetId: matchingPreset?.id || String(currentTheme.presetId || DEFAULT_STORE_THEME.presetId),
        accentHex,
        accentForegroundHex,
        softSurfaceHex:
          matchingPreset?.softSurfaceHex ||
          (isValidHexColor(String(currentTheme.softSurfaceHex || ''))
            ? String(currentTheme.softSurfaceHex)
            : DEFAULT_STORE_THEME.softSurfaceHex),
        highlightBadges: existingBadges,
        tagline: sanitizeSafeText(currentTheme.tagline, 100),
        story: sanitizeSafeText(currentTheme.story, 280),
        logoUrl: logoUrl || sanitizeSafeText(currentTheme.logoUrl, 300),
        coverBannerUrl: bannerUrl || sanitizeSafeText(currentTheme.coverBannerUrl, 300),
        status:
          currentTheme.status === 'PENDING_APPROVAL' || currentTheme.status === 'REJECTED'
            ? currentTheme.status
            : 'APPROVED',
        updatedAt: nowIso,
      };

      const rawAdminTemplateOverride =
        typeof body.adminTemplateOverride === 'string' ? body.adminTemplateOverride.trim() : undefined;
      const normalizedOverride =
        rawAdminTemplateOverride !== undefined
          ? tryNormalizeDisplayTemplate(rawAdminTemplateOverride)
          : undefined;
      const nextAdminTemplateOverride =
        rawAdminTemplateOverride === undefined
          ? tryNormalizeDisplayTemplate(current.adminTemplateOverride) || ''
          : normalizedOverride || '';

      const storeUpdatePayload: Record<string, unknown> = {
        storeCategory: validVertical,
        logoUrl,
        bannerUrl,
        primaryOfferPill,
        accentHex,
        hasOwnDelivery: canMutateOpsPricing ? requestedHasOwnDelivery : currentHasOwnDelivery,
        deliveryFee,
        freeDeliveryMinCart,
        minOrderValue,
        pickupPrepMinutes,
        searchBoostWeight,
        place: {
          ...(current.place || {}),
          openingHours,
        },
        theme: nextTheme,
        updatedAt: nowIso,
      };
      if (rawAdminTemplateOverride !== undefined) {
        storeUpdatePayload.adminTemplateOverride = nextAdminTemplateOverride || null;
      }
      const normalizedDisplayTemplate = tryNormalizeDisplayTemplate(body.displayTemplate);
      if (normalizedDisplayTemplate) {
        storeUpdatePayload.displayTemplate = normalizeDisplayTemplate(normalizedDisplayTemplate);
      }
      if (typeof body.templateAccent === 'string') {
        storeUpdatePayload.templateAccent = normalizeTemplateAccent(body.templateAccent);
      } else if (
        typeof body.accentHex === 'string' &&
        accentHex.toLowerCase() !== String(current.accentHex || '').toLowerCase()
      ) {
        // Clear legacy Seller templateAccent override when Admin saves a new WCAG theme accent
        storeUpdatePayload.templateAccent = null;
      }

      await storeRef.set(storeUpdatePayload, { merge: true });

      const pinnedPopularItemIds = Array.isArray(body.pinnedPopularItemIds)
        ? body.pinnedPopularItemIds
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .slice(0, 3)
        : null;
      const bestsellerItemIds = Array.isArray(body.bestsellerItemIds)
        ? body.bestsellerItemIds
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .slice(0, 15)
        : null;

      if (pinnedPopularItemIds !== null || bestsellerItemIds !== null) {
        const merchRef = adminDb.collection('platform_settings').doc('storefront_merchandising');
        await adminDb.runTransaction(async (tx) => {
          const snap = await tx.get(merchRef);
          const merged = mergeMerchandisingConfig(
            snap.exists ? (snap.data() as Partial<StorefrontMerchandisingConfig>) : null
          );
          if (pinnedPopularItemIds !== null) {
            merged.storePopularPins = {
              ...(merged.storePopularPins || {}),
              [storeId]: pinnedPopularItemIds,
            };
          }
          if (bestsellerItemIds !== null) {
            merged.storeBestsellers = {
              ...(merged.storeBestsellers || {}),
              [storeId]: bestsellerItemIds,
            };
          }
          merged.updatedAt = nowIso;
          tx.set(merchRef, merged, { merge: false });
        });
      }

      if (Array.isArray(body.bundleUpdates)) {
        const batch = adminDb.batch();
        let touchedBundles = 0;
        for (const entry of body.bundleUpdates.slice(0, 20)) {
          if (!entry || typeof entry !== 'object') continue;
          const bId = typeof (entry as { id?: unknown }).id === 'string' ? (entry as { id: string }).id.trim() : '';
          if (!bId || bId.includes('/')) continue;
          const bRef = adminDb.collection('store_bundles').doc(bId);
          const bSnap = await bRef.get();
          if (!bSnap.exists || bSnap.get('storeId') !== storeId) continue;
          batch.set(
            bRef,
            {
              isAvailable: Boolean((entry as { isAvailable?: unknown }).isAvailable),
              updatedAt: nowIso,
            },
            { merge: true }
          );
          touchedBundles++;
        }
        if (touchedBundles > 0) await batch.commit();
      }

      await adminDb.collection('admin_audit_logs').doc().set({
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        module: 'storefront_merchandising',
        action: 'UPDATE_STORE_MERCHANDISE',
        targetId: storeId,
        createdAt: nowIso,
      });

      await revalidateCatalogEverywhere(
        [cityId],
        [storeTag(storeId), storeBannersTag(storeId), storeBundlesTag(storeId)],
        [storeId]
      );
      return NextResponse.json({ ok: true, storeId });
    }

    if (action === 'UPDATE_BANNER_MERCHANDISING') {
      const bannerId = typeof body.bannerId === 'string' ? body.bannerId.trim() : '';
      if (!bannerId || bannerId.includes('/')) {
        return NextResponse.json({ error: 'Valid bannerId is required.' }, { status: 400 });
      }
      const bannerRef = adminDb.collection('seller_banners').doc(bannerId);
      const bannerSnap = await bannerRef.get();
      if (!bannerSnap.exists) {
        return NextResponse.json({ error: 'Banner not found.' }, { status: 404 });
      }
      const bannerData = bannerSnap.data()!;
      const storeId = String(bannerData.storeId || '');
      const cityId = String(bannerData.cityId || 'shiggaon').toLowerCase();

      const patch: Record<string, unknown> = { updatedAt: nowIso };
      if (typeof body.isPaused === 'boolean') patch.isPaused = body.isPaused;
      if (typeof body.priority === 'number' && Number.isFinite(body.priority)) {
        patch.priority = Math.max(-10, Math.min(100, Math.round(body.priority)));
      }
      if (typeof body.badgeText === 'string') patch.badgeText = sanitizeSafeText(body.badgeText, 36);
      if (typeof body.startAt === 'string') patch.startAt = body.startAt.trim() || null;
      if (typeof body.endAt === 'string') patch.endAt = body.endAt.trim() || null;
      if (typeof body.targetType === 'string') patch.targetType = body.targetType;
      if (typeof body.targetId === 'string') patch.targetId = sanitizeSafeText(body.targetId, 120);
      if (Array.isArray(body.placements)) {
        patch.placements = body.placements.filter((p): p is string => typeof p === 'string');
      }

      await bannerRef.set(patch, { merge: true });

      await adminDb.collection('admin_audit_logs').doc().set({
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        module: 'storefront_merchandising',
        action: 'UPDATE_BANNER_MERCHANDISING',
        targetId: bannerId,
        createdAt: nowIso,
      });

      await revalidateCatalogEverywhere([cityId], storeId ? [storeBannersTag(storeId)] : []);
      return NextResponse.json({ ok: true, bannerId });
    }

    return NextResponse.json({ error: 'Unsupported merchandising action.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/merchandising PATCH] error:', error);
    return NextResponse.json({ error: 'Failed to update storefront merchandising.' }, { status: 500 });
  }
}
