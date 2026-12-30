'use client';

import type { ClaimedLeadPrefill } from '@/types/seller-lead';

const CLAIMED_LEAD_STORAGE_KEY = 'hylodirect_claimed_lead_v1';
const CLAIMED_LEAD_TOKEN_STORAGE_KEY = 'hylodirect_claimed_lead_token_v1';

export interface StoredLeadClaimToken {
  leadId: string;
  placeId: string;
  exp: number;
  sig: string;
}

export function saveClaimedLeadPrefill(prefill: ClaimedLeadPrefill): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(CLAIMED_LEAD_STORAGE_KEY, JSON.stringify(prefill));
  } catch {
    // ignore storage errors
  }
}

export function getClaimedLeadPrefill(): ClaimedLeadPrefill | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CLAIMED_LEAD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ClaimedLeadPrefill>;
    if (typeof parsed?.leadId !== 'string' || !parsed.leadId) return null;
    return parsed as ClaimedLeadPrefill;
  } catch {
    return null;
  }
}

export function saveClaimedLeadToken(token: StoredLeadClaimToken): void {
  if (typeof window === 'undefined') return;
  if (
    typeof token.leadId !== 'string' ||
    !token.leadId.trim() ||
    !Number.isFinite(token.exp) ||
    typeof token.sig !== 'string' ||
    !token.sig.trim()
  ) {
    return;
  }
  try {
    const payload: StoredLeadClaimToken = {
      leadId: token.leadId.trim(),
      placeId: typeof token.placeId === 'string' ? token.placeId.trim() : '',
      exp: token.exp,
      sig: token.sig.trim(),
    };
    window.sessionStorage.setItem(CLAIMED_LEAD_TOKEN_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function getClaimedLeadToken(expectedLeadId?: string): StoredLeadClaimToken | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CLAIMED_LEAD_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLeadClaimToken>;
    if (
      typeof parsed?.leadId !== 'string' ||
      !parsed.leadId.trim() ||
      !Number.isFinite(Number(parsed.exp)) ||
      typeof parsed?.sig !== 'string' ||
      !parsed.sig.trim()
    ) {
      return null;
    }
    if (expectedLeadId && parsed.leadId.trim() !== expectedLeadId.trim()) {
      return null;
    }
    return {
      leadId: parsed.leadId.trim(),
      placeId: typeof parsed.placeId === 'string' ? parsed.placeId.trim() : '',
      exp: Number(parsed.exp),
      sig: parsed.sig.trim(),
    };
  } catch {
    return null;
  }
}

export function clearClaimedLeadToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CLAIMED_LEAD_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function clearClaimedLeadPrefill(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CLAIMED_LEAD_STORAGE_KEY);
  } catch {
    // ignore
  }
  clearClaimedLeadToken();
}
