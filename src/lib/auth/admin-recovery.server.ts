import { createHash, timingSafeEqual } from 'node:crypto';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminDb } from '@/lib/firebase/admin';

export const ADMIN_RECOVERY_DOC_PATH = 'admin_recovery';

export interface AdminRecoveryConfig {
  secondaryRecoveryEmail: string;
  secondaryEmailVerified: boolean;
  secondaryRecoveryPhone: string;
  allowBreakGlassRecovery: boolean;
  updatedAt?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  lastRecoveryClaimedAt?: string;
  lastRecoveryClaimedByUid?: string;
}

export const DEFAULT_ADMIN_RECOVERY_CONFIG: AdminRecoveryConfig = {
  secondaryRecoveryEmail: '',
  secondaryEmailVerified: false,
  secondaryRecoveryPhone: '',
  allowBreakGlassRecovery: true,
};

function sha256Digest(val: string): Buffer {
  return createHash('sha256').update(val.trim().toLowerCase(), 'utf8').digest();
}

export function timingSafeEqualNormalized(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (!cleanA || !cleanB) return false;
  return timingSafeEqual(sha256Digest(cleanA), sha256Digest(cleanB));
}

export async function getAdminRecoveryConfig(): Promise<AdminRecoveryConfig> {
  const snap = await adminDb
    .collection('platform_settings')
    .doc(ADMIN_RECOVERY_DOC_PATH)
    .get();
  if (!snap.exists) return DEFAULT_ADMIN_RECOVERY_CONFIG;
  const data = snap.data() || {};
  return {
    secondaryRecoveryEmail:
      typeof data.secondaryRecoveryEmail === 'string'
        ? data.secondaryRecoveryEmail.trim().toLowerCase()
        : '',
    secondaryEmailVerified: Boolean(data.secondaryEmailVerified),
    secondaryRecoveryPhone:
      typeof data.secondaryRecoveryPhone === 'string' ? data.secondaryRecoveryPhone.trim() : '',
    allowBreakGlassRecovery:
      typeof data.allowBreakGlassRecovery === 'boolean' ? data.allowBreakGlassRecovery : true,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
    updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : undefined,
    updatedByEmail: typeof data.updatedByEmail === 'string' ? data.updatedByEmail : undefined,
    lastRecoveryClaimedAt:
      typeof data.lastRecoveryClaimedAt === 'string' ? data.lastRecoveryClaimedAt : undefined,
    lastRecoveryClaimedByUid:
      typeof data.lastRecoveryClaimedByUid === 'string' ? data.lastRecoveryClaimedByUid : undefined,
  };
}

export type BreakGlassMatchMethod =
  | 'env_bootstrap_uid'
  | 'env_recovery_email'
  | 'firestore_secondary_email';

export async function evaluateBreakGlassIdentity(decoded: DecodedIdToken): Promise<{
  authorized: boolean;
  method?: BreakGlassMatchMethod;
  reason?: string;
}> {
  if (decoded.email_verified !== true) {
    return { authorized: false, reason: 'EMAIL_NOT_VERIFIED' };
  }

  const bootstrapUid = (process.env.BOOTSTRAP_ADMIN_UID || '').trim();
  if (bootstrapUid && timingSafeEqualNormalized(decoded.uid, bootstrapUid)) {
    return { authorized: true, method: 'env_bootstrap_uid' };
  }

  const callerEmail = (decoded.email || '').trim().toLowerCase();
  if (!callerEmail) {
    return { authorized: false, reason: 'EMAIL_MISSING' };
  }

  const envRecoveryEmail = (process.env.ADMIN_RECOVERY_EMAIL || '').trim().toLowerCase();
  if (envRecoveryEmail && timingSafeEqualNormalized(callerEmail, envRecoveryEmail)) {
    return { authorized: true, method: 'env_recovery_email' };
  }

  const config = await getAdminRecoveryConfig();
  if (
    config.allowBreakGlassRecovery &&
    config.secondaryEmailVerified &&
    config.secondaryRecoveryEmail &&
    timingSafeEqualNormalized(callerEmail, config.secondaryRecoveryEmail)
  ) {
    return { authorized: true, method: 'firestore_secondary_email' };
  }

  return { authorized: false, reason: 'NOT_AUTHORIZED' };
}
