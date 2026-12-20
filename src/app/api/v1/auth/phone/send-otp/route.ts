import { NextRequest, NextResponse } from 'next/server';
import { getPhoneOtpVerificationSettings } from '@/lib/platform/verification-settings.server';
import {
  normalizeIndianPhone,
  PhoneOtpApiError,
  phoneOtpErrorResponse,
  requirePhoneOtpIdentity,
  sendPhoneOtpChallenge,
} from '@/lib/verification/phone-otp.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requirePhoneOtpIdentity(req);
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new PhoneOtpApiError('INVALID_REQUEST');
    }

    if (!isRecord(body)) {
      throw new PhoneOtpApiError('INVALID_REQUEST');
    }
    const phone10 = normalizeIndianPhone(body.phone);
    if (!phone10) {
      throw new PhoneOtpApiError('INVALID_PHONE');
    }

    const settings = await getPhoneOtpVerificationSettings();
    const result = await sendPhoneOtpChallenge({
      uid: identity.uid,
      phone10,
      settings,
    });

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const response = phoneOtpErrorResponse(error);
    return NextResponse.json(response.body, {
      status: response.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
