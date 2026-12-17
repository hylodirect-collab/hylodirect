import type { ExperienceAccess, UserRole } from '@/types/domain';

export const VALID_USER_ROLES: readonly UserRole[] = [
  'customer',
  'vendor',
  'runner',
  'admin',
];

export const EXPERIENCE_LABELS: Record<
  keyof ExperienceAccess,
  { en: string; kn: string }
> = {
  customer: { en: 'Customer Storefront', kn: 'ಗ್ರಾಹಕ ಮಾರುಕಟ್ಟೆ' },
  storeOwner: { en: 'Store Owner Console', kn: 'ಅಂಗಡಿ ಮಾಲೀಕರ ಕನ್ಸೋಲ್' },
  admin: { en: 'Admin Dashboard', kn: 'ಅಡ್ಮಿನ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' },
};

export function sanitizeRoleArray(input: unknown): UserRole[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<UserRole>();
  for (const item of input) {
    if (typeof item === 'string' && (VALID_USER_ROLES as readonly string[]).includes(item)) {
      seen.add(item as UserRole);
    }
  }
  return Array.from(seen);
}

/**
 * Resolves the canonical set of roles from explicit arrays first,
 * falling back gracefully for legacy single-role documents/claims.
 */
export function normalizeUserRoles(input: {
  role?: unknown;
  roles?: unknown;
  claimRole?: unknown;
  claimRoles?: unknown;
  adminRole?: unknown;
  hasStore?: boolean;
}): UserRole[] {
  const explicitDbRoles = sanitizeRoleArray(input.roles);
  const explicitClaimRoles = sanitizeRoleArray(input.claimRoles);

  if (explicitDbRoles.length > 0) {
    return sortRoles(explicitDbRoles);
  }
  if (explicitClaimRoles.length > 0) {
    return sortRoles(explicitClaimRoles);
  }

  const resolved = new Set<UserRole>();
  const primaryCandidate =
    typeof input.role === 'string' && (VALID_USER_ROLES as readonly string[]).includes(input.role)
      ? (input.role as UserRole)
      : typeof input.claimRole === 'string' &&
          (VALID_USER_ROLES as readonly string[]).includes(input.claimRole)
        ? (input.claimRole as UserRole)
        : null;

  if (primaryCandidate) {
    resolved.add(primaryCandidate);
  }
  if (
    typeof input.claimRole === 'string' &&
    input.claimRole === 'admin'
  ) {
    resolved.add('admin');
  }
  if (typeof input.adminRole === 'string' && input.adminRole.trim().length > 0) {
    resolved.add('admin');
  }

  // Legacy vendor upgrades included customer shopping access.
  if (primaryCandidate === 'vendor') {
    resolved.add('customer');
  }
  if (input.hasStore && primaryCandidate !== 'admin') {
    resolved.add('vendor');
  }

  if (resolved.size === 0) {
    resolved.add('customer');
  }

  return sortRoles(Array.from(resolved));
}

const ROLE_PRIORITY: Record<UserRole, number> = {
  admin: 0,
  vendor: 1,
  runner: 2,
  customer: 3,
};

export function sortRoles(roles: UserRole[]): UserRole[] {
  return [...new Set(roles)].sort((a, b) => ROLE_PRIORITY[a] - ROLE_PRIORITY[b]);
}

export function pickPrimaryRole(roles: UserRole[]): UserRole {
  const sorted = sortRoles(roles);
  return sorted[0] || 'customer';
}

export function resolveExperienceAccess(roles: readonly UserRole[]): ExperienceAccess {
  return {
    customer: roles.includes('customer'),
    storeOwner: roles.includes('vendor'),
    admin: roles.includes('admin'),
  };
}

export function rolesEqual(a: readonly UserRole[], b: readonly UserRole[]): boolean {
  const left = sortRoles([...a]);
  const right = sortRoles([...b]);
  if (left.length !== right.length) return false;
  return left.every((val, idx) => val === right[idx]);
}
