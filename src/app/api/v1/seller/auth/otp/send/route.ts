import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';
import { logServerEvent } from '@/lib/observability/logger.server';
import { recordVerificationAudit } from '@/lib/verification/audit';
import {
  isValidIndianMobile,
  maskMobile,
  normalizeIndianMobile,
} from '@/lib/verification/indian-tax';
import { dispatchSmsOtp } from '@/lib/verification/providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;

function hashOtp(salt: string, otp: string): string {
  return createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    requireSameOrigin(req);
    const body = (await req.json()) as {
      phone?: unknown;
      previousChallengeId?: unknown;
      portal?: unknown;
    };
    const portal: 'customer' | 'seller' = body.portal === 'customer' ? 'customer' : 'seller';
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const phone10 = normalizeIndianMobile(rawPhone);

    if (!isValidIndianMobile(phone10)) {
      return NextResponse.json(
        {
          error: 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
          code: 'INVALID_MOBILE',
        },
        { status: 400 }
      );
    }

    await enforceRateLimit({
      scope: 'seller_otp_send_ip',
      key: ip,
      limit: 15,
      windowMs: 15 * 60 * 1000,
      errorMessage: 'Too many OTP requests from this network. Please wait a few minutes.',
    });

    await enforceRateLimit({
      scope: 'seller_otp_send_phone',
      key: phone10,
      limit: 5,
      windowMs: 15 * 60 * 1000,
      errorMessage: 'Too many OTP requests for this mobile number. Please wait 15 minutes before trying again.',
    });

    if (typeof body.previousChallengeId === 'string' && body.previousChallengeId.trim()) {
      const prevSnap = await adminDb
        .collection('seller_otp_challenges')
        .doc(body.previousChallengeId.trim())
        .get();
      if (prevSnap.exists) {
        const createdAt = Number(prevSnap.get('createdAtMs') || 0);
        const remainingMs = RESEND_COOLDOWN_MS - (Date.now() - createdAt);
        if (remainingMs > 0) {
          return NextResponse.json(
            {
              error: `Please wait ${Math.ceil(remainingMs / 1000)} seconds before requesting another OTP.`,
              code: 'RESEND_COOLDOWN',
              retryAfterSeconds: Math.ceil(remainingMs / 1000),
            },
            { status: 429 }
          );
        }
      }
    }

    const otp = String(randomInt(100000, 1000000));
    const salt = randomBytes(16).toString('hex');
    const challengeId = randomUUID();
    const now = Date.now();

    await adminDb.collection('seller_otp_challenges').doc(challengeId).set({
      challengeId,
      phone10,
      portal,
      maskedPhone: maskMobile(phone10),
      otpHash: hashOtp(salt, otp),
      salt,
      attempts: 0,
      maxAttempts: 5,
      createdAtMs: now,
      expiresAtMs: now + OTP_TTL_MS,
      consumedAtMs: null,
      ip,
    });

    const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host;
    let delivery;
    try {
      delivery = await dispatchSmsOtp({
        phone10,
        otp,
        domain: host.split(':')[0] || 'hylodirect.in',
        originHost: host,
        portal,
      });
    } catch (err) {
      await adminDb.collection('seller_otp_challenges').doc(challengeId).delete().catch(() => undefined);
      const code = err instanceof Error ? err.message : 'SMS_DELIVERY_FAILED';
      await recordVerificationAudit({
        event: 'OTP_FAILED',
        outcome: 'FAILED',
        maskedSubject: maskMobile(phone10),
        ip,
        details: { reason: code },
      });
      return NextResponse.json(
        {
          error:
            code === 'SMS_PROVIDER_NOT_CONFIGURED'
              ? 'SMS OTP is temporarily unavailable right now. Please continue with Email or Google.'
              : 'Could not send OTP right now. Please try again in a moment.',
          code,
        },
        { status: code === 'SMS_PROVIDER_NOT_CONFIGURED' ? 503 : 502 }
      );
    }

    await recordVerificationAudit({
      event: 'OTP_SENT',
      outcome: 'SUCCESS',
      maskedSubject: maskMobile(phone10),
      source: delivery.channel,
      ip,
    });

    return NextResponse.json(
      {
        challengeId,
        maskedPhone: maskMobile(phone10),
        resendAfterSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        channel: delivery.channel,
        ...(delivery.sandboxOtp ? { sandboxOtp: delivery.sandboxOtp } : {}),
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
    logServerEvent('error', 'seller.otp.send_failed', {
      ip,
      error: error instanceof Error ? error.message : 'otp_send_error',
    });
    return NextResponse.json(
      { error: 'Unable to send verification code. Please try again.', code: 'OTP_SEND_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
