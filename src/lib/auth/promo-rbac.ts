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
  content_editor: 'Content Editor',
  approver: 'Approver',
  analyst: 'Analyst',
};

export function resolveAdminSubRole(
  role?: string | null,
  adminRole?: string | null
): AdminSubRole {
  const valid: AdminSubRole[] = [
    'super_admin',
    'marketing_admin',
    'store_ops_admin',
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
