import 'server-only';
import type {
  PhoneOtpProviderReadiness,
  PhoneOtpProviderType,
} from '@/types/platform';

export type PhoneOtpProviderErrorCode = 'DLT_NOT_CONFIGURED' | 'PROVIDER_UNAVAILABLE';

export class PhoneOtpProviderError extends Error {
  constructor(
    public readonly code: PhoneOtpProviderErrorCode,
    public readonly manualReviewAvailable = true
  ) {
    super(code);
    this.name = 'PhoneOtpProviderError';
  }
}

export interface PhoneOtpProvider {
  sendOtp(input: {
    phone10: string;
    otp: string;
    expirySeconds: number;
  }): Promise<void>;
}

function cleanEnv(name: string): string {
  return process.env[name]?.trim() || '';
}

function isDltSenderId(value: string, minLength: number): boolean {
  return new RegExp(`^[A-Z0-9]{${minLength},6}$`).test(value);
}

function getMsg91Config() {
  const authKey = cleanEnv('MSG91_AUTH_KEY');
  const senderId = cleanEnv('MSG91_SENDER_ID').toUpperCase();
  const templateId = cleanEnv('MSG91_OTP_TEMPLATE_ID');
  const dltConfigured = isDltSenderId(senderId, 6) && Boolean(templateId);
  return {
    authKey,
    senderId,
    templateId,
    dltConfigured,
    configured: Boolean(authKey) && dltConfigured,
  };
}

function getFast2SmsConfig() {
  const apiKey = cleanEnv('FAST2SMS_API_KEY');
  const senderId = cleanEnv('FAST2SMS_SENDER_ID').toUpperCase();
  const templateId = cleanEnv('FAST2SMS_OTP_TEMPLATE_ID');
  const dltConfigured =
    isDltSenderId(senderId, 6) &&
    /^\d+$/.test(templateId) &&
    Number.isSafeInteger(Number(templateId));
  return {
    apiKey,
    senderId,
    templateId,
    dltConfigured,
    configured: Boolean(apiKey) && dltConfigured,
  };
}

export function getPhoneOtpProviderReadiness(): PhoneOtpProviderReadiness {
  const msg91 = getMsg91Config();
  const fast2sms = getFast2SmsConfig();
  return {
    msg91: {
      configured: msg91.configured,
      dltConfigured: msg91.dltConfigured,
    },
    fast2sms: {
      configured: fast2sms.configured,
      dltConfigured: fast2sms.dltConfigured,
    },
    otpHashSecretConfigured: Boolean(cleanEnv('PHONE_OTP_HASH_SECRET')),
  };
}

function assertSuccessfulResponse(responseOk: boolean, type: unknown, returned: unknown): void {
  if (!responseOk || type !== 'success' || returned === false) {
    throw new PhoneOtpProviderError('PROVIDER_UNAVAILABLE');
  }
}

const msg91Provider: PhoneOtpProvider = {
  async sendOtp({ phone10, otp, expirySeconds }) {
    const config = getMsg91Config();
    if (!config.configured) {
      throw new PhoneOtpProviderError('DLT_NOT_CONFIGURED');
    }

    // MSG91 binds the DLT sender header to the approved OTP template; the OTP API accepts a server-generated code.
    const query = new URLSearchParams({
      template_id: config.templateId,
      mobile: `91${phone10}`,
      otp,
      otp_length: String(otp.length),
      otp_expiry: String(Math.max(1, Math.ceil(expirySeconds / 60))),
    });

    let response: Response;
    try {
      response = await fetch(`https://control.msg91.com/api/v5/otp?${query.toString()}`, {
        method: 'POST',
        headers: {
          authkey: config.authKey,
          accept: 'application/json',
          'content-type': 'application/json',
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      console.error(
        '[phone-otp] MSG91 request failed:',
        error instanceof Error ? error.name : 'unknown error'
      );
      throw new PhoneOtpProviderError('PROVIDER_UNAVAILABLE');
    }

    let payload: { type?: unknown } = {};
    try {
      payload = (await response.json()) as { type?: unknown };
    } catch {
      throw new PhoneOtpProviderError('PROVIDER_UNAVAILABLE');
    }
    assertSuccessfulResponse(response.ok, payload.type, undefined);
  },
};

const fast2SmsProvider: PhoneOtpProvider = {
  async sendOtp({ phone10, otp }) {
    const config = getFast2SmsConfig();
    if (!config.configured) {
      throw new PhoneOtpProviderError('DLT_NOT_CONFIGURED');
    }

    // Use the DLT route and approved Message ID; DLT Entity, Header, and Content Template approval is required.
    let response: Response;
    try {
      response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: config.apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender_id: config.senderId,
          message: Number(config.templateId),
          variables_values: otp,
          route: 'dlt',
          numbers: phone10,
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      console.error(
        '[phone-otp] Fast2SMS request failed:',
        error instanceof Error ? error.name : 'unknown error'
      );
      throw new PhoneOtpProviderError('PROVIDER_UNAVAILABLE');
    }

    let payload: { return?: unknown } = {};
    try {
      payload = (await response.json()) as { return?: unknown };
    } catch {
      throw new PhoneOtpProviderError('PROVIDER_UNAVAILABLE');
    }
    assertSuccessfulResponse(response.ok, payload.return === true ? 'success' : 'error', payload.return);
  },
};

const unavailableProvider: PhoneOtpProvider = {
  async sendOtp() {
    throw new PhoneOtpProviderError('PROVIDER_UNAVAILABLE');
  },
};

const PHONE_OTP_PROVIDER_ADAPTERS: Record<PhoneOtpProviderType, PhoneOtpProvider> = {
  none: unavailableProvider,
  msg91: msg91Provider,
  fast2sms: fast2SmsProvider,
  wa_assisted: unavailableProvider,
};

export async function sendPhoneOtp(
  provider: PhoneOtpProviderType,
  input: { phone10: string; otp: string; expirySeconds: number }
): Promise<void> {
  await PHONE_OTP_PROVIDER_ADAPTERS[provider].sendOtp(input);
}
