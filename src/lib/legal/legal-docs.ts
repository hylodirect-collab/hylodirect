import generatedBundle from '@/lib/legal/generated-legal.json';

export type LegalDocSlug =
  | 'privacy-policy'
  | 'terms-of-service'
  | 'account-deletion'
  | 'merchant-onboarding-terms';

export interface LegalCompanyConfig {
  companyName: string;
  productName: string;
  websiteUrl: string;
  websiteHost: string;
  directorAndGrievanceOfficer: string;
  grievanceDesignation: string;
  registeredAddress: string;
  supportEmail: string;
  grievancePhone: string;
  grievanceResponseTime: string;
  accountDeletionSla: string;
  jurisdiction: string;
  governingLaw: string;
  policyEffectiveDate: string;
  commissionLabel: string;
  launchOffer: string;
  plansSummary: string;
  plans: Array<{ id: string; name: string; price: string }>;
}

export interface LegalDocumentRecord {
  slug: LegalDocSlug;
  route: string;
  titleEn: string;
  titleKn: string;
  effectiveDate: string;
  markdown: string;
}

interface GeneratedLegalBundle {
  isProductionReady: boolean;
  unresolvedPlaceholders: string[];
  company: LegalCompanyConfig;
  documents: Record<LegalDocSlug, LegalDocumentRecord>;
}

const bundle = generatedBundle as GeneratedLegalBundle;

export const COMPANY_CONFIG: LegalCompanyConfig = bundle.company;
export const IS_LEGAL_PRODUCTION_READY: boolean = bundle.isProductionReady;

export function getLegalDocument(slug: LegalDocSlug): LegalDocumentRecord {
  return bundle.documents[slug];
}

export function getPublicSupportEmail(): string {
  return bundle.company.supportEmail || 'support@hylodirect.in';
}
