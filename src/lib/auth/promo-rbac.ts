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

export interface AdminModulePermissions {
  canApproveStores: boolean;
  canModerateProducts: boolean;
  canManageMasterCatalog: boolean;
  canManageSettings: boolean;
  canManageUsers: boolean;
  canSeedTestData: boolean;
  canRestoreTrash: boolean;
  canPermanentDeleteTrash: boolean;
}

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
  // Any user inside the Admin Console without a restricted sub-role defaults to super_admin
  if (!role || role === 'admin' || role === 'super_admin') return 'super_admin';
  return 'super_admin';
}

export function getAdminModulePermissions(subRole: AdminSubRole): AdminModulePermissions {
  switch (subRole) {
    case 'super_admin':
      return {
        canApproveStores: true,
        canModerateProducts: true,
        canManageMasterCatalog: true,
        canManageSettings: true,
        canManageUsers: true,
        canSeedTestData: true,
        canRestoreTrash: true,
        canPermanentDeleteTrash: true,
      };
    case 'store_ops_admin':
      return {
        canApproveStores: true,
        canModerateProducts: false,
        canManageMasterCatalog: false,
        canManageSettings: false,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: true,
        canPermanentDeleteTrash: false,
      };
    case 'moderation_admin':
    case 'approver':
      return {
        canApproveStores: subRole === 'approver',
        canModerateProducts: true,
        canManageMasterCatalog: false,
        canManageSettings: false,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: subRole === 'approver',
        canPermanentDeleteTrash: false,
      };
    case 'catalog_admin':
    case 'content_editor':
      return {
        canApproveStores: false,
        canModerateProducts: false,
        canManageMasterCatalog: true,
        canManageSettings: false,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: true,
        canPermanentDeleteTrash: false,
      };
    case 'settings_admin':
      return {
        canApproveStores: false,
        canModerateProducts: false,
        canManageMasterCatalog: false,
        canManageSettings: true,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: false,
        canPermanentDeleteTrash: false,
      };
    case 'marketing_admin':
    case 'analyst':
    default:
      return {
        canApproveStores: false,
        canModerateProducts: false,
        canManageMasterCatalog: false,
        canManageSettings: false,
        canManageUsers: false,
        canSeedTestData: false,
        canRestoreTrash: false,
        canPermanentDeleteTrash: false,
      };
  }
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
