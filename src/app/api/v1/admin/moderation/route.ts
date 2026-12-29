import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions, requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  getCachedMasterCatalogList,
  queryCollectionCursorPage,
  revalidateCacheTags,
  type CachedMasterItemSummary,
} from '@/lib/cache/firestore-cache.server';
import { resolveServerProductImage } from '@/lib/media/product-images.server';
import { getPlatformSettings, pushUserNotification } from '@/lib/platform/settings.server';
import {
  markCityCatalogSummaryDirty,
  recomputeGlobalCategoryCounts,
  syncStoreProductStats,
} from '@/lib/cache/catalog-summaries.server';

function scoreMasterMatch(
  submission: Record<string, unknown>,
  masterDoc: CachedMasterItemSummary
): number {
  const subBarcode = String(submission.barcode || '').trim().toLowerCase();
  const mBarcode = String(masterDoc.barcode || '').trim().toLowerCase();
  const subName = String((submission.name as { en?: string } | undefined)?.en || '').toLowerCase();
  const mName = String(masterDoc.name?.en || '').toLowerCase();
  const subBrand = String(submission.brand || '').toLowerCase();
  const mBrand = String(masterDoc.brand || '').toLowerCase();

  let score = 0;
  if (subBarcode && mBarcode && subBarcode === mBarcode) score += 100;
  if (subBrand && mBrand && subBrand === mBrand) score += 20;
  const tokens = subName.split(/\s+/).filter((t) => t.length >= 3);
  for (const token of tokens) {
    if (mName.includes(token)) score += 18;
  }
  return score;
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    if (!permissions.canModerateProducts && !permissions.canManageMasterCatalog && !permissions.canApproveStores) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) does not have permission to view moderation queues.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const searchParams = req.nextUrl.searchParams;
    const skuCursor = searchParams.get('skuCursor')?.trim() || null;
    const productCursor = searchParams.get('productCursor')?.trim() || null;
    const skuStatusParam = searchParams.get('skuStatus')?.trim() || 'PENDING';
    const productStatusParam = searchParams.get('productStatus')?.trim() || 'PENDING';
    const pageSize = clampPageSize(searchParams.get('limit'), 40, 20, 50);

    const skuQuery = adminDb.collection('seller_sku_submissions');
    const filteredSkuQuery =
      skuStatusParam === 'PENDING'
        ? skuQuery.where('status', '==', 'PENDING_REVIEW')
        : skuStatusParam === 'PROCESSED'
          ? skuQuery.where('status', 'in', [
              'MATCHED_EXISTING',
              'APPROVED_NEW_MASTER',
              'REJECTED',
              'CHANGES_REQUESTED',
            ])
          : skuQuery;
    let productQuery: FirebaseFirestore.Query = adminDb.collection('store_items');
    if (productStatusParam === 'PENDING') {
      productQuery = productQuery.where('status', '==', 'PENDING_APPROVAL');
    } else if (productStatusParam === 'PROCESSED') {
      productQuery = productQuery.where('status', 'in', ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED']);
    } else if (productStatusParam !== 'ALL') {
      productQuery = productQuery.where('status', '==', productStatusParam);
    }

    const [skuPage, productsPage, masters, auditSnap] = await Promise.all([
      queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
        collectionName: 'seller_sku_submissions',
        baseQuery: filteredSkuQuery,
        pageSize,
        cursor: skuCursor,
        useDocumentIdOrder: true,
      }),
      queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
        collectionName: 'store_items',
        baseQuery: productQuery,
        pageSize,
        cursor: productCursor,
        useDocumentIdOrder: true,
      }),
      getCachedMasterCatalogList(),
      adminDb
        .collection('sku_sync_audit_logs')
        .orderBy('createdAt', 'desc')
        .limit(30)
        .get()
        .catch(() => ({ docs: [] })),
    ]);

    const referencedStoreIds = Array.from(
      new Set(
        productsPage.items
          .map((item) => String(item.storeId || ''))
          .filter((sid) => Boolean(sid) && !sid.includes('/'))
      )
    );
    const storeMap = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < referencedStoreIds.length; i += 50) {
      const refs = referencedStoreIds.slice(i, i + 50).map((sid) => adminDb.collection('stores').doc(sid));
      if (refs.length === 0) continue;
      const snaps = await adminDb.getAll(...refs);
      for (const s of snaps) {
        if (s.exists) storeMap.set(s.id, s.data() || {});
      }
    }

    const activeMasters = masters.filter((m) => m.isDeleted !== true);
    const skuSubmissions = skuPage.items
      .map((sub) => {
        const suggestions = activeMasters
          .map((m) => ({
            id: m.id,
            nameEn: String(m.name?.en || m.id),
            unit: String(m.unit || m.packSize || ''),
            brand: String(m.brand || ''),
            categoryId: String(m.categoryId || ''),
            imageUrl: m.imageUrl,
            score: scoreMasterMatch(sub, m),
          }))
          .filter((x) => x.score >= 18)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4);

        return {
          ...sub,
          possibleMasterMatches: suggestions,
        };
      })
      .sort((a, b) => {
        const order = (s: unknown) => (s === 'PENDING_REVIEW' ? 0 : 1);
        return order((a as { status?: unknown }).status) - order((b as { status?: unknown }).status);
      });

    const sellerProducts = productsPage.items
      .filter((item) => item.isDeleted !== true)
      .map((item) => {
        const st = storeMap.get(String(item.storeId || ''));
        return {
          ...item,
          status: String(item.status || 'APPROVED'),
          storeName: String((st?.name as { en?: string } | undefined)?.en || item.storeId || ''),
          ownerEmail: String(st?.ownerEmail || ''),
        };
      })
      .sort((a, b) => {
        const rank = (s: string) =>
          s === 'PENDING_APPROVAL' ? 0 : s === 'CHANGES_REQUESTED' ? 1 : s === 'DRAFT' ? 2 : 3;
        return rank(a.status) - rank(b.status);
      });

    return NextResponse.json({
      skuSubmissions,
      nextSkuCursor: skuPage.nextCursor,
      hasMoreSkus: skuPage.hasMore,
      sellerProducts,
      nextProductCursor: productsPage.nextCursor,
      hasMoreProducts: productsPage.hasMore,
      masterCatalogSummary: activeMasters.map((m) => ({
        id: m.id,
        nameEn: String(m.name?.en || m.id),
        unit: String(m.unit || m.packSize || ''),
        categoryId: String(m.categoryId || ''),
        brand: String(m.brand || ''),
      })),
      skuAuditLogs: auditSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/moderation GET] error:', error);
    return NextResponse.json({ error: 'Could not load moderation queue.' }, { status: 500 });
  }
}

/**
 * Seller Product Listing Moderation (Approve / Reject / Request Changes)
 */
export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateProducts',
      'Only Product Moderation Admin, Approver, or Super Admin can moderate listings.'
    );

    const body = (await req.json()) as {
      storeItemIds?: string[];
      storeItemId?: string;
      action?: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES';
      moderationNote?: string;
    };

    const action = body.action;
    if (!action || !['APPROVE', 'REJECT', 'REQUEST_CHANGES'].includes(action)) {
      return NextResponse.json({ error: 'Invalid product moderation action.' }, { status: 400 });
    }

    const targets = Array.isArray(body.storeItemIds)
      ? body.storeItemIds.filter((x): x is string => typeof x === 'string' && Boolean(x) && !x.includes('/'))
      : typeof body.storeItemId === 'string' && body.storeItemId && !body.storeItemId.includes('/')
        ? [body.storeItemId]
        : [];
    if (targets.length === 0 || targets.length > 50) {
      return NextResponse.json({ error: 'Provide between 1 and 50 products.' }, { status: 400 });
    }

    const note = typeof body.moderationNote === 'string' ? body.moderationNote.trim().slice(0, 400) : '';
    if ((action === 'REJECT' || action === 'REQUEST_CHANGES') && !note) {
      return NextResponse.json({ error: 'Please explain why changes are needed or rejected.' }, { status: 400 });
    }

    const nextStatus =
      action === 'APPROVE'
        ? 'APPROVED'
        : action === 'REJECT'
          ? 'REJECTED'
          : 'CHANGES_REQUESTED';

    const nowIso = new Date().toISOString();
    const touchedCities = new Set<string>();

    for (const itemId of targets) {
      const ref = adminDb.collection('store_items').doc(itemId);
      const snap = await ref.get();
      if (!snap.exists) continue;
      const item = snap.data()!;
      const itemCityId = String(item.cityId || '').trim().toLowerCase();
      if (itemCityId) touchedCities.add(itemCityId);

      await ref.update({
        status: nextStatus,
        moderationNote: action === 'APPROVE' ? '' : note,
        moderatedByUid: identity.uid,
        moderatedByEmail: identity.email || '',
        moderatedAt: nowIso,
        updatedAt: nowIso,
      });

      await adminDb.collection('admin_audit_logs').doc().set({
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        module: 'product_moderation',
        action,
        targetId: itemId,
        note,
        createdAt: nowIso,
      });

      await pushUserNotification({
        uid: String(item.ownerUid || item.storeId || ''),
        title:
          nextStatus === 'APPROVED'
            ? `Product approved: ${item.name?.en || itemId}`
            : `Product review update: ${item.name?.en || itemId}`,
        message:
          note ||
          (nextStatus === 'APPROVED'
            ? 'Your product listing is approved and ready for your live store.'
            : `Listing status updated to ${nextStatus.replace(/_/g, ' ')}.`),
        category: 'product_moderation',
        referenceId: itemId,
        actionHref: '/en/vendor/dashboard',
      });
    }

    const touchedStores = Array.from(
      new Set(
        targets
          .map((id) => (id.includes('_') ? id.slice(0, id.indexOf('_')) : ''))
          .filter(Boolean)
      )
    );
    await Promise.all([
      ...touchedStores.slice(0, 15).map((sid) => syncStoreProductStats(sid)),
      ...Array.from(touchedCities).map((cid) => markCityCatalogSummaryDirty(cid)),
    ]);

    revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.STORES,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...Array.from(touchedCities).map(cityCatalogTag),
    ]);

    try {
      for (const c of touchedCities) revalidatePath(`/api/v1/catalog/${c}`);
    } catch {
      // ignore
    }

    return NextResponse.json({ ok: true, updatedCount: targets.length, nextStatus });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/moderation PATCH] error:', error);
    return NextResponse.json({ error: 'Could not moderate product listings.' }, { status: 500 });
  }
}

/**
 * New Seller SKU Review & Master Catalogue Synchronization (Transaction-Safe & Idempotent)
 */
export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateProducts',
      'Only Product Moderation Admin, Approver, or Super Admin can review and sync SKUs.'
    );

    const body = (await req.json()) as {
      submissionId?: string;
      action?: 'MATCH_EXISTING' | 'APPROVE_NEW_MASTER' | 'REQUEST_CHANGES' | 'REJECT';
      masterItemId?: string;
      moderationNote?: string;
      canonicalNameEn?: string;
      canonicalNameKn?: string;
      brand?: string;
      categoryId?: string;
    };

    const submissionId = typeof body.submissionId === 'string' ? body.submissionId.trim() : '';
    const action = body.action;
    if (!submissionId || submissionId.includes('/') || !action) {
      return NextResponse.json({ error: 'Provide a valid SKU submission and action.' }, { status: 400 });
    }

    const note = typeof body.moderationNote === 'string' ? body.moderationNote.trim().slice(0, 400) : '';
    if ((action === 'REJECT' || action === 'REQUEST_CHANGES') && !note) {
      return NextResponse.json({ error: 'Please include feedback for the seller.' }, { status: 400 });
    }

    const settings = await getPlatformSettings();
    const subRef = adminDb.collection('seller_sku_submissions').doc(submissionId);
    const nowIso = new Date().toISOString();

    const result = await adminDb.runTransaction(async (tx) => {
      const subSnap = await tx.get(subRef);
      if (!subSnap.exists) {
        throw new ApiAuthenticationError('SKU submission not found.', 404, 'NOT_FOUND');
      }
      const sub = subSnap.data()!;
      const currentSubStatus = String(sub.status || 'PENDING_REVIEW');
      if (currentSubStatus !== 'PENDING_REVIEW') {
        const isIdempotentMatch =
          action === 'MATCH_EXISTING' &&
          currentSubStatus === 'MATCHED_EXISTING' &&
          String(sub.matchedMasterItemId || '') === String(body.masterItemId || '').trim();
        const isIdempotentApprove =
          action === 'APPROVE_NEW_MASTER' && currentSubStatus === 'APPROVED_NEW_MASTER';
        if (isIdempotentMatch || isIdempotentApprove) {
          return {
            idempotent: true as const,
            status: currentSubStatus,
            masterItemId: String(sub.matchedMasterItemId || ''),
            systemSku: String(sub.canonicalSystemSku || ''),
            storeId: String(sub.storeId || ''),
            ownerUid: String(sub.ownerUid || ''),
            cityId: String(sub.cityId || '').trim().toLowerCase(),
            title: '',
            message: '',
          };
        }
        throw new ApiAuthenticationError(
          `This SKU submission was already reviewed (${currentSubStatus.replace(/_/g, ' ')}) by ${String(sub.reviewedByEmail || 'another admin')}.`,
          409,
          'CONFLICT_SKU_ALREADY_REVIEWED'
        );
      }

      const storeItemRef = adminDb.collection('store_items').doc(String(sub.storeItemId || submissionId));
      const storeItemSnap = await tx.get(storeItemRef);

      if (action === 'MATCH_EXISTING') {
        const targetMasterId = typeof body.masterItemId === 'string' ? body.masterItemId.trim() : '';
        if (!targetMasterId || targetMasterId.includes('/')) {
          throw new ApiAuthenticationError('Choose an existing Master SKU to match.', 400, 'MASTER_REQUIRED');
        }
        const masterRef = adminDb.collection('master_items').doc(targetMasterId);
        const masterSnap = await tx.get(masterRef);
        if (!masterSnap.exists) {
          throw new ApiAuthenticationError('Selected Master SKU does not exist.', 404, 'MASTER_NOT_FOUND');
        }
        const master = masterSnap.data()!;
        const resolvedImg = resolveServerProductImage(targetMasterId, String(master.imageUrl || ''), 'medium');

        tx.update(subRef, {
          status: 'MATCHED_EXISTING',
          matchedMasterItemId: targetMasterId,
          reviewedByUid: identity.uid,
          reviewedByEmail: identity.email || '',
          reviewedAt: nowIso,
          updatedAt: nowIso,
        });

        // Synchronize canonical identity without overwriting seller sellingPrice or stockQty
        if (storeItemSnap.exists) {
          tx.update(storeItemRef, {
            masterItemId: targetMasterId,
            name: master.name || sub.name,
            categoryId: master.categoryId || sub.categoryId,
            unit: master.unit || master.packSize || sub.unit,
            brand: master.brand || sub.brand || '',
            imageUrl: resolvedImg,
            status: 'APPROVED',
            skuSyncStatus: 'MATCHED_TO_MASTER',
            moderationNote: '',
            updatedAt: nowIso,
          });
        }

        tx.set(adminDb.collection('sku_sync_audit_logs').doc(), {
          submissionId,
          action: 'MATCH_EXISTING',
          storeId: sub.storeId,
          ownerUid: sub.ownerUid,
          masterItemId: targetMasterId,
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          createdAt: nowIso,
        });

        return {
          status: 'MATCHED_EXISTING',
          masterItemId: targetMasterId,
          storeId: String(sub.storeId || storeItemSnap.get('storeId') || ''),
          ownerUid: String(sub.ownerUid || ''),
          cityId: String(storeItemSnap.get('cityId') || sub.cityId || '').trim().toLowerCase(),
          title: settings.notificationTemplates.skuMatchedTitle,
          message: `"${sub.name?.en}" was matched to Master SKU "${master.name?.en || targetMasterId}" without changing your price or stock.`,
        };
      }

      if (action === 'APPROVE_NEW_MASTER') {
        const canonEn = (body.canonicalNameEn || sub.name?.en || '').trim().slice(0, 120);
        const canonKn = (body.canonicalNameKn || sub.name?.kn || canonEn).trim().slice(0, 120);
        const canonCat = (body.categoryId || sub.categoryId || 'groceries-kirana').trim();
        const canonBrand = (body.brand || sub.brand || '').trim();
        const unit = String(sub.unit || '1 unit').trim();

        const baseSlug = `${canonEn}-${unit}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
          .slice(0, 68);
        const canonicalId = baseSlug || `sku-${submissionId.slice(-8)}`;
        const masterRef = adminDb.collection('master_items').doc(canonicalId);
        const existingMaster = await tx.get(masterRef);
        const finalMasterId = existingMaster.exists
          ? `${canonicalId}-${Date.now().toString(36).slice(-4)}`
          : canonicalId;
        const finalMasterRef = existingMaster.exists
          ? adminDb.collection('master_items').doc(finalMasterId)
          : masterRef;

        const systemSku = `HYLO-SKU-${finalMasterId.slice(0, 8).toUpperCase()}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
        const primaryImg =
          (Array.isArray(sub.images) && sub.images[0]) || '/assets/placeholders/products/default-product.svg';

        tx.set(finalMasterRef, {
          systemSku,
          name: { en: canonEn, kn: canonKn },
          unit,
          packSize: unit,
          brand: canonBrand,
          categoryId: canonCat,
          subcategory: sub.subcategory || '',
          description: sub.description || '',
          barcode: sub.barcode || '',
          attributes: sub.attributes || {},
          imageUrl: primaryImg,
          images: Array.isArray(sub.images) && sub.images.length > 0 ? sub.images : [primaryImg],
          searchTokens: [canonEn, canonKn, canonBrand, canonCat, unit, sub.barcode || '']
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean),
          suggestedMrp: Number(sub.mrp || 0),
          suggestedSellingPrice: Number(sub.sellingPrice || 0),
          source: 'seller-sync',
          createdFromSellerUid: String(sub.ownerUid || ''),
          isActive: true,
          updatedAt: nowIso,
          createdAt: nowIso,
        });

        tx.update(subRef, {
          status: 'APPROVED_NEW_MASTER',
          matchedMasterItemId: finalMasterId,
          canonicalSystemSku: systemSku,
          reviewedByUid: identity.uid,
          reviewedByEmail: identity.email || '',
          reviewedAt: nowIso,
          updatedAt: nowIso,
        });

        if (storeItemSnap.exists) {
          tx.update(storeItemRef, {
            masterItemId: finalMasterId,
            name: { en: canonEn, kn: canonKn },
            categoryId: canonCat,
            brand: canonBrand,
            status: 'APPROVED',
            skuSyncStatus: 'APPROVED_AS_MASTER',
            moderationNote: '',
            updatedAt: nowIso,
          });
        }

        tx.set(adminDb.collection('sku_sync_audit_logs').doc(), {
          submissionId,
          action: 'APPROVE_NEW_MASTER',
          storeId: sub.storeId,
          ownerUid: sub.ownerUid,
          masterItemId: finalMasterId,
          systemSku,
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          createdAt: nowIso,
        });

        return {
          status: 'APPROVED_NEW_MASTER',
          masterItemId: finalMasterId,
          systemSku,
          storeId: String(sub.storeId || storeItemSnap.get('storeId') || ''),
          ownerUid: String(sub.ownerUid || ''),
          cityId: String(storeItemSnap.get('cityId') || sub.cityId || '').trim().toLowerCase(),
          title: settings.notificationTemplates.skuApprovedTitle,
          message: `"${canonEn}" (${systemSku}) is now approved and synchronized with the Master Catalogue.`,
        };
      }

      const failStatus = action === 'REJECT' ? 'REJECTED' : 'CHANGES_REQUESTED';
      tx.update(subRef, {
        status: failStatus,
        moderationNote: note,
        reviewedByUid: identity.uid,
        reviewedByEmail: identity.email || '',
        reviewedAt: nowIso,
        updatedAt: nowIso,
      });

      if (storeItemSnap.exists) {
        tx.update(storeItemRef, {
          status: failStatus,
          skuSyncStatus: failStatus,
          moderationNote: note,
          updatedAt: nowIso,
        });
      }

      tx.set(adminDb.collection('sku_sync_audit_logs').doc(), {
        submissionId,
        action: failStatus,
        storeId: sub.storeId,
        ownerUid: sub.ownerUid,
        note,
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        createdAt: nowIso,
      });

      return {
        status: failStatus,
        storeId: String(sub.storeId || storeItemSnap.get('storeId') || ''),
        ownerUid: String(sub.ownerUid || ''),
        cityId: String(storeItemSnap.get('cityId') || sub.cityId || '').trim().toLowerCase(),
        title: `SKU review update: ${sub.name?.en || submissionId}`,
        message: note,
      };
    });

    if (!('idempotent' in result && result.idempotent)) {
      await pushUserNotification({
        uid: result.ownerUid,
        title: result.title,
        message: result.message,
        category: 'sku_sync',
        referenceId: submissionId,
        actionHref: '/en/vendor/dashboard',
      });
    }

    await Promise.all([
      syncStoreProductStats(String(result.storeId || '')).catch(() => undefined),
      markCityCatalogSummaryDirty(result.cityId),
      recomputeGlobalCategoryCounts().catch(() => undefined),
    ]);

    revalidateCacheTags([
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.STORES,
      CACHE_TAGS.MASTER_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      cityCatalogTag(result.cityId),
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);

    try {
      revalidatePath(`/api/v1/catalog/${result.cityId}`);
    } catch {
      // ignore
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/moderation POST] error:', error);
    return NextResponse.json({ error: 'Could not synchronize SKU.' }, { status: 500 });
  }
}
