import { adminDb } from '@/lib/firebase/admin';
import { hashIp, logServerEvent } from '@/lib/observability/logger.server';

export type VerificationAuditEvent =
  | 'OTP_SENT'
  | 'OTP_VERIFIED'
  | 'OTP_FAILED'
  | 'GSTIN_VERIFIED'
  | 'GSTIN_FAILED'
  | 'GSTIN_ASSIST_LOOKUP'
  | 'PAN_VERIFIED'
  | 'PAN_FAILED'
  | 'ONBOARDING_SAVED'
  | 'ONBOARDING_COMPLETED'
  | 'DUPLICATE_TAX_BLOCKED'
  | 'PHONE_LINKED'
  | 'PHONE_LINK_CONFLICT'
  | 'PHONE_ACCOUNT_UNIFIED';

export async function recordVerificationAudit(entry: {
  uid?: string | null;
  event: VerificationAuditEvent;
  outcome: 'SUCCESS' | 'BLOCKED' | 'FAILED' | 'PENDING_REVIEW';
  maskedSubject?: string;
  source?: string;
  ip?: string;
  details?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  try {
    await adminDb.collection('verification_audit_logs').add({
      uid: entry.uid || null,
      event: entry.event,
      outcome: entry.outcome,
      maskedSubject: entry.maskedSubject || null,
      source: entry.source || 'server',
      ipHash: entry.ip ? hashIp(entry.ip) : null,
      details: entry.details || {},
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    logServerEvent('error', 'verification.audit.write_failed', {
      auditEvent: entry.event,
      error: err instanceof Error ? err.message : 'write_failed',
    });
  }
}
