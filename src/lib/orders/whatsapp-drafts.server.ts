import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { adminDb } from '@/lib/firebase/admin';

export const DRAFT_TOKEN_TTL_MS = 48 * 60 * 60 * 1000;

export type WhatsAppDraftStatus =
  | 'DRAFT_AWAITING_CONFIRM'
  | 'BUYER_CONFIRMED'
  | 'SELLER_ACCEPTED'
  | 'CANCELLED';

export interface WhatsAppDraftItem {
  storeItemId: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface WhatsAppDraftRecord {
  id: string;
  orderNumber: string;
  storeId: string;
  storeNameEn: string;
  storeNameKn: string;
  source: 'whatsapp_inbox';
  isDraft: true;
  status: WhatsAppDraftStatus;
  fulfillmentMode: 'SELF_PICKUP' | 'STORE_DELIVERY';
  customerLabel: string;
  items: WhatsAppDraftItem[];
  subtotal: number;
  grandTotal: number;
  confirmPath: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  buyerConfirmedAt?: string;
  sellerAcceptedAt?: string;
}

export function hashConfirmToken(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function generateConfirmToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(24).toString('base64url');
  return { rawToken, tokenHash: hashConfirmToken(rawToken) };
}

export function buildShortDraftNumber(): string {
  const num = randomBytes(2).readUInt16BE(0) % 9000 + 1000;
  return `WA-${num}`;
}

export function getTokenPointerRef(tokenHash: string) {
  return adminDb.collection('system_limits').doc(`wa_token_${tokenHash.slice(0, 32)}`);
}

export async function lookupDraftByToken(rawToken: string): Promise<{
  expired: boolean;
  draft: WhatsAppDraftRecord | null;
  docRef: FirebaseFirestore.DocumentReference | null;
}> {
  const clean = (rawToken || '').trim();
  if (!clean || clean.length < 16 || clean.length > 128) {
    return { expired: false, draft: null, docRef: null };
  }
  const tokenHash = hashConfirmToken(clean);
  const pointerSnap = await getTokenPointerRef(tokenHash).get();
  if (!pointerSnap.exists) {
    return { expired: false, draft: null, docRef: null };
  }
  const expiresAtIso = String(pointerSnap.get('expiresAt') || '');
  const expiresAtMs = Date.parse(expiresAtIso);
  if (Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now()) {
    return { expired: true, draft: null, docRef: null };
  }
  const orderId = String(pointerSnap.get('orderId') || '');
  if (!orderId) {
    return { expired: false, draft: null, docRef: null };
  }
  const docRef = adminDb.collection('orders').doc(orderId);
  const snap = await docRef.get();
  if (!snap.exists || snap.get('source') !== 'whatsapp_inbox') {
    return { expired: false, draft: null, docRef: null };
  }
  const data = snap.data() || {};
  return {
    expired: false,
    docRef,
    draft: {
      id: snap.id,
      orderNumber: String(data.orderNumber || snap.id.slice(-6).toUpperCase()),
      storeId: String(data.storeId || ''),
      storeNameEn: String(data.storeNameEn || ''),
      storeNameKn: String(data.storeNameKn || data.storeNameEn || ''),
      source: 'whatsapp_inbox',
      isDraft: true,
      status: (data.status as WhatsAppDraftStatus) || 'DRAFT_AWAITING_CONFIRM',
      fulfillmentMode: data.fulfillmentMode === 'STORE_DELIVERY' ? 'STORE_DELIVERY' : 'SELF_PICKUP',
      customerLabel: String(data.customerLabel || ''),
      items: Array.isArray(data.items) ? (data.items as WhatsAppDraftItem[]) : [],
      subtotal: Number(data.subtotal || 0),
      grandTotal: Number(data.grandTotal || 0),
      confirmPath: String(data.confirmPath || ''),
      createdAt: String(data.createdAt || ''),
      updatedAt: String(data.updatedAt || ''),
      expiresAt: String(data.expiresAt || expiresAtIso),
      ...(typeof data.buyerConfirmedAt === 'string'
        ? { buyerConfirmedAt: data.buyerConfirmedAt }
        : {}),
      ...(typeof data.sellerAcceptedAt === 'string'
        ? { sellerAcceptedAt: data.sellerAcceptedAt }
        : {}),
    },
  };
}
