import 'server-only';

import crypto from 'node:crypto';

function getClaimSecret(): string {
  const explicit = process.env.LEAD_CLAIM_SECRET?.trim();
  if (explicit) return explicit;
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (sessionSecret) return `hylo-lead-claim:${sessionSecret}`;
  const pk = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (pk) {
    return crypto.createHash('sha256').update(`hylo-lead-claim:${pk}`).digest('hex');
  }
  return 'hylodirect-local-dev-lead-claim-secret';
}

export function signLeadClaimToken(params: {
  leadId: string;
  placeId: string;
  exp: number;
}): string {
  const payload = `${params.leadId}|${params.placeId}|${params.exp}`;
  return crypto
    .createHmac('sha256', getClaimSecret())
    .update(payload)
    .digest('base64url');
}

export function verifyLeadClaimToken(params: {
  leadId: string;
  placeId: string;
  exp: number;
  sig: string;
}): boolean {
  if (
    !params.leadId ||
    !Number.isFinite(params.exp) ||
    params.exp <= Date.now() ||
    !params.sig
  ) {
    return false;
  }
  const expected = signLeadClaimToken({
    leadId: params.leadId,
    placeId: params.placeId,
    exp: params.exp,
  });
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(params.sig.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function buildLeadClaimUrl(params: {
  origin: string;
  locale: 'en' | 'kn';
  leadId: string;
  placeId: string;
  ttlDays?: number;
}): { claimUrl: string; expiresAtIso: string } {
  const ttlDays = Math.max(1, Math.min(30, params.ttlDays ?? 14));
  const exp = Date.now() + ttlDays * 24 * 60 * 60 * 1000;
  const sig = signLeadClaimToken({
    leadId: params.leadId,
    placeId: params.placeId,
    exp,
  });
  const url = new URL(`/${params.locale}/partner`, params.origin);
  url.searchParams.set('leadId', params.leadId);
  if (params.placeId) url.searchParams.set('placeId', params.placeId);
  url.searchParams.set('exp', String(exp));
  url.searchParams.set('sig', sig);
  return {
    claimUrl: url.toString(),
    expiresAtIso: new Date(exp).toISOString(),
  };
}
