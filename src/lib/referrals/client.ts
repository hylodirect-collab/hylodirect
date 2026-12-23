'use client';

const PENDING_REF_STORAGE_KEY = 'hylodirect_pending_ref';

export function sanitizeReferralCode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{6,32}$/.test(trimmed)) return null;
  return trimmed;
}

export function captureReferralCodeFromQuery(rawRef: string | null | undefined): string | null {
  const code = sanitizeReferralCode(rawRef);
  if (!code || typeof window === 'undefined') return code;
  try {
    window.sessionStorage.setItem(PENDING_REF_STORAGE_KEY, code);
  } catch {
    // ignore storage errors
  }
  return code;
}

export function getPendingReferralCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sanitizeReferralCode(window.sessionStorage.getItem(PENDING_REF_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearPendingReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_REF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function registerPendingReferralIfPresent(idToken?: string): Promise<void> {
  const code = getPendingReferralCode();
  if (!code) return;

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const res = await fetch('/api/v1/referrals/register', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({ referralCode: code }),
    });
    if (res.ok) {
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        skipped?: string;
        reason?: string;
      } | null;
      if (payload?.ok || payload?.reason === 'SELF_REFERRAL_BLOCKED') {
        clearPendingReferralCode();
      }
    } else if (res.status >= 400 && res.status < 500 && res.status !== 401) {
      clearPendingReferralCode();
    }
  } catch {
    // Keep code in sessionStorage if offline/transient network issue
  }
}
