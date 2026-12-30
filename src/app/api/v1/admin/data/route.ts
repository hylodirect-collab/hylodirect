import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import type { UserRole } from '@/types/domain';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions, requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import type { AdminModulePermissions } from '@/lib/auth/promo-rbac';
import {
  evaluateAdminChangeGuard,
  normalizeAdminStatus,
  resolveAdminSubRole,
} from '@/lib/auth/promo-rbac';
import { normalizeUserRoles, pickPrimaryRole, sanitizeRoleArray, sortRoles } from '@/lib/auth/rbac';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { evictUserSessionsFromCache } from '@/lib/api/auth';
import {
  CACHE_TAGS,
  clampPageSize,
  getCachedCategories,
  getCachedCategoryCounts,
  getCachedCities,
  getCachedMasterItemCount,
  queryCollectionCursorPage,
  revalidateCacheTags,
} from '@/lib/cache/firestore-cache.server';
import { markCityCatalogSummaryDirty } from '@/lib/cache/catalog-summaries.server';
import { autoTranslateToKannada } from '@/lib/i18n/autoTranslateKn';
import { bumpPublicConfigVersion } from '@/lib/platform/settings.server';
import { softDeleteEntity } from '@/lib/trash/soft-delete.server';
import { findInlineBase64ImagePath, INLINE_BASE64_IMAGE_ERROR } from '@/lib/media/image-guard';

const RESOURCE_FIELDS: Record<string, Set<string>> = {
  cities: new Set(['name', 'pincodes', 'systemDeliveryFee', 'autoCancelMinutes', 'isActive', 'isSeeded', 'seededAt', 'updatedAt']),
  stores: new Set(['isApproved', 'isActive', 'approvedAt', 'updatedAt']),
  users: new Set(['name', 'phone', 'role', 'roles', 'adminRole', 'isFlagged', 'flagReason', 'updatedAt']),
  master_items: new Set([
    'systemSku', 'brand', 'subcategory', 'description', 'barcode', 'attributes', 'images',
    'name', 'nameEn', 'nameKn', 'packSize', 'unit', 'comparisonQuery', 'variantGroupId', 'variantLabel',
    'mrp', 'price', 'categoryId', 'imageUrl', 'imagePublicId', 'imageSource', 'thumbnailUrl', 'detailImageUrl',
    'searchTokens', 'isActive', 'suggestedMrp', 'suggestedSellingPrice', 'mrpVerified', 'source', 'updatedAt', 'createdAt',
  ]),
  categories: new Set(['name', 'imageUrl', 'sortOrder', 'isActive', 'updatedAt']),
  subscription_plans: new Set([
    'nameEn', 'nameKn', 'priceInr', 'durationDays', 'maxItems',
    'searchBoostWeight', 'isActive', 'updatedAt',
  ]),
  referral_rules: new Set([
    'customerRewardInr', 'storeRewardInr', 'minOrderInr', 'isActive', 'updatedAt',
  ]),
};

const DELETABLE_RESOURCES = new Set(['stores', 'users', 'master_items', 'categories']);
const DELETE_VALUE_FIELDS = new Set(['variantGroupId', 'variantLabel']);
const USER_ROLES: UserRole[] = ['customer', 'vendor', 'runner', 'admin'];

function isValidDocumentId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 150 && !value.includes('/');
}

function getAllowedData(resource: string, value: unknown): Record<string, unknown> {
  const allowedFields = RESOURCE_FIELDS[resource];
  if (!allowedFields || typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiAuthenticationError('Invalid admin data request.', 400, 'INVALID_REQUEST');
  }
  const source = value as Record<string, unknown>;
  const unknownFields = Object.keys(source).filter((key) => !allowedFields.has(key));
  if (unknownFields.length > 0) {
    throw new ApiAuthenticationError('The request contains unsupported fields.', 400, 'INVALID_FIELDS');
  }
  if (resource === 'users' && source.role !== undefined && !USER_ROLES.includes(source.role as UserRole)) {
    throw new ApiAuthenticationError('Invalid user role.', 400, 'INVALID_ROLE');
  }
  if (resource === 'users' && source.roles !== undefined) {
    const cleanedRoles = sanitizeRoleArray(source.roles);
    if (!Array.isArray(source.roles) || cleanedRoles.length === 0 || cleanedRoles.length !== source.roles.length) {
      throw new ApiAuthenticationError('Provide a valid non-empty list of roles.', 400, 'INVALID_ROLE');
    }
  }

  const base64Hit = findInlineBase64ImagePath(source);
  if (base64Hit) {
    throw new ApiAuthenticationError(
      `${INLINE_BASE64_IMAGE_ERROR} (field: ${base64Hit})`,
      400,
      'INLINE_BASE64_NOT_ALLOWED'
    );
  }

  const data: Record<string, unknown> = {};
  for (const [key, fieldValue] of Object.entries(source)) {
    if (resource === 'master_items' && key === 'barcode') {
      data[key] = typeof fieldValue === 'string' ? fieldValue.replace(/\D/g, '').trim().slice(0, 40) : '';
      continue;
    }
    data[key] =
      fieldValue === null && DELETE_VALUE_FIELDS.has(key)
        ? FieldValue.delete()
        : fieldValue;
  }
  return data;
}

function permissionForAdminDataResource(resource: string): keyof AdminModulePermissions {
  if (resource === 'master_items' || resource === 'categories') {
    return 'canManageMasterCatalog';
  }
  if (resource === 'cities' || resource === 'subscription_plans') {
    return 'canManageSettings';
  }
  if (resource === 'stores') {
    return 'canApproveStores';
  }
  return 'canManageUsers';
}

async function requireAdmin(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireAdminRole(identity);
  return identity;
}

function errorResponse(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[admin/data] Request failed:', error);
  return NextResponse.json({ error: 'Could not complete the admin request.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireAdmin(req);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    const resource = req.nextUrl.searchParams.get('resource') || '';
    if (!RESOURCE_FIELDS[resource] && !['referrals', 'ledger_entries'].includes(resource)) {
      return NextResponse.json({ error: 'Unsupported admin resource.' }, { status: 400 });
    }
    if (['referrals', 'ledger_entries'].includes(resource)) {
      if (!permissions.canManageSettings && !permissions.canApproveStores && !permissions.canManageUsers) {
        throw new ApiAuthenticationError(
          `Your admin role (${subRole}) does not have permission to view ${resource}.`,
          403,
          'ADMIN_PERMISSION_DENIED'
        );
      }
    } else if (
      !permissions.canManageMasterCatalog &&
      !permissions.canModerateProducts &&
      !permissions.canApproveStores &&
      !permissions.canManageSettings
    ) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) does not have permission to view ${resource}.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const includeDeleted = req.nextUrl.searchParams.get('includeDeleted') === '1';
    const withCounts = req.nextUrl.searchParams.get('withCounts') === '1';
    const countOnly = req.nextUrl.searchParams.get('countOnly') === '1';
    const categoryIdFilter = req.nextUrl.searchParams.get('categoryId')?.trim() || '';
    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;
    const pageSize = clampPageSize(req.nextUrl.searchParams.get('limit'), 50, 20, 50);

    if (countOnly) {
      const count =
        resource === 'master_items'
          ? await getCachedMasterItemCount()
          : Number((await adminDb.collection(resource).count().get()).data().count || 0);
      return NextResponse.json({ count, hasAny: count > 0 });
    }

    if (resource === 'categories') {
      const categories = await getCachedCategories(includeDeleted);
      if (withCounts) {
        const counts = await getCachedCategoryCounts();
        return NextResponse.json({
          items: categories.map((cat) => {
            const c = counts[String(cat.id)] || { masterCount: 0, storeItemCount: 0 };
            return {
              ...cat,
              masterCount: c.masterCount,
              storeItemCount: c.storeItemCount,
              linkedCount: c.masterCount + c.storeItemCount,
            };
          }),
          nextCursor: null,
          hasMore: false,
          truncated: false,
        });
      }
      return NextResponse.json({
        items: categories,
        nextCursor: null,
        hasMore: false,
        truncated: false,
      });
    }

    if (resource === 'cities' && !cursor) {
      const cities = await getCachedCities();
      return NextResponse.json({
        items: cities.filter((c) => includeDeleted || c.isDeleted !== true),
        nextCursor: null,
        hasMore: false,
        truncated: false,
      });
    }

    let baseQuery: FirebaseFirestore.Query = adminDb.collection(resource);
    let useDocumentIdOrder = true;
    if (resource === 'master_items' && categoryIdFilter && categoryIdFilter !== 'all') {
      baseQuery = baseQuery.where('categoryId', '==', categoryIdFilter);
      useDocumentIdOrder = false;
    }

    const page = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
      collectionName: resource,
      baseQuery,
      pageSize,
      cursor,
      useDocumentIdOrder,
    });
    const rawItems = page.items.filter((item) => includeDeleted || item.isDeleted !== true);

    return NextResponse.json({
      items: rawItems,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
      truncated: page.hasMore,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireAdmin(req);
    const body = (await req.json()) as { resource?: unknown; data?: unknown };
    const resource = typeof body.resource === 'string' ? body.resource : '';
    if (resource !== 'master_items') {
      return NextResponse.json({ error: 'This resource cannot be created with this operation.' }, { status: 400 });
    }
    await requireAdminModulePermission(
      identity,
      'canManageMasterCatalog',
      'You need Master Catalog Admin or Super Admin permission to create master SKUs.'
    );
    const data = getAllowedData(resource, body.data);
    const ref = await adminDb.collection(resource).add(data);
    revalidateCacheTags([CACHE_TAGS.MASTER_ITEMS, CACHE_TAGS.CITY_CATALOG, CACHE_TAGS.ADMIN_OVERVIEW]);
    return NextResponse.json({ id: ref.id }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireAdmin(req);
    const body = (await req.json()) as {
      resource?: unknown;
      id?: unknown;
      data?: unknown;
    };
    const resource = typeof body.resource === 'string' ? body.resource : '';
    await requireAdminModulePermission(
      identity,
      permissionForAdminDataResource(resource),
      `You do not have permission to edit ${resource || 'this resource'}.`
    );
    if (!isValidDocumentId(body.id)) {
      return NextResponse.json({ error: 'A valid document ID is required.' }, { status: 400 });
    }
    const data = getAllowedData(resource, body.data);
    if (resource === 'categories' && data.name && typeof data.name === 'object') {
      const nameObj = data.name as { en?: unknown; kn?: unknown };
      const en = typeof nameObj.en === 'string' ? nameObj.en.trim() : '';
      const kn = typeof nameObj.kn === 'string' ? nameObj.kn.trim() : '';
      if (en && (!kn || kn === en)) {
        data.name = { en, kn: await autoTranslateToKannada(en) };
      }
    }
    await adminDb.collection(resource).doc(body.id).set({ ...data, isDeleted: false }, { merge: true });
    await markCityCatalogSummaryDirty();
    revalidateCacheTags([
      resource,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...(resource === 'cities' ? [CACHE_TAGS.CITIES] : []),
    ]);
    if (resource === 'cities' || resource === 'categories' || resource === 'master_items') {
      await bumpPublicConfigVersion(`admin_upsert_${resource}`, identity.email || '');
    }
    return NextResponse.json({ ok: true, id: body.id });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const body = (await req.json()) as {
      resource?: unknown;
      id?: unknown;
      data?: unknown;
    };
    const resource = typeof body.resource === 'string' ? body.resource : '';
    await requireAdminModulePermission(
      admin,
      permissionForAdminDataResource(resource),
      `You do not have permission to update ${resource || 'this resource'}.`
    );
    if (!isValidDocumentId(body.id)) {
      return NextResponse.json({ error: 'A valid document ID is required.' }, { status: 400 });
    }
    const data = getAllowedData(resource, body.data);
    const ref = adminDb.collection(resource).doc(body.id);
    const existing = await ref.get();
    if (!existing.exists) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });

    if (resource === 'users' && (data.role !== undefined || data.roles !== undefined || data.adminRole !== undefined)) {
      const prevRoles = normalizeUserRoles({
        role: existing.get('role'),
        roles: existing.get('roles'),
        adminRole: existing.get('adminRole'),
      });
      const prevAdminRole = String(existing.get('adminRole') || '');
      const prevAdminStatus = normalizeAdminStatus(existing.get('adminStatus'));
      const currentSubRole = resolveAdminSubRole('admin', prevAdminRole || null);
      const requestedRoles =
        data.roles !== undefined
          ? sortRoles(sanitizeRoleArray(data.roles))
          : data.role !== undefined
            ? sortRoles([data.role as UserRole])
            : prevRoles;

      const resolvedAdminSub = requestedRoles.includes('admin')
        ? resolveAdminSubRole('admin', typeof data.adminRole === 'string' ? data.adminRole : prevAdminRole || null)
        : undefined;

      const caller = await getCallerAdminPermissions(admin);
      if (prevAdminRole === 'super_admin' && body.id !== admin.uid && caller.subRole !== 'super_admin') {
        return NextResponse.json({ error: 'Sub-Admins cannot modify Super Admin accounts.' }, { status: 403 });
      }

      if (prevRoles.includes('admin')) {
        let activeSuperAdminCount = 2;
        if (currentSubRole === 'super_admin' && prevAdminStatus === 'active' && resolvedAdminSub !== 'super_admin') {
          const adminsSnap = await adminDb
            .collection('users')
            .where('role', '==', 'admin')
            .limit(50)
            .get();
          activeSuperAdminCount = adminsSnap.docs.filter((doc) => {
            if (doc.get('isDeleted') === true) return false;
            const r = resolveAdminSubRole(
              'admin',
              typeof doc.get('adminRole') === 'string' ? doc.get('adminRole') : null
            );
            return r === 'super_admin' && normalizeAdminStatus(doc.get('adminStatus')) === 'active';
          }).length;
        }
        const guard = evaluateAdminChangeGuard({
          actorUid: admin.uid,
          targetUid: body.id,
          currentSubRole,
          nextSubRole: resolvedAdminSub ?? null,
          currentStatus: prevAdminStatus,
          nextStatus: prevAdminStatus,
          activeSuperAdminCount,
        });
        if (!guard.allowed) {
          return NextResponse.json({ error: guard.message, code: guard.code }, { status: 409 });
        }
      }

      const nextPrimaryRole = pickPrimaryRole(requestedRoles);
      data.roles = requestedRoles;
      data.role = nextPrimaryRole;
      if (resolvedAdminSub) {
        data.adminRole = resolvedAdminSub;
      }

      const target = await adminAuth.getUser(body.id);
      const approvalStatus = requestedRoles.includes('admin')
        ? 'APPROVED'
        : String(existing.get('approvalStatus') || (nextPrimaryRole === 'vendor' ? 'PENDING_APPROVAL' : 'APPROVED'));
      const currentPermVersion =
        typeof existing.get('permVersion') === 'number' && Number.isFinite(existing.get('permVersion'))
          ? Math.max(0, Math.floor(existing.get('permVersion')))
          : 0;
      const nextPermVersion = currentPermVersion + 1;
      data.permVersion = nextPermVersion;

      await adminAuth.setCustomUserClaims(body.id, {
        ...target.customClaims,
        role: nextPrimaryRole,
        roles: requestedRoles,
        isAdmin: requestedRoles.includes('admin') && prevAdminStatus === 'active',
        adminRole: resolvedAdminSub ?? null,
        permVersion: nextPermVersion,
        approvalStatus,
      });
      await adminAuth.revokeRefreshTokens(body.id);
      evictUserSessionsFromCache(body.id);
      const sessions = await adminDb.collection('auth_sessions').where('uid', '==', body.id).limit(50).get();
      const batch = adminDb.batch();
      sessions.docs.forEach((session) => batch.delete(session.ref));
      batch.set(adminDb.collection('admin_role_audit_logs').doc(), {
        actorUid: admin.uid,
        actorEmail: admin.email || '',
        targetUid: body.id,
        targetEmail: String(existing.get('email') || ''),
        previousRoles: prevRoles,
        nextRoles: requestedRoles,
        createdAt: new Date().toISOString(),
      });
      await batch.commit();
    }

    await ref.update(data);
    await markCityCatalogSummaryDirty();
    revalidateCacheTags([
      resource,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...(resource === 'cities' ? [CACHE_TAGS.CITIES] : []),
    ]);
    if (resource === 'cities' || resource === 'categories' || resource === 'master_items' || resource === 'stores') {
      await bumpPublicConfigVersion(`admin_patch_${resource}`, admin.email || '');
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const resource = req.nextUrl.searchParams.get('resource') || '';
    const id = req.nextUrl.searchParams.get('id') || '';
    await requireAdminModulePermission(
      admin,
      resource === 'master_items' || resource === 'categories' ? 'canManageMasterCatalog' : 'canManageUsers',
      `You do not have permission to delete ${resource || 'this resource'}.`
    );
    if (!DELETABLE_RESOURCES.has(resource) || !isValidDocumentId(id)) {
      return NextResponse.json({ error: 'This admin resource cannot be deleted.' }, { status: 400 });
    }
    const ref = adminDb.collection(resource).doc(id);
    const existing = await ref.get();
    if (!existing.exists) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
    if (resource === 'users') {
      if (id === admin.uid || existing.get('role') === 'admin') {
        return NextResponse.json({ error: 'Admin accounts cannot be deleted here.' }, { status: 409 });
      }
      await adminAuth.revokeRefreshTokens(id).catch(() => undefined);
      await adminAuth.deleteUser(id).catch((authErr: { code?: string }) => {
        if (authErr?.code !== 'auth/user-not-found') throw authErr;
      });
      evictUserSessionsFromCache(id);
      const sessions = await adminDb.collection('auth_sessions').where('uid', '==', id).limit(50).get();
      const batch = adminDb.batch();
      sessions.docs.forEach((session) => batch.delete(session.ref));
      batch.delete(ref);
      await batch.commit();
      revalidateCacheTags([CACHE_TAGS.ADMIN_OVERVIEW]);
      return NextResponse.json({ ok: true });
    }
    if (resource === 'categories' || resource === 'master_items' || resource === 'stores') {
      const reason = req.nextUrl.searchParams.get('reason') || '';
      const result = await softDeleteEntity({
        collectionName: resource,
        entityId: id,
        actorUid: admin.uid,
        actorEmail: admin.email || '',
        reason: reason || `Soft-deleted ${resource}/${id} via Admin Console`,
      });
      revalidateCacheTags([resource, CACHE_TAGS.CITY_CATALOG, CACHE_TAGS.ADMIN_OVERVIEW]);
      return NextResponse.json({ ok: true, softDeleted: true, ...result });
    }

    await ref.delete();
    await markCityCatalogSummaryDirty();
    revalidateCacheTags([resource, CACHE_TAGS.CITY_CATALOG, CACHE_TAGS.ADMIN_OVERVIEW]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
