import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import type { UserRole } from '@/types/domain';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { normalizeUserRoles, pickPrimaryRole, sanitizeRoleArray, sortRoles } from '@/lib/auth/rbac';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { bumpPublicConfigVersion } from '@/lib/platform/settings.server';
import { softDeleteEntity } from '@/lib/trash/soft-delete.server';

const RESOURCE_FIELDS: Record<string, Set<string>> = {
  cities: new Set(['name', 'pincodes', 'systemDeliveryFee', 'autoCancelMinutes', 'isActive', 'isSeeded', 'seededAt', 'updatedAt']),
  stores: new Set(['isApproved', 'isActive', 'approvedAt', 'updatedAt']),
  users: new Set(['name', 'phone', 'role', 'roles', 'adminRole', 'isFlagged', 'flagReason', 'updatedAt']),
  master_items: new Set([
    'systemSku', 'brand', 'subcategory', 'description', 'barcode', 'attributes', 'images',
    'name', 'nameEn', 'nameKn', 'packSize', 'unit', 'variantGroupId', 'variantLabel',
    'mrp', 'price', 'categoryId', 'imageUrl', 'searchTokens', 'isActive',
    'suggestedMrp', 'suggestedSellingPrice', 'source', 'updatedAt', 'createdAt',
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

  const data: Record<string, unknown> = {};
  for (const [key, fieldValue] of Object.entries(source)) {
    data[key] =
      fieldValue === null && DELETE_VALUE_FIELDS.has(key)
        ? FieldValue.delete()
        : fieldValue;
  }
  return data;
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
    await requireAdmin(req);
    const resource = req.nextUrl.searchParams.get('resource') || '';
    if (!RESOURCE_FIELDS[resource] && !['referrals', 'ledger_entries'].includes(resource)) {
      return NextResponse.json({ error: 'Unsupported admin resource.' }, { status: 400 });
    }

    const includeDeleted = req.nextUrl.searchParams.get('includeDeleted') === '1';
    const withCounts = req.nextUrl.searchParams.get('withCounts') === '1';
    const snapshot = await adminDb.collection(resource).limit(1000).get();
    const rawItems = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }) as Record<string, unknown>)
      .filter((item) => includeDeleted || item.isDeleted !== true);

    if (resource === 'categories' && withCounts) {
      const [mSnap, sSnap] = await Promise.all([
        adminDb.collection('master_items').get(),
        adminDb.collection('store_items').get(),
      ]);
      const counts = new Map<string, { masterCount: number; storeItemCount: number }>();
      for (const d of mSnap.docs) {
        if (d.get('isDeleted') === true) continue;
        const cid = String(d.get('categoryId') || '');
        const c = counts.get(cid) || { masterCount: 0, storeItemCount: 0 };
        c.masterCount++;
        counts.set(cid, c);
      }
      for (const d of sSnap.docs) {
        const cid = String(d.get('categoryId') || '');
        const c = counts.get(cid) || { masterCount: 0, storeItemCount: 0 };
        c.storeItemCount++;
        counts.set(cid, c);
      }
      return NextResponse.json({
        items: rawItems.map((cat) => {
          const c = counts.get(String(cat.id)) || { masterCount: 0, storeItemCount: 0 };
          return { ...cat, masterCount: c.masterCount, storeItemCount: c.storeItemCount, linkedCount: c.masterCount + c.storeItemCount };
        }),
        truncated: snapshot.size === 1000,
      });
    }

    return NextResponse.json({
      items: rawItems,
      truncated: snapshot.size === 1000,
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
      resource === 'master_items' || resource === 'categories' ? 'canManageMasterCatalog' : 'canManageUsers',
      `You do not have permission to edit ${resource || 'this resource'}.`
    );
    if (!isValidDocumentId(body.id)) {
      return NextResponse.json({ error: 'A valid document ID is required.' }, { status: 400 });
    }
    const data = getAllowedData(resource, body.data);
    await adminDb.collection(resource).doc(body.id).set({ ...data, isDeleted: false }, { merge: true });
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
      resource === 'master_items' || resource === 'categories' ? 'canManageMasterCatalog' : 'canManageUsers',
      `You do not have permission to update ${resource || 'this resource'}.`
    );
    if (!isValidDocumentId(body.id)) {
      return NextResponse.json({ error: 'A valid document ID is required.' }, { status: 400 });
    }
    const data = getAllowedData(resource, body.data);
    const ref = adminDb.collection(resource).doc(body.id);
    const existing = await ref.get();
    if (!existing.exists) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });

    if (resource === 'users' && (data.role !== undefined || data.roles !== undefined)) {
      const prevRoles = normalizeUserRoles({
        role: existing.get('role'),
        roles: existing.get('roles'),
        adminRole: existing.get('adminRole'),
      });
      const requestedRoles =
        data.roles !== undefined
          ? sortRoles(sanitizeRoleArray(data.roles))
          : sortRoles([data.role as UserRole]);

      if (body.id === admin.uid && !requestedRoles.includes('admin')) {
        return NextResponse.json({ error: 'You cannot remove your own admin access.' }, { status: 409 });
      }

      const nextPrimaryRole = pickPrimaryRole(requestedRoles);
      data.roles = requestedRoles;
      data.role = nextPrimaryRole;
      if (requestedRoles.includes('admin') && !existing.get('adminRole') && !data.adminRole) {
        data.adminRole = 'super_admin';
      }

      const target = await adminAuth.getUser(body.id);
      const approvalStatus = requestedRoles.includes('admin')
        ? 'APPROVED'
        : String(existing.get('approvalStatus') || (nextPrimaryRole === 'vendor' ? 'PENDING_APPROVAL' : 'APPROVED'));

      await adminAuth.setCustomUserClaims(body.id, {
        ...target.customClaims,
        role: nextPrimaryRole,
        roles: requestedRoles,
        approvalStatus,
      });
      await adminAuth.revokeRefreshTokens(body.id);
      const sessions = await adminDb.collection('auth_sessions').where('uid', '==', body.id).get();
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
      await adminAuth.revokeRefreshTokens(id);
      const sessions = await adminDb.collection('auth_sessions').where('uid', '==', id).get();
      const batch = adminDb.batch();
      sessions.docs.forEach((session) => batch.delete(session.ref));
      batch.delete(ref);
      await batch.commit();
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
      return NextResponse.json({ ok: true, softDeleted: true, ...result });
    }

    await ref.delete();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
