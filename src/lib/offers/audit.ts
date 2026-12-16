import { addDoc, collection } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase/client';
import type { AdminSubRole, AuditAction, OfferAuditLog } from '@/types/promotional-offers';
import { stripUndefined } from './clean-firestore';

export async function recordOfferAudit(params: {
  offerId: string;
  campaignName: string;
  action: AuditAction;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminSubRole;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}): Promise<void> {
  const entry: Omit<OfferAuditLog, 'id'> = stripUndefined({
    offerId: params.offerId,
    campaignName: params.campaignName,
    action: params.action,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    before: params.before ?? null,
    after: params.after ?? null,
    timestamp: new Date().toISOString(),
  });

  await addDoc(collection(clientDb, 'promotional_offer_audit_logs'), entry);
}
