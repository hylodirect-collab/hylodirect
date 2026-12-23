'use client';

import type { ClaimedLeadPrefill } from '@/types/seller-lead';

const CLAIMED_LEAD_STORAGE_KEY = 'hylodirect_claimed_lead_v1';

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

export function clearClaimedLeadPrefill(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CLAIMED_LEAD_STORAGE_KEY);
  } catch {
    // ignore
  }
}
