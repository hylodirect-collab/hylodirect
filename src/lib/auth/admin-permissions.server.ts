import type { DecodedIdToken } from 'firebase-admin/auth';
import { ApiAuthenticationError } from '@/lib/api/auth';
import {
  getAdminModulePermissions,
  resolveAdminSubRole,
  type AdminModulePermissions,
} from '@/lib/auth/promo-rbac';
import { adminDb } from '@/lib/firebase/admin';
import type { AdminSubRole } from '@/types/promotional-offers';

export async function getCallerAdminPermissions(identity: DecodedIdToken): Promise<{
  subRole: AdminSubRole;
  permissions: AdminModulePermissions;
}> {
  const claimAdminRole =
    typeof identity.adminRole === 'string' && identity.adminRole.trim()
      ? identity.adminRole.trim()
      : null;

  let dbAdminRole: string | null = claimAdminRole;
  if (!dbAdminRole) {
    const profile = await adminDb.collection('users').doc(identity.uid).get();
    const raw = profile.exists ? profile.get('adminRole') : null;
    if (typeof raw === 'string' && raw.trim()) {
      dbAdminRole = raw.trim();
    }
  }

  const subRole = resolveAdminSubRole('admin', dbAdminRole);
  return {
    subRole,
    permissions: getAdminModulePermissions(subRole),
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
