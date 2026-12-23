import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { requireSameOrigin } from '@/lib/api/auth';
import { verifyLeadClaimToken } from '@/lib/leads/claim-token.server';
import type { ClaimedLeadPrefill, SellerLead } from '@/types/seller-lead';

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const body = (await req.json().catch(() => ({}))) as {
      leadId?: unknown;
      placeId?: unknown;
      exp?: unknown;
      sig?: unknown;
    };

    const leadId = typeof body.leadId === 'string' ? body.leadId.trim() : '';
    const placeId = typeof body.placeId === 'string' ? body.placeId.trim() : '';
    const exp = Number(body.exp);
    const sig = typeof body.sig === 'string' ? body.sig.trim() : '';

    if (
      !leadId ||
      leadId.includes('/') ||
      !verifyLeadClaimToken({ leadId, placeId, exp, sig })
    ) {
      return NextResponse.json(
        { error: 'This store claim link is invalid or has expired.', code: 'INVALID_CLAIM_LINK' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const leadRef = adminDb.collection('seller_leads').doc(leadId);
    const nowIso = new Date().toISOString();

    const prefill = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(leadRef);
      if (!snap.exists) return null;
      const lead = snap.data() as SellerLead;

      if (lead.placeId && placeId && lead.placeId !== placeId) {
        return { invalid: true as const };
      }
      if (lead.optedOut || lead.leadStatus === 'rejected') {
        return { optedOut: true as const };
      }

      if (
        lead.leadStatus === 'new' ||
        lead.leadStatus === 'contacted' ||
        lead.leadStatus === 'interested'
      ) {
        tx.update(leadRef, {
          leadStatus: 'onboarding_started',
          outreachHistory: [
            ...(Array.isArray(lead.outreachHistory) ? lead.outreachHistory : []),
            {
              at: nowIso,
              channel: 'claim_link' as const,
              actorUid: 'merchant_claim',
              note: 'Merchant opened signed claim link',
            },
          ].slice(-15),
          updatedAt: nowIso,
        });
      }

      const data: ClaimedLeadPrefill = {
        leadId: snap.id,
        placeId: lead.placeId || '',
        city: lead.city || 'shiggaon',
        name: lead.name || '',
        ...(lead.nameKnSuggested ? { nameKnSuggested: lead.nameKnSuggested } : {}),
        phoneE164: lead.phoneE164 || '',
        address: lead.address || '',
        pincode: lead.pincode || '',
        lat: typeof lead.lat === 'number' ? lead.lat : null,
        lng: typeof lead.lng === 'number' ? lead.lng : null,
        ...(lead.googleMapsUrl ? { googleMapsUrl: lead.googleMapsUrl } : {}),
        vertical: lead.vertical || 'home_general',
        ...(lead.convertedStoreId ? { convertedStoreId: lead.convertedStoreId } : {}),
      };
      return { prefill: data };
    });

    if (!prefill || 'invalid' in prefill) {
      return NextResponse.json(
        { error: 'Store claim record was not found.', code: 'CLAIM_NOT_FOUND' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if ('optedOut' in prefill) {
      return NextResponse.json(
        { error: 'This store invitation is no longer active.', code: 'CLAIM_DISABLED' },
        { status: 410, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { ok: true, prefill: prefill.prefill },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[partner/claim-lead POST] error:', error);
    return NextResponse.json(
      { error: 'Could not verify store claim link.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
