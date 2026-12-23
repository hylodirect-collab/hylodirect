import 'server-only';
import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import {
  DEFAULT_PHONE_OTP_SETTINGS,
  type PhoneOtpProviderType,
  type PhoneOtpVerificationSettings,
} from '@/types/platform';

export const VERIFICATION_SETTINGS_CACHE_TAG = 'verification-settings';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeProvider(value: unknown): PhoneOtpProviderType {
  if (
    value === 'firebase' ||
    value === 'msg91' ||
    value === 'fast2sms' ||
    value === 'none' ||
    value === 'wa_assisted'
  ) {
    return value;
  }
  return DEFAULT_PHONE_OTP_SETTINGS.phoneOtpProvider;
}

function boundedInteger(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export function normalizePhoneOtpSettings(rawValue: unknown): PhoneOtpVerificationSettings {
  const raw = isRecord(rawValue) ? rawValue : {};
  const provider = normalizeProvider(raw.phoneOtpProvider);
  const phoneOtpEnabled =
    typeof raw.phoneOtpEnabled === 'boolean'
      ? raw.phoneOtpEnabled
      : DEFAULT_PHONE_OTP_SETTINGS.phoneOtpEnabled;
  const isSmsProvider =
    provider === 'firebase' || provider === 'msg91' || provider === 'fast2sms';
  const enforceCustomerOtpOnCheckout =
    typeof raw.enforceCustomerOtpOnCheckout === 'boolean'
      ? raw.enforceCustomerOtpOnCheckout && phoneOtpEnabled && isSmsProvider
      : phoneOtpEnabled && isSmsProvider;

  return {
    phoneOtpEnabled,
    phoneOtpProvider: provider,
    enforceCustomerOtpOnCheckout,
    otpLength: boundedInteger(raw.otpLength, DEFAULT_PHONE_OTP_SETTINGS.otpLength, 4, 9),
    otpExpirySeconds: boundedInteger(
      raw.otpExpirySeconds,
      DEFAULT_PHONE_OTP_SETTINGS.otpExpirySeconds,
      60,
      600
    ),
    resendCooldownSeconds: boundedInteger(
      raw.resendCooldownSeconds,
      DEFAULT_PHONE_OTP_SETTINGS.resendCooldownSeconds,
      15,
      300
    ),
    maxVerificationAttempts: boundedInteger(
      raw.maxVerificationAttempts,
      DEFAULT_PHONE_OTP_SETTINGS.maxVerificationAttempts,
      1,
      10
    ),
    dailySendLimit: boundedInteger(
      raw.dailySendLimit,
      DEFAULT_PHONE_OTP_SETTINGS.dailySendLimit,
      1,
      20
    ),
    hourlySendLimit: boundedInteger(
      raw.hourlySendLimit,
      DEFAULT_PHONE_OTP_SETTINGS.hourlySendLimit,
      1,
      10
    ),
    ...(typeof raw.lastProviderCheckAt === 'string'
      ? { lastProviderCheckAt: raw.lastProviderCheckAt }
      : {}),
  };
}

export const getPhoneOtpVerificationSettings = unstable_cache(
  async (): Promise<PhoneOtpVerificationSettings> => {
    const snapshot = await adminDb
      .collection('platform_config')
      .doc('verification')
      .get();
    return normalizePhoneOtpSettings(snapshot.exists ? snapshot.data() : undefined);
  },
  ['hylo-cached-phone-otp-verification-v1'],
  { tags: [VERIFICATION_SETTINGS_CACHE_TAG], revalidate: 900 }
);
