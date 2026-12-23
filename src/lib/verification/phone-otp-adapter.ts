import type { PhoneOtpProviderReadiness, PhoneOtpProviderType } from '@/types/platform';

/**
 * SMS Sender & TRAI DLT Architecture Notes (India / HyloDirect):
 *
 * 1. Firebase Built-in Phone Auth (`provider = 'firebase'`):
 *    Dispatches SMS from Google's shared numeric shortcodes (e.g. `59029414`).
 *    Firebase does not allow customizing the Indian header to a 6-letter DLT
 *    alpha sender ID (like `HYLODR`), making messages vulnerable to Google
 *    Messages / carrier heuristic spam flags and cross-tenant throttling.
 *
 * 2. TRAI DLT-Approved SMS Providers (`'msg91'` | `'fast2sms'`):
 *    Use HyloDirect's registered Principal Entity ID, 6-alpha Sender Header
 *    (`HYLODR`), and DLT OTP Template ID containing WebOTP origin binding
 *    (`@hylodirect.vercel.app #<OTP>`). Verified OTPs still resolve through
 *    Firebase custom-token / `/api/v1/auth/reconcile-phone` so Google + Phone
 *    seller UIDs stay unified.
 */

export const RECOMMENDED_BRANDED_SENDER_ID = 'HYLODR';
export const DEFAULT_WEBOTP_DOMAIN = 'hylodirect.vercel.app';

export interface PhoneOtpAdapterDescriptor {
  provider: PhoneOtpProviderType;
  usesFirebaseClientSdk: boolean;
  supportsBrandedSenderId: boolean;
  expectedSenderHeader: string;
}

export function getPhoneOtpAdapterDescriptor(
  provider: PhoneOtpProviderType
): PhoneOtpAdapterDescriptor {
  switch (provider) {
    case 'msg91':
      return {
        provider: 'msg91',
        usesFirebaseClientSdk: false,
        supportsBrandedSenderId: true,
        expectedSenderHeader:
          process.env.MSG91_SENDER_ID?.trim() ||
          process.env.SMS_SENDER_ID?.trim() ||
          RECOMMENDED_BRANDED_SENDER_ID,
      };
    case 'fast2sms':
      return {
        provider: 'fast2sms',
        usesFirebaseClientSdk: false,
        supportsBrandedSenderId: true,
        expectedSenderHeader:
          process.env.FAST2SMS_SENDER_ID?.trim() ||
          process.env.SMS_SENDER_ID?.trim() ||
          RECOMMENDED_BRANDED_SENDER_ID,
      };
    case 'firebase':
    default:
      return {
        provider,
        usesFirebaseClientSdk: provider === 'firebase',
        supportsBrandedSenderId: false,
        expectedSenderHeader: '59029414 (Google shared shortcode)',
      };
  }
}

export function formatWebOtpMessage(
  otp: string,
  domain = DEFAULT_WEBOTP_DOMAIN
): string {
  const cleanDomain = domain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  return `<#> Your HyloDirect verification code is ${otp}. Valid for 5 minutes.\n\n@${cleanDomain} #${otp}`;
}

export function inspectPhoneOtpProviderReadiness(
  isAdminConfigured: boolean
): PhoneOtpProviderReadiness {
  const hasWebApiKey = Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim());
  const sharedDltEntityId = process.env.DLT_ENTITY_ID?.trim() || '';
  const sharedSenderId = process.env.SMS_SENDER_ID?.trim() || '';

  const msg91ApiKey = Boolean(process.env.MSG91_AUTH_KEY?.trim());
  const msg91EntityId = Boolean(process.env.MSG91_DLT_ENTITY_ID?.trim() || sharedDltEntityId);
  const msg91Sender = (process.env.MSG91_SENDER_ID?.trim() || sharedSenderId).toUpperCase();
  const msg91SenderValid = /^[A-Z]{6}$/.test(msg91Sender);
  const msg91Template = Boolean(process.env.MSG91_TEMPLATE_ID?.trim());

  const fast2smsApiKey = Boolean(process.env.FAST2SMS_API_KEY?.trim());
  const fast2smsEntityId = Boolean(
    process.env.FAST2SMS_DLT_ENTITY_ID?.trim() || sharedDltEntityId
  );
  const fast2smsSender = (process.env.FAST2SMS_SENDER_ID?.trim() || sharedSenderId).toUpperCase();
  const fast2smsSenderValid = /^[A-Z]{6}$/.test(fast2smsSender);
  const fast2smsTemplate = Boolean(process.env.FAST2SMS_TEMPLATE_ID?.trim());

  return {
    firebase: {
      configured: hasWebApiKey && isAdminConfigured,
      identityPlatformReady: hasWebApiKey,
    },
    msg91: {
      apiKeyConfigured: msg91ApiKey,
      dltEntityIdConfigured: msg91EntityId,
      senderIdConfigured: msg91SenderValid,
      senderId: msg91SenderValid ? msg91Sender : null,
      templateIdConfigured: msg91Template,
      ready: msg91ApiKey && msg91EntityId && msg91SenderValid && msg91Template,
    },
    fast2sms: {
      apiKeyConfigured: fast2smsApiKey,
      dltEntityIdConfigured: fast2smsEntityId,
      senderIdConfigured: fast2smsSenderValid,
      senderId: fast2smsSenderValid ? fast2smsSender : null,
      templateIdConfigured: fast2smsTemplate,
      ready: fast2smsApiKey && fast2smsEntityId && fast2smsSenderValid && fast2smsTemplate,
    },
  };
}
