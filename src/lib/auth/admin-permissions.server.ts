import type { DecodedIdToken } from 'firebase-admin/auth';
import { ApiAuthenticationError } from '@/lib/api/auth';
import {
  normalizeAdminStatus,
  normalizeAssignedTownIds,
  resolveAdminPermissions,
  resolveAdminSubRole,
  sanitizePermissionOverrides,
  type AdminModulePermissions,
  type AdminStatus,
} from '@/lib/auth/promo-rbac';
import { normalizeUserRoles } from '@/lib/auth/rbac';
import { adminDb } from '@/lib/firebase/admin';
import type { AdminSubRole } from '@/types/promotional-offers';

export interface CallerAdminContext {
  subRole: AdminSubRole;
  permissions: AdminModulePermissions;
  permissionOverrides: Partial<AdminModulePermissions>;
  assignedTownIds: string[] | 'all';
  adminStatus: AdminStatus;
  permVersion: number;
}

/**
 * Resolves live admin permissions from Firestore (`users/{uid}`) on every request
 * so role downgrades, permission overrides, and suspensions take effect immediately
 * even before the caller's Firebase Auth ID token expires.
 */
export async function getCallerAdminPermissions(
  identity: DecodedIdToken
): Promise<CallerAdminContext> {
  const claimAdminRole =
    typeof identity.adminRole === 'string' && identity.adminRole.trim()
      ? identity.adminRole.trim()
      : null;

  const profile = await adminDb.collection('users').doc(identity.uid).get();

  let dbAdminRole: string | null = claimAdminRole;
  let permissionOverrides: Partial<AdminModulePermissions> = {};
  let assignedTownIds: string[] | 'all' = 'all';
  let adminStatus: AdminStatus = 'active';
  let permVersion = typeof identity.permVersion === 'number' ? identity.permVersion : 0;

  if (profile.exists) {
    const data = profile.data() || {};

    adminStatus = normalizeAdminStatus(data.adminStatus);
    if (adminStatus === 'suspended') {
      throw new ApiAuthenticationError(
        'Your admin account has been suspended.',
        403,
        'ADMIN_SUSPENDED'
      );
    }

    // Respect live role revocation in Firestore even if the ID token still carries admin claim.
    if (data.role !== undefined || data.roles !== undefined) {
      const liveRoles = normalizeUserRoles({
        role: data.role,
        roles: data.roles,
        adminRole: data.adminRole,
      });
      if (!liveRoles.includes('admin')) {
        throw new ApiAuthenticationError(
          'Your admin access has been revoked.',
          403,
          'ADMIN_REVOKED'
        );
      }
    }

    const rawAdminRole = data.adminRole;
    if (typeof rawAdminRole === 'string' && rawAdminRole.trim()) {
      // Firestore always takes precedence over potentially stale custom claims.
      dbAdminRole = rawAdminRole.trim();
    } else if (data.role === 'admin' && data.adminRole === null) {
      dbAdminRole = null;
    }

    permissionOverrides = sanitizePermissionOverrides(data.permissionOverrides);
    assignedTownIds = normalizeAssignedTownIds(data.assignedTownIds);

    const dbPermVersion =
      typeof data.permVersion === 'number' && Number.isFinite(data.permVersion)
        ? Math.max(0, Math.floor(data.permVersion))
        : 0;
    if (dbPermVersion > permVersion) {
      permVersion = dbPermVersion;
    }
  }

  const subRole = resolveAdminSubRole('admin', dbAdminRole);
  const permissions = resolveAdminPermissions(subRole, permissionOverrides);

  return {
    subRole,
    permissions,
    permissionOverrides,
    assignedTownIds,
    adminStatus,
    permVersion,
  };
}

export async function requireAdminModulePermission(
  identity: DecodedIdToken,
  permissionKey: keyof AdminModulePermissions,
  deniedMessage?: string
): Promise<AdminSubRole> {
  const { subRole, permissions } = await getCallerAdminPermissions(identity);
  if (!permissions[permissionKey]) {
    throw new ApiAuthenticationError(
      deniedMessage || `Your admin role (${subRole}) does not have permission for this action.`,
      403,
      'ADMIN_PERMISSION_DENIED'
    );
  }
  return subRole;
}
