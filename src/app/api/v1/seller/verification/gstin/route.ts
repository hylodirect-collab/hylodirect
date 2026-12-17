import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';
import { recordVerificationAudit } from '@/lib/verification/audit';
import {
  hashTaxIdentifier,
  maskGstin,
  normalizeGstin,
  validateGstin,
} from '@/lib/verification/indian-tax';
import { verifyGstinWithProvider } from '@/lib/verification/providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    const identity = await requireApiIdentity(req);
    await enforceRateLimit({
      scope: 'seller_gstin_verify',
      key: identity.uid,
      limit: 12,
      windowMs: 15 * 60 * 1000,
      errorMessage: 'Too many GSTIN verification checks. Please wait a few minutes.',
    });

    const body = (await req.json()) as { gstin?: unknown };
    const gstin = normalizeGstin(typeof body.gstin === 'string' ? body.gstin : '');
    const formatCheck = validateGstin(gstin);

    if (!formatCheck.valid) {
      await recordVerificationAudit({
        uid: identity.uid,
        event: 'GSTIN_FAILED',
        outcome: 'FAILED',
        maskedSubject: maskGstin(gstin),
        ip,
        details: { errorCode: formatCheck.errorCode || 'INVALID_GSTIN' },
      });

      const helpfulMessages: Record<string, string> = {
        LENGTH: 'GSTIN must be exactly 15 characters (e.g., 29ABCDE1234F1Z5).',
        FORMAT: 'GSTIN format looks incorrect. It starts with 2 state digits, 10-character PAN, entity digit, Z, and check digit.',
        STATE_CODE: 'The first 2 digits do not match a valid Indian state or UT GST code.',
        EMBEDDED_PAN: 'Characters 3–12 must form a valid PAN number.',
        CHECKSUM: 'The last character (15th check digit) does not match the GSTIN checksum. Please check for a typo.',
      };

      return NextResponse.json(
        {
          error: helpfulMessages[formatCheck.errorCode || 'FORMAT'] || 'Invalid GSTIN format.',
          code: formatCheck.errorCode || 'INVALID_GSTIN',
        },
        { status: 400 }
      );
    }

    const gstinHashId = hashTaxIdentifier('gstin', gstin);
    const existingGstReg = await adminDb.collection('seller_tax_registry').doc(gstinHashId).get();
    if (existingGstReg.exists && existingGstReg.get('uid') !== identity.uid) {
      await recordVerificationAudit({
        uid: identity.uid,
        event: 'DUPLICATE_TAX_BLOCKED',
        outcome: 'BLOCKED',
        maskedSubject: maskGstin(gstin),
        ip,
        details: { identifierType: 'gstin' },
      });
      return NextResponse.json(
        {
          error:
            'This GSTIN is already registered with another HyloDirect seller store. Sign in to that account or contact support if this is your business.',
          code: 'DUPLICATE_GSTIN',
        },
        { status: 409 }
      );
    }

    if (formatCheck.embeddedPan) {
      const panHashId = hashTaxIdentifier('pan', formatCheck.embeddedPan);
      const existingPanReg = await adminDb.collection('seller_tax_registry').doc(panHashId).get();
      if (existingPanReg.exists && existingPanReg.get('uid') !== identity.uid) {
        await recordVerificationAudit({
          uid: identity.uid,
          event: 'DUPLICATE_TAX_BLOCKED',
          outcome: 'BLOCKED',
          maskedSubject: maskGstin(gstin),
          ip,
          details: { identifierType: 'embedded_pan' },
        });
        return NextResponse.json(
          {
            error:
              'The PAN linked to this GSTIN is already registered with another HyloDirect store.',
            code: 'DUPLICATE_PAN',
          },
          { status: 409 }
        );
      }
    }

    const result = await verifyGstinWithProvider(gstin);
    const nowIso = new Date().toISOString();

    const onboardingRef = adminDb.collection('seller_onboarding').doc(identity.uid);
    const existingOnboarding = await onboardingRef.get();
    const existingGst = (existingOnboarding.get('gstData') || {}) as Record<string, unknown>;

    const gstData = {
      gstin: result.gstin,
      gstinMasked: result.gstinMasked,
      embeddedPan: result.embeddedPan || '',
      verificationStatus: result.verificationStatus,
      verificationSource: result.verificationSource,
      legalName: result.legalName || String(existingGst.legalName || ''),
      tradeName: result.tradeName || String(existingGst.tradeName || ''),
      gstStatus: result.gstStatus || 'Pending Verification',
      stateCode: result.stateCode,
      stateName: result.stateName,
      constitution: result.constitution,
      registeredAddress: result.registeredAddress || String(existingGst.registeredAddress || ''),
      registrationDate: result.registrationDate || '',
      detectedPincode: result.detectedPincode || '',
      confirmedBySeller: false,
      verifiedAt: nowIso,
      notice: result.notice || '',
    };

    await onboardingRef.set(
      {
        uid: identity.uid,
        registrationType: 'gst_registered',
        gstData,
        updatedAt: nowIso,
        ...(existingOnboarding.exists ? {} : { status: 'IN_PROGRESS', currentStep: 3, createdAt: nowIso }),
      },
      { merge: true }
    );

    await recordVerificationAudit({
      uid: identity.uid,
      event: 'GSTIN_VERIFIED',
      outcome: result.verificationStatus === 'VERIFIED' ? 'SUCCESS' : 'PENDING_REVIEW',
      maskedSubject: result.gstinMasked,
      source: result.verificationSource,
      ip,
    });

    return NextResponse.json({ result: gstData }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('[seller/verification/gstin] Error:', error);
    return NextResponse.json(
      { error: 'Could not verify GSTIN right now. Please try again.', code: 'GSTIN_VERIFY_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
