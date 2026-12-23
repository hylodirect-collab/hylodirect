import type { StoreVerticalId } from '@/lib/store/verticals';

export type SellerLeadStatus =
  | 'new'
  | 'contacted'
  | 'interested'
  | 'onboarding_started'
  | 'converted'
  | 'rejected';

export interface LeadOutreachEntry {
  at: string;
  channel: 'call' | 'whatsapp' | 'claim_link' | 'note' | 'system';
  actorUid: string;
  actorEmail?: string;
  note?: string;
}

export interface SellerLead {
  id: string;
  city: string;
  placeId: string;
  name: string;
  nameKnSuggested?: string;
  categoryRaw?: string;
  vertical: StoreVerticalId;
  phoneE164: string;
  address: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  googleMapsUrl?: string;
  website?: string;
  noWebsite: boolean;
  rating: number;
  reviewCount: number;
  isPriorityLead?: boolean;
  leadPriorityScore: number;
  leadStatus: SellerLeadStatus;
  optedOut: boolean;
  outreachHistory: LeadOutreachEntry[];
  assignedToEmail?: string;
  convertedStoreId?: string;
  claimTokenIssuedAt?: string;
  source?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClaimedLeadPrefill {
  leadId: string;
  placeId: string;
  city: string;
  name: string;
  nameKnSuggested?: string;
  phoneE164: string;
  address: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  googleMapsUrl?: string;
  vertical: StoreVerticalId;
  convertedStoreId?: string;
}
