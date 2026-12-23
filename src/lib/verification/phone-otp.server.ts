import 'server-only';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { Timestamp, type DocumentData } from 'firebase-admin/firestore';
import type { NextRequest } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { logServerEvent } from '@/lib/observability/logger.server';
import {
  PhoneOtpProviderError,
  getPhoneOtpProviderReadiness,
  sendPhoneOtp,
} from '@/lib/verification/phone-otp-provider.server';
import type {
  PhoneOtpProviderType,
  PhoneOtpVerificationSettings,
} from '@/types/platform';

export type PhoneOtpApiErrorCode =
  | 'INVALID_PHONE'
  | 'OTP_DISABLED'
  | 'OTP_COOLDOWN'
  | 'OTP_LIMIT_REACHED'
  | 'OTP_EXPIRED'
  | 'INVALID_OTP'
  | 'INVALID_REQUEST'
  | 'PROVIDER_UNAVAILABLE'
  | 'DLT_NOT_CONFIGURED'
  | 'SERVER_CONFIGURATION';

const API_ERROR_STATUS: Record<PhoneOtpApiErrorCode, number> = {
  INVALID_PHONE: 400,
  OTP_DISABLED: 403,
  OTP_COOLDOWN: 429,
  OTP_LIMIT_REACHED: 429,
  OTP_EXPIRED: 410,
  INVALID_OTP: 400,
  INVALID_REQUEST: 400,
  PROVIDER_UNAVAILABLE: 503,
  DLT_NOT_CONFIGURED: 503,
  SERVER_CONFIGURATION: 503,
};

const RATE_LIMIT_COLLECTION = 'phone_otp_rate_limits';
const VERIFIED_TOKEN_TTL_MS = 5 * 60 * 1000;
const RATE_LIMIT_TTL_MS = 2 * 24 * 60 * 60 * 1000;

export class PhoneOtpApiError extends Error {
  readonly status: number;

  constructor(
    public readonly code: PhoneOtpApiErrorCode,
    public readonly manualReviewAvailable = false
  ) {
    super(code);
    this.name = 'PhoneOtpApiError';
    this.status = API_ERROR_STATUS[code];
  }
}

export async function requirePhoneOtpIdentity(req: NextRequest): Promise<DecodedIdToken> {
  requireSameOrigin(req);
  const authorization = req.headers.get('authorization') || '';
  if (!authorization.startsWith('Bearer ')) {
    throw new ApiAuthenticationError('A valid sign-in token is required.', 401, 'TOKEN_REQUIRED');
  }

  try {
    return await adminAuth.verifyIdToken(authorization.slice('Bearer '.length), true);
  } catch {
    throw new ApiAuthenticationError('Invalid or expired sign-in token.', 401, 'TOKEN_INVALID');
  }
}

export function normalizeIndianPhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let digits = value.trim().replace(/\D/g, '');
  if (digits.startsWith('0091') && digits.length === 14) {
    digits = digits.slice(4);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export function phoneOtpErrorResponse(error: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  if (error instanceof ApiAuthenticationError) {
    return {
      status: error.status,
      body: { error: error.message, code: error.code },
    };
  }
  if (error instanceof PhoneOtpApiError) {
    const messages: Record<PhoneOtpApiErrorCode, string> = {
      INVALID_PHONE: 'Enter a valid Indian mobile number.',
      OTP_DISABLED: 'Phone OTP is currently disabled.',
      OTP_COOLDOWN: 'Please wait before requesting another OTP.',
      OTP_LIMIT_REACHED: 'The OTP limit has been reached. Try again later.',
      OTP_EXPIRED: 'This OTP has expired. Request a new code.',
      INVALID_OTP: 'The OTP is incorrect.',
      INVALID_REQUEST: 'Provide a valid phone verification request.',
      PROVIDER_UNAVAILABLE: 'SMS delivery is unavailable right now.',
      DLT_NOT_CONFIGURED: 'The SMS provider is missing approved DLT sender or template settings.',
      SERVER_CONFIGURATION: 'Phone verification is not configured on the server.',
    };
    return {
      status: error.status,
      body: {
        error: messages[error.code],
        code: error.code,
        ...(error.manualReviewAvailable
          ? { fallbackChannel: 'wa_assisted', manualReviewAvailable: true }
          : {}),
      },
    };
  }

  logServerEvent('error', 'phone_otp.request_failed', {
    code: error instanceof Error ? error.name : 'unknown',
  });
  return {
    status: 500,
    body: { error: 'Unable to process phone verification.', code: 'PHONE_OTP_ERROR' },
  };
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function getOtpHashSecret(): string {
  const secret = process.env.PHONE_OTP_HASH_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new PhoneOtpApiError('SERVER_CONFIGURATION');
  }
  return secret;
}

function hashOtp(input: {
  secret: string;
  uid: string;
  phone10: string;
  salt: string;
  otp: string;
}): string {
  return createHmac('sha256', input.secret)
    .update(`${input.uid}:${input.phone10}:${input.salt}:${input.otp}`)
    .digest('hex');
}

function indiaDayAndHour(nowMs: number): { dayKey: string; hourKey: string } {
  const indiaTime = new Date(nowMs + 330 * 60 * 1000).toISOString();
  return {
    dayKey: indiaTime.slice(0, 10),
    hourKey: indiaTime.slice(0, 13),
  };
}

function timestampMillis(value: unknown): number {
  return value instanceof Timestamp ? value.toMillis() : 0;
}

function positiveCount(value: unknown): number {
  const count = Number(value);
  return Number.isInteger(count) && count > 0 ? count : 0;
}

function ensureProviderReady(
  provider: PhoneOtpProviderType,
  manualReviewAvailable: boolean
): void {
  if (provider === 'none' || provider === 'wa_assisted') {
    throw new PhoneOtpApiError('PROVIDER_UNAVAILABLE', manualReviewAvailable);
  }
  const readiness = getPhoneOtpProviderReadiness()[provider];
  if (!readiness.dltConfigured || !readiness.configured) {
    throw new PhoneOtpApiError('DLT_NOT_CONFIGURED', manualReviewAvailable);
  }
}

function phoneRateLimitDocId(phone10: string): string {
  return `phone_${hash(phone10)}`;
}

function uidRateLimitDocId(uid: string): string {
  return `uid_${hash(uid)}`;
}

export async function sendPhoneOtpChallenge(input: {
  uid: string;
  phone10: string;
  settings: PhoneOtpVerificationSettings;
}): Promise<{ expiresInSeconds: number; resendAfterSeconds: number }> {
  const { uid, phone10, settings } = input;
  if (!settings.phoneOtpEnabled) {
    throw new PhoneOtpApiError('OTP_DISABLED', false);
  }
  const manualReviewAvailable = !settings.enforceCustomerOtpOnCheckout;
  ensureProviderReady(settings.phoneOtpProvider, manualReviewAvailable);
  const secret = getOtpHashSecret();

  const nowMs = Date.now();
  const { dayKey, hourKey } = indiaDayAndHour(nowMs);
  const challengeId = hash(`${uid}:${phone10}`);
  const generation = randomBytes(16).toString('hex');
  const salt = randomBytes(16).toString('hex');
  const otp = String(randomInt(0, 10 ** settings.otpLength)).padStart(settings.otpLength, '0');
  const challengeRef = adminDb.collection('otp_challenges').doc(challengeId);
  const uidRateRef = adminDb.collection(RATE_LIMIT_COLLECTION).doc(uidRateLimitDocId(uid));
  const phoneRateRef = adminDb
    .collection(RATE_LIMIT_COLLECTION)
    .doc(phoneRateLimitDocId(phone10));
  const expiresAtMs = nowMs + settings.otpExpirySeconds * 1000;

  await adminDb.runTransaction(async (transaction) => {
    const [challengeSnapshot, uidRateSnapshot, phoneRateSnapshot] = await Promise.all([
      transaction.get(challengeRef),
      transaction.get(uidRateRef),
      transaction.get(phoneRateRef),
    ]);
    const previousChallenge = challengeSnapshot.data();
    if (
      previousChallenge?.status === 'pending' &&
      timestampMillis(previousChallenge.resendAfter) > nowMs
    ) {
      throw new PhoneOtpApiError('OTP_COOLDOWN');
    }
    if (previousChallenge?.status === 'verified') {
      throw new PhoneOtpApiError('OTP_LIMIT_REACHED');
    }

    const [uidRate, phoneRate] = [uidRateSnapshot.data(), phoneRateSnapshot.data()];
    const rateDocs = [uidRate, phoneRate];
    for (const rateDoc of rateDocs) {
      const dailyCount = rateDoc?.dayKey === dayKey ? positiveCount(rateDoc.dailyCount) : 0;
      const hourlyCount = rateDoc?.hourKey === hourKey ? positiveCount(rateDoc.hourlyCount) : 0;
      if (dailyCount >= settings.dailySendLimit || hourlyCount >= settings.hourlySendLimit) {
        throw new PhoneOtpApiError('OTP_LIMIT_REACHED');
      }
    }

    const expiresAt = Timestamp.fromMillis(expiresAtMs);
    const resendAfter = Timestamp.fromMillis(
      nowMs + settings.resendCooldownSeconds * 1000
    );
    transaction.set(challengeRef, {
      uid,
      phone10,
      provider: settings.phoneOtpProvider,
      otpHash: hashOtp({ secret, uid, phone10, salt, otp }),
      otpSalt: salt,
      otpLength: settings.otpLength,
      maxAttempts: settings.maxVerificationAttempts,
      attemptsUsed: 0,
      generation,
      status: 'pending',
      createdAt: Timestamp.fromMillis(nowMs),
      expiresAt,
      resendAfter,
      updatedAt: Timestamp.fromMillis(nowMs),
    });

    const nextRateData = (rateDoc: DocumentData | undefined) => ({
      dayKey,
      hourKey,
      dailyCount:
        rateDoc?.dayKey === dayKey ? positiveCount(rateDoc.dailyCount) + 1 : 1,
      hourlyCount:
        rateDoc?.hourKey === hourKey ? positiveCount(rateDoc.hourlyCount) + 1 : 1,
      updatedAt: Timestamp.fromMillis(nowMs),
      expiresAt: Timestamp.fromMillis(nowMs + RATE_LIMIT_TTL_MS),
    });
    transaction.set(uidRateRef, nextRateData(uidRate), { merge: true });
    transaction.set(phoneRateRef, nextRateData(phoneRate), { merge: true });
  });

  try {
    await sendPhoneOtp(settings.phoneOtpProvider, {
      phone10,
      otp,
      expirySeconds: settings.otpExpirySeconds,
    });
  } catch (error) {
    try {
      await adminDb.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(challengeRef);
        if (
          snapshot.exists &&
          snapshot.get('generation') === generation &&
          snapshot.get('status') === 'pending'
        ) {
          transaction.update(challengeRef, {
            status: 'delivery_failed',
            otpHash: '',
            otpSalt: '',
            expiresAt: Timestamp.fromMillis(Date.now()),
            updatedAt: Timestamp.fromMillis(Date.now()),
          });
        }
      });
    } catch (cleanupError) {
      logServerEvent('error', 'phone_otp.cleanup_failed', {
        error: cleanupError instanceof Error ? cleanupError.name : 'unknown_error',
      });
    }
    if (error instanceof PhoneOtpProviderError) {
      throw new PhoneOtpApiError(error.code, manualReviewAvailable);
    }
    throw error;
  }

  return {
    expiresInSeconds: settings.otpExpirySeconds,
    resendAfterSeconds: settings.resendCooldownSeconds,
  };
}

type VerifyChallengeResult =
  | { ok: true; token: string; expiresAt: string }
  | { ok: false; code: 'INVALID_OTP' | 'OTP_EXPIRED' | 'OTP_LIMIT_REACHED' };

export async function verifyPhoneOtpChallenge(input: {
  uid: string;
  phone10: string;
  otp: string;
}): Promise<{ phoneVerifiedToken: string; tokenExpiresAt: string }> {
  const secret = getOtpHashSecret();
  const { uid, phone10, otp } = input;
  const challengeId = hash(`${uid}:${phone10}`);
  const challengeRef = adminDb.collection('otp_challenges').doc(challengeId);
  const token = randomBytes(32).toString('base64url');
  const tokenExpiresAtMs = Date.now() + VERIFIED_TOKEN_TTL_MS;
  const tokenRef = adminDb.collection('phone_verified_tokens').doc(hash(token));
  const userRef = adminDb.collection('users').doc(uid);

  const result = await adminDb.runTransaction<VerifyChallengeResult>(async (transaction) => {
    const snapshot = await transaction.get(challengeRef);
    if (!snapshot.exists) return { ok: false, code: 'OTP_EXPIRED' };

    const challenge = snapshot.data() || {};
    if (
      challenge.uid !== uid ||
      challenge.phone10 !== phone10 ||
      challenge.status !== 'pending' ||
      timestampMillis(challenge.expiresAt) <= Date.now()
    ) {
      if (challenge.status === 'pending') {
        transaction.update(challengeRef, {
          status: 'expired',
          updatedAt: Timestamp.now(),
        });
      }
      return { ok: false, code: 'OTP_EXPIRED' };
    }

    const maxAttempts = positiveCount(challenge.maxAttempts);
    const attemptsUsed = positiveCount(challenge.attemptsUsed);
    if (attemptsUsed >= maxAttempts) {
      transaction.update(challengeRef, {
        status: 'locked',
        updatedAt: Timestamp.now(),
      });
      return { ok: false, code: 'OTP_LIMIT_REACHED' };
    }

    const expectedHash = typeof challenge.otpHash === 'string' ? challenge.otpHash : '';
    const salt = typeof challenge.otpSalt === 'string' ? challenge.otpSalt : '';
    const otpLength = positiveCount(challenge.otpLength);
    const validFormat = new RegExp(`^\\d{${otpLength}}$`).test(otp);
    const actualHash = validFormat
      ? hashOtp({ secret, uid, phone10, salt, otp })
      : '';
    const expected = Buffer.from(expectedHash, 'hex');
    const actual = Buffer.from(actualHash, 'hex');
    const matches =
      expected.length === 32 &&
      actual.length === 32 &&
      timingSafeEqual(expected, actual);

    if (!matches) {
      const nextAttempts = attemptsUsed + 1;
      transaction.update(challengeRef, {
        attemptsUsed: nextAttempts,
        status: nextAttempts >= maxAttempts ? 'locked' : 'pending',
        updatedAt: Timestamp.now(),
      });
      return {
        ok: false,
        code: nextAttempts >= maxAttempts ? 'OTP_LIMIT_REACHED' : 'INVALID_OTP',
      };
    }

    const now = Timestamp.now();
    const expiry = Timestamp.fromMillis(tokenExpiresAtMs);
    transaction.update(challengeRef, {
      status: 'verified',
      verifiedAt: now,
      updatedAt: now,
      otpHash: '',
      otpSalt: '',
    });
    transaction.set(tokenRef, {
      uid,
      phone10,
      provider: challenge.provider,
      createdAt: now,
      expiresAt: expiry,
      usedAt: null,
    });
    transaction.set(
      userRef,
      {
        phone: phone10,
        normalizedPhone: `+91${phone10}`,
        phoneVerified: true,
        verifiedPhoneAt: now.toDate().toISOString(),
        phoneVerification: {
          status: 'verified_otp',
          provider: challenge.provider,
          updatedAt: now.toDate().toISOString(),
        },
        updatedAt: now.toDate().toISOString(),
      },
      { merge: true }
    );
    return {
      ok: true,
      token,
      expiresAt: expiry.toDate().toISOString(),
    };
  });

  if (!result.ok) {
    throw new PhoneOtpApiError(result.code);
  }
  return {
    phoneVerifiedToken: result.token,
    tokenExpiresAt: result.expiresAt,
  };
}
