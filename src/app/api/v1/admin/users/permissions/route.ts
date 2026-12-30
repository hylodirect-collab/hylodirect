import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  evictUserSessionsFromCache,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import {
  getCallerAdminPermissions,
  requireAdminModulePermission,
} from '@/lib/auth/admin-permissions.server';
import {
  ADMIN_ROLE_TEMPLATE_OPTIONS,
  evaluateAdminChangeGuard,
  normalizeAdminStatus,
  normalizeAssignedTownIds,
  resolveAdminPermissions,
  resolveAdminSubRole,
  sanitizePermissionOverrides,
  type AdminModulePermissions,
  type AdminStatus,
} from '@/lib/auth/promo-rbac';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { sanitizeSafeText } from '@/lib/store/theme-guardrails';
import type { AdminSubRole } from '@/types/promotional-offers';

export const dynamic = 'force-dynamic';

const VALID_ASSIGNABLE_ROLES = new Set<string>([
  ...ADMIN_ROLE_TEMPLATE_OPTIONS,
  'approver',
  'content_editor',
]);

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[admin/users/permissions] error:', error);
  return NextResponse.json(
    { error: 'Could not manage admin permissions.' },
    { status: 500 }
  );
}

function serializeAdminDoc(doc: FirebaseFirestore.DocumentSnapshot) {
  const d = doc.data() || {};
  const subRole = resolveAdminSubRole('admin', typeof d.adminRole === 'string' ? d.adminRole : null);
  const permissionOverrides = sanitizePermissionOverrides(d.permissionOverrides);
  const resolvedPermissions = resolveAdminPermissions(subRole, permissionOverrides);
  const assignedTownIds = normalizeAssignedTownIds(d.assignedTownIds);
  const adminStatus = normalizeAdminStatus(d.adminStatus);
  const permVersion =
    typeof d.permVersion === 'number' && Number.isFinite(d.permVersion)
      ? Math.max(0, Math.floor(d.permVersion))
      : 0;

  return {
    id: doc.id,
    name: String(d.name || d.displayName || ''),
    email: String(d.email || ''),
    phone: String(d.phone || ''),
    adminRole: subRole,
    permissionOverrides,
    resolvedPermissions,
    assignedTownIds,
    adminStatus,
    permVersion,
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
    createdAt: typeof d.createdAt === 'string' ? d.createdAt : '',
  };
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageUsers',
      'Only Super Admin can view and manage admin permissions.'
    );

    const includeAudit = req.nextUrl.searchParams.get('audit') === '1';

    const adminsSnap = await adminDb
      .collection('users')
      .where('role', '==', 'admin')
      .limit(50)
      .get();

    const admins = adminsSnap.docs
      .filter((doc) => doc.get('isDeleted') !== true)
      .map(serializeAdminDoc)
      .sort((a, b) => {
        if (a.adminRole === 'super_admin' && b.adminRole !== 'super_admin') return -1;
        if (b.adminRole === 'super_admin' && a.adminRole !== 'super_admin') return 1;
        return (a.name || a.email).localeCompare(b.name || b.email);
      });

    let auditLogs: Array<Record<string, unknown>> = [];
    if (includeAudit) {
      const auditSnap = await adminDb
        .collection('admin_audit_logs')
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      auditLogs = auditSnap.docs
        .map((doc) => ({ id: doc.id, ...doc.data() } as Record<string, unknown>))
        .filter(
          (row) =>
            row.action === 'ADMIN_PERMISSIONS_UPDATED' ||
            row.action === 'ADMIN_SESSIONS_REVOKED'
        )
        .slice(0, 20);
    }

    return NextResponse.json(
      {
        admins,
        auditLogs,
        actorUid: identity.uid,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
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
      'canManageUsers',
      'Only Super Admin can modify admin permissions.'
    );
    const caller = await getCallerAdminPermissions(identity);
    if (caller.subRole !== 'super_admin') {
      throw new ApiAuthenticationError(
        'Only Super Admin can modify admin permissions.',
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      targetUid?: unknown;
      action?: unknown;
      adminRole?: unknown;
      permissionOverrides?: unknown;
      assignedTownIds?: unknown;
      adminStatus?: unknown;
      note?: unknown;
    };

    const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim() : '';
    if (!targetUid || targetUid.includes('/') || targetUid.length > 128) {
      return NextResponse.json(
        { error: 'A valid targetUid is required.', code: 'INVALID_TARGET' },
        { status: 400 }
      );
    }

    const targetRef = adminDb.collection('users').doc(targetUid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) {
      return NextResponse.json(
        { error: 'Admin account not found.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const targetData = targetSnap.data() || {};
    const currentSubRole = resolveAdminSubRole(
      'admin',
      typeof targetData.adminRole === 'string' ? targetData.adminRole : null
    );
    const currentOverrides = sanitizePermissionOverrides(targetData.permissionOverrides);
    const currentPermissions = resolveAdminPermissions(currentSubRole, currentOverrides);
    const currentTowns = normalizeAssignedTownIds(targetData.assignedTownIds);
    const currentStatus = normalizeAdminStatus(targetData.adminStatus);
    const currentPermVersion =
      typeof targetData.permVersion === 'number' && Number.isFinite(targetData.permVersion)
        ? Math.max(0, Math.floor(targetData.permVersion))
        : 0;

    const note = sanitizeSafeText(body.note, 240);
    const nowIso = new Date().toISOString();

    if (body.action === 'revoke_sessions') {
      const nextPermVersion = currentPermVersion + 1;
      await adminAuth.revokeRefreshTokens(targetUid);
      evictUserSessionsFromCache(targetUid);

      const authUser = await adminAuth.getUser(targetUid).catch(() => null);
      if (authUser) {
        await adminAuth.setCustomUserClaims(targetUid, {
          ...authUser.customClaims,
          isAdmin: currentStatus === 'active',
          adminRole: currentSubRole,
          permVersion: nextPermVersion,
        });
      }

      const sessions = await adminDb
        .collection('auth_sessions')
        .where('uid', '==', targetUid)
        .limit(50)
        .get();
      const batch = adminDb.batch();
      sessions.docs.forEach((doc) => batch.delete(doc.ref));
      batch.update(targetRef, { permVersion: nextPermVersion, updatedAt: nowIso });
      batch.set(adminDb.collection('admin_audit_logs').doc(), {
        action: 'ADMIN_SESSIONS_REVOKED',
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        targetUid,
        targetEmail: String(targetData.email || ''),
        before: {
          adminRole: currentSubRole,
          adminStatus: currentStatus,
          permVersion: currentPermVersion,
        },
        after: {
          adminRole: currentSubRole,
          adminStatus: currentStatus,
          permVersion: nextPermVersion,
        },
        note: note || 'Manual session revocation',
        createdAt: nowIso,
      });
      await batch.commit();

      const updatedSnap = await targetRef.get();
      return NextResponse.json({
        admin: serializeAdminDoc(updatedSnap),
        revoked: true,
      });
    }

    const rawNextRole =
      typeof body.adminRole === 'string' && body.adminRole.trim()
        ? body.adminRole.trim()
        : currentSubRole;
    if (!VALID_ASSIGNABLE_ROLES.has(rawNextRole)) {
      return NextResponse.json(
        { error: 'Unsupported admin role template.', code: 'INVALID_ROLE' },
        { status: 400 }
      );
    }
    const nextSubRole = rawNextRole as AdminSubRole;
    const nextStatus: AdminStatus =
      body.adminStatus !== undefined ? normalizeAdminStatus(body.adminStatus) : currentStatus;
    const nextOverrides: Partial<AdminModulePermissions> =
      body.permissionOverrides !== undefined
        ? sanitizePermissionOverrides(body.permissionOverrides)
        : currentOverrides;
    const nextTowns =
      body.assignedTownIds !== undefined
        ? normalizeAssignedTownIds(body.assignedTownIds)
        : currentTowns;

    // Count active super_admins (bounded) when a super_admin would lose access or be suspended.
    let activeSuperAdminCount = 2;
    if (
      currentSubRole === 'super_admin' &&
      currentStatus === 'active' &&
      (nextSubRole !== 'super_admin' || nextStatus === 'suspended')
    ) {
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
        const s = normalizeAdminStatus(doc.get('adminStatus'));
        return r === 'super_admin' && s === 'active';
      }).length;
    }

    const guard = evaluateAdminChangeGuard({
      actorUid: identity.uid,
      targetUid,
      currentSubRole,
      nextSubRole,
      currentStatus,
      nextStatus,
      activeSuperAdminCount,
    });
    if (!guard.allowed) {
      return NextResponse.json(
        { error: guard.message, code: guard.code },
        { status: 409 }
      );
    }

    const nextPermissions = resolveAdminPermissions(nextSubRole, nextOverrides);
    const nextPermVersion = currentPermVersion + 1;

    const permissionReduced = Object.keys(currentPermissions).some((key) => {
      const k = key as keyof AdminModulePermissions;
      return currentPermissions[k] === true && nextPermissions[k] === false;
    });
    const shouldRevoke =
      nextStatus === 'suspended' ||
      (currentSubRole === 'super_admin' && nextSubRole !== 'super_admin') ||
      permissionReduced;

    const authUser = await adminAuth.getUser(targetUid).catch(() => null);
    if (authUser) {
      await adminAuth.setCustomUserClaims(targetUid, {
        ...authUser.customClaims,
        isAdmin: nextStatus === 'active',
        adminRole: nextSubRole,
        permVersion: nextPermVersion,
      });
    }

    const batch = adminDb.batch();
    if (shouldRevoke) {
      await adminAuth.revokeRefreshTokens(targetUid);
      evictUserSessionsFromCache(targetUid);
      const sessions = await adminDb
        .collection('auth_sessions')
        .where('uid', '==', targetUid)
        .limit(50)
        .get();
      sessions.docs.forEach((doc) => batch.delete(doc.ref));
    }

    batch.update(targetRef, {
      adminRole: nextSubRole,
      permissionOverrides: nextOverrides,
      assignedTownIds: nextTowns,
      adminStatus: nextStatus,
      permVersion: nextPermVersion,
      updatedAt: nowIso,
    });

    batch.set(adminDb.collection('admin_audit_logs').doc(), {
      action: 'ADMIN_PERMISSIONS_UPDATED',
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      targetUid,
      targetEmail: String(targetData.email || ''),
      before: {
        adminRole: currentSubRole,
        adminStatus: currentStatus,
        assignedTownIds: currentTowns,
        permissionOverrides: currentOverrides,
        permVersion: currentPermVersion,
      },
      after: {
        adminRole: nextSubRole,
        adminStatus: nextStatus,
        assignedTownIds: nextTowns,
        permissionOverrides: nextOverrides,
        permVersion: nextPermVersion,
      },
      note,
      revokedSessions: shouldRevoke,
      createdAt: nowIso,
    });

    await batch.commit();

    const updatedSnap = await targetRef.get();
    return NextResponse.json({
      admin: serializeAdminDoc(updatedSnap),
      revokedSessions: shouldRevoke,
    });
  } catch (error) {
    return failure(error);
  }
}
