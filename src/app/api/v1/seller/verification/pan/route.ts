import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';
import { recordVerificationAudit } from '@/lib/verification/audit';
import {
  hashTaxIdentifier,
  maskPan,
  normalizePan,
  validatePan,
} from '@/lib/verification/indian-tax';
import { verifyPanWithProvider } from '@/lib/verification/providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    const identity = await requireApiIdentity(req);
    await enforceRateLimit({
      scope: 'seller_pan_verify',
      key: identity.uid,
      limit: 12,
      windowMs: 15 * 60 * 1000,
      errorMessage: 'Too many PAN verification checks. Please wait a few minutes.',
    });

    const body = (await req.json()) as { pan?: unknown };
    const pan = normalizePan(typeof body.pan === 'string' ? body.pan : '');
    const formatCheck = validatePan(pan);

    if (!formatCheck.valid) {
      await recordVerificationAudit({
        uid: identity.uid,
        event: 'PAN_FAILED',
        outcome: 'FAILED',
        maskedSubject: maskPan(pan),
        ip,
        details: { errorCode: formatCheck.errorCode || 'INVALID_PAN' },
      });

      const helpfulMessages: Record<string, string> = {
        LENGTH: 'PAN must be exactly 10 characters (e.g., ABCDE1234F).',
        FORMAT: 'PAN format is 5 letters, 4 digits, and 1 letter (e.g., ABCDE1234F).',
        ENTITY_CODE: 'The 4th character of the PAN does not match a valid taxpayer entity code.',
      };

      return NextResponse.json(
        {
          error: helpfulMessages[formatCheck.errorCode || 'FORMAT'] || 'Invalid PAN format.',
          code: formatCheck.errorCode || 'INVALID_PAN',
        },
        { status: 400 }
      );
    }

    const panHashId = hashTaxIdentifier('pan', pan);
    const existingPanReg = await adminDb.collection('seller_tax_registry').doc(panHashId).get();
    if (existingPanReg.exists && existingPanReg.get('uid') !== identity.uid) {
      await recordVerificationAudit({
        uid: identity.uid,
        event: 'DUPLICATE_TAX_BLOCKED',
        outcome: 'BLOCKED',
        maskedSubject: maskPan(pan),
        ip,
        details: { identifierType: 'pan' },
      });
      return NextResponse.json(
        {
          error:
            'This PAN is already associated with another HyloDirect seller account. Please sign in to that account or contact support.',
          code: 'DUPLICATE_PAN',
        },
        { status: 409 }
      );
    }

    const result = await verifyPanWithProvider(pan);
    const nowIso = new Date().toISOString();

    const onboardingRef = adminDb.collection('seller_onboarding').doc(identity.uid);
    const existingOnboarding = await onboardingRef.get();
    const existingPan = (existingOnboarding.get('panData') || {}) as Record<string, unknown>;

    const panResult = {
      pan: result.pan,
      panMasked: result.panMasked,
      verificationStatus: result.verificationStatus,
      verificationSource: result.verificationSource,
      registeredName: result.registeredName || String(existingPan.registeredName || ''),
      panEntityType: result.panEntityType,
      verifiedAt: nowIso,
      notice: result.notice || '',
    };

    await onboardingRef.set(
      {
        uid: identity.uid,
        panData: {
          ...existingPan,
          ...panResult,
        },
        updatedAt: nowIso,
        ...(existingOnboarding.exists ? {} : { status: 'IN_PROGRESS', currentStep: 3, createdAt: nowIso }),
      },
      { merge: true }
    );

    await recordVerificationAudit({
      uid: identity.uid,
      event: 'PAN_VERIFIED',
      outcome: result.verificationStatus === 'VERIFIED' ? 'SUCCESS' : 'PENDING_REVIEW',
      maskedSubject: result.panMasked,
      source: result.verificationSource,
      ip,
    });

    return NextResponse.json({ result: panResult }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('[seller/verification/pan] Error:', error);
    return NextResponse.json(
      { error: 'Could not verify PAN right now. Please try again.', code: 'PAN_VERIFY_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
