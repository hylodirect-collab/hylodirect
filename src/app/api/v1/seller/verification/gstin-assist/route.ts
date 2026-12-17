import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';
import { recordVerificationAudit } from '@/lib/verification/audit';
import {
  isValidIndianMobile,
  maskMobile,
  maskPan,
  normalizeIndianMobile,
  normalizePan,
  validatePan,
} from '@/lib/verification/indian-tax';
import { assistGstinByPan } from '@/lib/verification/providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    const identity = await requireApiIdentity(req);
    await enforceRateLimit({
      scope: 'seller_gstin_assist',
      key: identity.uid,
      limit: 15,
      windowMs: 15 * 60 * 1000,
      errorMessage: 'Too many lookup requests. Please wait a few minutes.',
    });

    const body = (await req.json()) as {
      method?: unknown;
      pan?: unknown;
      mobile?: unknown;
    };
    const method = body.method === 'mobile' ? 'mobile' : 'pan';

    if (method === 'pan') {
      const pan = normalizePan(typeof body.pan === 'string' ? body.pan : '');
      const panCheck = validatePan(pan);
      if (!panCheck.valid) {
        return NextResponse.json(
          {
            error: 'Please enter a valid 10-character PAN (e.g., ABCDE1234F) to search for linked GSTINs.',
            code: 'INVALID_PAN',
          },
          { status: 400 }
        );
      }

      const result = await assistGstinByPan(pan);
      await recordVerificationAudit({
        uid: identity.uid,
        event: 'GSTIN_ASSIST_LOOKUP',
        outcome: result && result.gstins.length > 0 ? 'SUCCESS' : 'PENDING_REVIEW',
        maskedSubject: maskPan(pan),
        source: result?.providerConfigured ? 'authorized_api' : 'portal_guidance',
        ip,
        details: { method: 'pan' },
      });

      return NextResponse.json(
        {
          method: 'pan',
          pan: panCheck.pan,
          entityType: panCheck.entityType,
          providerConfigured: result?.providerConfigured ?? false,
          gstins: result?.gstins ?? [],
          officialPortalUrl: 'https://services.gst.gov.in/services/searchtpbypan',
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const mobile = normalizeIndianMobile(typeof body.mobile === 'string' ? body.mobile : '');
    if (!isValidIndianMobile(mobile)) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit mobile number.', code: 'INVALID_MOBILE' },
        { status: 400 }
      );
    }

    const onboardingSnap = await adminDb.collection('seller_onboarding').doc(identity.uid).get();
    const ownVerifiedPhone = String(onboardingSnap.get('verifiedPhone') || '');
    const ownSavedGstin =
      ownVerifiedPhone === mobile ? String(onboardingSnap.get('gstData.gstin') || '') : '';

    await recordVerificationAudit({
      uid: identity.uid,
      event: 'GSTIN_ASSIST_LOOKUP',
      outcome: ownSavedGstin ? 'SUCCESS' : 'PENDING_REVIEW',
      maskedSubject: maskMobile(mobile),
      source: 'mobile_guidance',
      ip,
      details: { method: 'mobile' },
    });

    return NextResponse.json(
      {
        method: 'mobile',
        maskedMobile: maskMobile(mobile),
        matchedSavedGstin: ownSavedGstin || null,
        officialPortalLoginUrl: 'https://services.gst.gov.in/services/login',
        supportsPublicMobileLookup: false,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('[seller/verification/gstin-assist] Error:', error);
    return NextResponse.json(
      { error: 'Unable to process GSTIN assistance request.', code: 'GSTIN_ASSIST_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
