import type { AdminSubRole, OfferAudience } from '@/types/promotional-offers';

export interface PromoPermissions {
  canViewOffers: boolean;
  canViewAnalytics: boolean;
  canExportCsv: boolean;
  canViewAuditLog: boolean;
  canCreateCustomerOffer: boolean;
  canEditCustomerOffer: boolean;
  canCreateStoreOwnerOffer: boolean;
  canEditStoreOwnerOffer: boolean;
  canEditCreativeAndCopyOnly: boolean;
  canEditScheduleAndTargeting: boolean;
  canSubmitForApproval: boolean;
  canApproveAndPublish: boolean;
  canPauseOrResume: boolean;
  canArchive: boolean;
}

export const ADMIN_ROLE_LABELS: Record<AdminSubRole, string> = {
  super_admin: 'Super Admin',
  marketing_admin: 'Marketing Admin',
  store_ops_admin: 'Store Ops Admin',
  moderation_admin: 'Product Moderation Admin',
  catalog_admin: 'Master Catalog Admin',
  settings_admin: 'Platform Settings Admin',
  content_editor: 'Content Editor',
  approver: 'Approver',
  analyst: 'Analyst (Read-Only)',
};

export type AdminStatus = 'active' | 'suspended';

export interface AdminModulePermissions {
  canApproveStores: boolean;
  canReviewPayments: boolean;
  canManageSettings: boolean;
  canManageMasterCatalog: boolean;
  canModerateProducts: boolean;
  canModerateTownHub: boolean;
  canManageFitness: boolean;
  canManageTickets: boolean;
  canManageUsers: boolean;
  canSeedTestData: boolean;
  canRestoreTrash: boolean;
  canPermanentDeleteTrash: boolean;
}

export const ADMIN_PERMISSION_KEYS: readonly (keyof AdminModulePermissions)[] = [
  'canApproveStores',
  'canReviewPayments',
  'canManageSettings',
  'canManageMasterCatalog',
  'canModerateProducts',
  'canModerateTownHub',
  'canManageFitness',
  'canManageTickets',
  'canManageUsers',
] as const;

export const ALL_FALSE_ADMIN_PERMISSIONS: AdminModulePermissions = {
  canApproveStores: false,
  canReviewPayments: false,
  canManageSettings: false,
  canManageMasterCatalog: false,
  canModerateProducts: false,
  canModerateTownHub: false,
  canManageFitness: false,
  canManageTickets: false,
  canManageUsers: false,
  canSeedTestData: false,
  canRestoreTrash: false,
  canPermanentDeleteTrash: false,
};

export const ADMIN_ROLE_TEMPLATE_OPTIONS: readonly AdminSubRole[] = [
  'super_admin',
  'settings_admin',
  'store_ops_admin',
  'catalog_admin',
  'moderation_admin',
  'marketing_admin',
  'analyst',
] as const;

export function resolveAdminSubRole(
  role?: string | null,
  adminRole?: string | null
): AdminSubRole {
  const valid: AdminSubRole[] = [
    'super_admin',
    'marketing_admin',
    'store_ops_admin',
    'moderation_admin',
    'catalog_admin',
    'settings_admin',
    'content_editor',
    'approver',
    'analyst',
  ];
  if (adminRole && valid.includes(adminRole as AdminSubRole)) {
    return adminRole as AdminSubRole;
  }
  // Fail closed: unknown or omitted admin sub-roles default to least privilege.
  if (role === 'admin' || role === 'super_admin') return 'analyst';
  return 'analyst';
}

export function getAdminModulePermissions(subRole: AdminSubRole): AdminModulePermissions {
  switch (subRole) {
    case 'super_admin':
      return {
        canApproveStores: true,
        canReviewPayments: true,
        canManageSettings: true,
        canManageMasterCatalog: true,
        canModerateProducts: true,
        canModerateTownHub: true,
        canManageFitness: true,
        canManageTickets: true,
        canManageUsers: true,
        canSeedTestData: true,
        canRestoreTrash: true,
        canPermanentDeleteTrash: true,
      };
    case 'store_ops_admin':
      return {
        canApproveStores: true,
        canReviewPayments: true,
        canManageSettings: false,
        canManageMasterCatalog: false,
        canModerateProducts: false,
        canModerateTownHub: true,
        canManageFitness: true,
        canManageTickets: true,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: true,
        canPermanentDeleteTrash: false,
      };
    case 'moderation_admin':
    case 'approver':
      return {
        canApproveStores: subRole === 'approver',
        canReviewPayments: subRole === 'approver',
        canManageSettings: false,
        canManageMasterCatalog: false,
        canModerateProducts: true,
        canModerateTownHub: true,
        canManageFitness: false,
        canManageTickets: subRole === 'approver',
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: subRole === 'approver',
        canPermanentDeleteTrash: false,
      };
    case 'catalog_admin':
    case 'content_editor':
      return {
        canApproveStores: false,
        canReviewPayments: false,
        canManageSettings: false,
        canManageMasterCatalog: true,
        canModerateProducts: false,
        canModerateTownHub: false,
        canManageFitness: false,
        canManageTickets: false,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: true,
        canPermanentDeleteTrash: false,
      };
    case 'settings_admin':
      return {
        canApproveStores: false,
        canReviewPayments: true,
        canManageSettings: true,
        canManageMasterCatalog: false,
        canModerateProducts: false,
        canModerateTownHub: false,
        canManageFitness: false,
        canManageTickets: true,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: false,
        canPermanentDeleteTrash: false,
      };
    case 'marketing_admin':
    case 'analyst':
    default:
      return { ...ALL_FALSE_ADMIN_PERMISSIONS };
  }
}

const OVERRIDABLE_PERMISSION_KEYS = new Set<keyof AdminModulePermissions>([
  'canApproveStores',
  'canReviewPayments',
  'canManageSettings',
  'canManageMasterCatalog',
  'canModerateProducts',
  'canModerateTownHub',
  'canManageFitness',
  'canManageTickets',
  'canSeedTestData',
  'canRestoreTrash',
  'canPermanentDeleteTrash',
]);

export function sanitizePermissionOverrides(
  raw: unknown
): Partial<AdminModulePermissions> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const cleaned: Partial<AdminModulePermissions> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      OVERRIDABLE_PERMISSION_KEYS.has(key as keyof AdminModulePermissions) &&
      typeof value === 'boolean'
    ) {
      cleaned[key as keyof AdminModulePermissions] = value;
    }
  }
  return cleaned;
}

export function resolveAdminPermissions(
  subRole: AdminSubRole,
  overrides?: Partial<Record<keyof AdminModulePermissions, unknown>> | null
): AdminModulePermissions {
  const base = getAdminModulePermissions(subRole);
  const safeOverrides = sanitizePermissionOverrides(overrides);
  const merged: AdminModulePermissions = {
    ...base,
    ...safeOverrides,
    // Strictly locked: only super_admin may ever manage admin users & permissions.
    canManageUsers: subRole === 'super_admin',
  };
  return merged;
}

const TOWN_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

export function normalizeAssignedTownIds(raw: unknown): string[] | 'all' {
  if (raw === 'all' || raw === undefined || raw === null) return 'all';
  if (!Array.isArray(raw)) return 'all';
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const slug = item.trim().toLowerCase();
    if (TOWN_SLUG_RE.test(slug)) unique.add(slug);
    if (unique.size >= 25) break;
  }
  return unique.size > 0 ? Array.from(unique) : 'all';
}

export function normalizeAdminStatus(raw: unknown): AdminStatus {
  return raw === 'suspended' ? 'suspended' : 'active';
}

export function evaluateAdminChangeGuard(input: {
  actorUid: string;
  targetUid: string;
  currentSubRole: AdminSubRole;
  nextSubRole: AdminSubRole | null;
  currentStatus: AdminStatus;
  nextStatus: AdminStatus;
  activeSuperAdminCount: number;
}): { allowed: true } | { allowed: false; code: 'SELF_LOCKOUT' | 'LAST_SUPER_ADMIN'; message: string } {
  const isDemotingSuperAdmin =
    input.currentSubRole === 'super_admin' && input.nextSubRole !== 'super_admin';
  const isSuspending = input.nextStatus === 'suspended';

  if (input.actorUid === input.targetUid && (isDemotingSuperAdmin || isSuspending)) {
    return {
      allowed: false,
      code: 'SELF_LOCKOUT',
      message: 'You cannot demote, suspend, or remove user-management access from your own account.',
    };
  }

  if (
    input.currentSubRole === 'super_admin' &&
    input.currentStatus === 'active' &&
    (isDemotingSuperAdmin || isSuspending) &&
    input.activeSuperAdminCount <= 1
  ) {
    return {
      allowed: false,
      code: 'LAST_SUPER_ADMIN',
      message: 'At least one active Super Admin account must remain.',
    };
  }

  return { allowed: true };
}

export function getPromoPermissions(subRole: AdminSubRole): PromoPermissions {
  switch (subRole) {
    case 'super_admin':
      return {
        canViewOffers: true,
        canViewAnalytics: true,
        canExportCsv: true,
        canViewAuditLog: true,
        canCreateCustomerOffer: true,
        canEditCustomerOffer: true,
        canCreateStoreOwnerOffer: true,
        canEditStoreOwnerOffer: true,
        canEditCreativeAndCopyOnly: false,
        canEditScheduleAndTargeting: true,
        canSubmitForApproval: true,
        canApproveAndPublish: true,
        canPauseOrResume: true,
        canArchive: true,
      };

    case 'marketing_admin':
      return {
        canViewOffers: true,
        canViewAnalytics: true,
        canExportCsv: true,
        canViewAuditLog: true,
        canCreateCustomerOffer: true,
        canEditCustomerOffer: true,
        canCreateStoreOwnerOffer: false,
        canEditStoreOwnerOffer: false,
        canEditCreativeAndCopyOnly: false,
        canEditScheduleAndTargeting: true,
        canSubmitForApproval: true,
        canApproveAndPublish: false,
        canPauseOrResume: false,
        canArchive: false,
      };

    case 'store_ops_admin':
      return {
        canViewOffers: true,
        canViewAnalytics: true,
        canExportCsv: true,
        canViewAuditLog: true,
        canCreateCustomerOffer: false,
        canEditCustomerOffer: false,
        canCreateStoreOwnerOffer: true,
        canEditStoreOwnerOffer: true,
        canEditCreativeAndCopyOnly: false,
        canEditScheduleAndTargeting: true,
        canSubmitForApproval: true,
        canApproveAndPublish: false,
        canPauseOrResume: false,
        canArchive: false,
      };

    case 'content_editor':
      return {
        canViewOffers: true,
        canViewAnalytics: false,
        canExportCsv: false,
        canViewAuditLog: false,
        canCreateCustomerOffer: false,
        canEditCustomerOffer: true,
        canCreateStoreOwnerOffer: false,
        canEditStoreOwnerOffer: true,
        canEditCreativeAndCopyOnly: true,
        canEditScheduleAndTargeting: false,
        canSubmitForApproval: true,
        canApproveAndPublish: false,
        canPauseOrResume: false,
        canArchive: false,
      };

    case 'approver':
      return {
        canViewOffers: true,
        canViewAnalytics: true,
        canExportCsv: true,
        canViewAuditLog: true,
        canCreateCustomerOffer: false,
        canEditCustomerOffer: false,
        canCreateStoreOwnerOffer: false,
        canEditStoreOwnerOffer: false,
        canEditCreativeAndCopyOnly: false,
        canEditScheduleAndTargeting: false,
        canSubmitForApproval: false,
        canApproveAndPublish: true,
        canPauseOrResume: true,
        canArchive: false,
      };

    case 'moderation_admin':
    case 'catalog_admin':
    case 'settings_admin':
    case 'analyst':
    default:
      return {
        canViewOffers: true,
        canViewAnalytics: true,
        canExportCsv: true,
        canViewAuditLog: true,
        canCreateCustomerOffer: false,
        canEditCustomerOffer: false,
        canCreateStoreOwnerOffer: false,
        canEditStoreOwnerOffer: false,
        canEditCreativeAndCopyOnly: false,
        canEditScheduleAndTargeting: false,
        canSubmitForApproval: false,
        canApproveAndPublish: false,
        canPauseOrResume: false,
        canArchive: false,
      };
  }
}

export function canEditAudience(subRole: AdminSubRole, audience: OfferAudience): boolean {
  const perms = getPromoPermissions(subRole);
  if (audience === 'customer') return perms.canEditCustomerOffer;
  if (audience === 'store_owner') return perms.canEditStoreOwnerOffer;
  return perms.canEditCustomerOffer && perms.canEditStoreOwnerOffer;
}

export function canCreateAudience(subRole: AdminSubRole, audience: OfferAudience): boolean {
  const perms = getPromoPermissions(subRole);
  if (audience === 'customer') return perms.canCreateCustomerOffer;
  if (audience === 'store_owner') return perms.canCreateStoreOwnerOffer;
  return perms.canCreateCustomerOffer && perms.canCreateStoreOwnerOffer;
}
