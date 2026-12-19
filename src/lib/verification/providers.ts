import {
  extractPincodeFromAddress,
  maskGstin,
  maskPan,
  validateGstin,
  validatePan,
} from '@/lib/verification/indian-tax';
import type {
  TaxVerificationStatus,
  VerificationSource,
} from '@/types/seller-onboarding';

export interface SmsDispatchResult {
  channel: 'msg91' | 'twilio' | 'sandbox';
  sandboxOtp?: string;
}

export function isSandboxOtpAllowed(originHost?: string | null): boolean {
  if (process.env.OTP_SANDBOX_MODE === 'true') return true;
  if (process.env.NODE_ENV !== 'production') return true;
  if (originHost) {
    const cleanHost = originHost.split(':')[0]?.toLowerCase();
    if (cleanHost === 'localhost' || cleanHost === '127.0.0.1') {
      return true;
    }
  }
  return false;
}

export async function dispatchSmsOtp(options: {
  phone10: string;
  otp: string;
  domain: string;
  originHost?: string | null;
  portal?: 'customer' | 'seller';
}): Promise<SmsDispatchResult> {
  const { phone10, otp, domain, originHost, portal = 'seller' } = options;

  const msg91Key = process.env.MSG91_AUTH_KEY?.trim();
  const msg91TemplateId = process.env.MSG91_TEMPLATE_ID?.trim();
  if (msg91Key && msg91TemplateId) {
    const res = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: msg91Key,
      },
      body: JSON.stringify({
        template_id: msg91TemplateId,
        mobile: `91${phone10}`,
        otp,
      }),
    });
    if (!res.ok) {
      throw new Error('SMS_DELIVERY_FAILED');
    }
    return { channel: 'msg91' };
  }

  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
  if (twilioSid && twilioToken && twilioFrom) {
    const contextLabel = portal === 'customer' ? 'login' : 'seller';
    const body = new URLSearchParams({
      To: `+91${phone10}`,
      From: twilioFrom,
      Body: `Your HyloDirect Shiggaon ${contextLabel} code is ${otp}. Valid for 5 minutes. Do not share this code.\n\n@${domain} #${otp}`,
    });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      }
    );
    if (!res.ok) {
      throw new Error('SMS_DELIVERY_FAILED');
    }
    return { channel: 'twilio' };
  }

  if (isSandboxOtpAllowed(originHost)) {
    return { channel: 'sandbox', sandboxOtp: otp };
  }

  throw new Error('SMS_PROVIDER_NOT_CONFIGURED');
}

export interface GstinVerificationLookupResult {
  valid: boolean;
  gstin: string;
  gstinMasked: string;
  embeddedPan?: string;
  verificationStatus: TaxVerificationStatus;
  verificationSource: VerificationSource;
  legalName: string;
  tradeName: string;
  gstStatus: string;
  stateCode: string;
  stateName: string;
  constitution: string;
  registeredAddress: string;
  registrationDate?: string;
  detectedPincode?: string;
  notice?: string;
  errorCode?: string;
}

export async function verifyGstinWithProvider(rawGstin: string): Promise<GstinVerificationLookupResult> {
  const checked = validateGstin(rawGstin);
  if (!checked.valid) {
    return {
      valid: false,
      gstin: checked.gstin,
      gstinMasked: maskGstin(checked.gstin),
      embeddedPan: checked.embeddedPan,
      verificationStatus: 'FAILED',
      verificationSource: 'checksum_and_review',
      legalName: '',
      tradeName: '',
      gstStatus: '',
      stateCode: checked.stateCode || '',
      stateName: checked.stateName || '',
      constitution: checked.constitution || '',
      registeredAddress: '',
      errorCode: checked.errorCode || 'INVALID_GSTIN',
    };
  }

  const apiUrl = process.env.GST_VERIFICATION_API_URL?.trim();
  const apiKey = process.env.GST_VERIFICATION_API_KEY?.trim();

  if (apiUrl && apiKey) {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'x-api-key': apiKey,
      },
      body: JSON.stringify({ gstin: checked.gstin }),
    });
    if (!res.ok) {
      return {
        valid: true,
        gstin: checked.gstin,
        gstinMasked: maskGstin(checked.gstin),
        embeddedPan: checked.embeddedPan,
        verificationStatus: 'PENDING_PROVIDER',
        verificationSource: 'checksum_and_review',
        legalName: '',
        tradeName: '',
        gstStatus: 'Pending Verification',
        stateCode: checked.stateCode!,
        stateName: checked.stateName!,
        constitution: checked.constitution!,
        registeredAddress: '',
        notice: 'Live GST verification service did not respond. Format & checksum are valid; please review/confirm details for verification.',
      };
    }
    const payload = (await res.json()) as Record<string, unknown>;
    const record = (payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : payload) as Record<string, unknown>;
    const legalName = String(record.legalName || record.lgnm || '').trim();
    const tradeName = String(record.tradeName || record.tradeNam || legalName || '').trim();
    const gstStatus = String(record.status || record.sts || 'Active').trim();
    const registeredAddress = String(record.address || record.pradr || '').trim();
    const registrationDate = String(record.rgdt || record.registrationDate || '').trim() || undefined;
    const detectedPincode = extractPincodeFromAddress(registeredAddress) || undefined;

    return {
      valid: true,
      gstin: checked.gstin,
      gstinMasked: maskGstin(checked.gstin),
      embeddedPan: checked.embeddedPan,
      verificationStatus: legalName ? 'VERIFIED' : 'PENDING_PROVIDER',
      verificationSource: 'authorized_api',
      legalName,
      tradeName,
      gstStatus,
      stateCode: checked.stateCode!,
      stateName: checked.stateName!,
      constitution: String(record.constitution || record.ctb || checked.constitution || '').trim(),
      registeredAddress,
      registrationDate,
      detectedPincode,
    };
  }

  return {
    valid: true,
    gstin: checked.gstin,
    gstinMasked: maskGstin(checked.gstin),
    embeddedPan: checked.embeddedPan,
    verificationStatus: 'PENDING_PROVIDER',
    verificationSource: 'checksum_and_review',
    legalName: '',
    tradeName: '',
    gstStatus: 'Pending Portal Sync',
    stateCode: checked.stateCode!,
    stateName: checked.stateName!,
    constitution: checked.constitution!,
    registeredAddress: '',
    notice:
      'GSTIN format, state code, embedded PAN, and check digit are verified. External GST portal API credentials are not configured in this environment, so please confirm your business name & address for admin verification.',
  };
}

export interface PanVerificationLookupResult {
  valid: boolean;
  pan: string;
  panMasked: string;
  verificationStatus: TaxVerificationStatus;
  verificationSource: VerificationSource;
  registeredName: string;
  panEntityType: string;
  notice?: string;
  errorCode?: string;
}

export async function verifyPanWithProvider(rawPan: string): Promise<PanVerificationLookupResult> {
  const checked = validatePan(rawPan);
  if (!checked.valid) {
    return {
      valid: false,
      pan: checked.pan,
      panMasked: maskPan(checked.pan),
      verificationStatus: 'FAILED',
      verificationSource: 'checksum_and_review',
      registeredName: '',
      panEntityType: '',
      errorCode: checked.errorCode || 'INVALID_PAN',
    };
  }

  const apiUrl = process.env.PAN_VERIFICATION_API_URL?.trim();
  const apiKey = process.env.PAN_VERIFICATION_API_KEY?.trim();

  if (apiUrl && apiKey) {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'x-api-key': apiKey,
      },
      body: JSON.stringify({ pan: checked.pan }),
    });
    if (res.ok) {
      const payload = (await res.json()) as Record<string, unknown>;
      const record = (payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : payload) as Record<string, unknown>;
      const registeredName = String(record.registeredName || record.full_name || record.name || '').trim();
      return {
        valid: true,
        pan: checked.pan,
        panMasked: maskPan(checked.pan),
        verificationStatus: registeredName ? 'VERIFIED' : 'PENDING_PROVIDER',
        verificationSource: 'authorized_api',
        registeredName,
        panEntityType: checked.entityType!,
      };
    }
  }

  return {
    valid: true,
    pan: checked.pan,
    panMasked: maskPan(checked.pan),
    verificationStatus: 'PENDING_PROVIDER',
    verificationSource: 'checksum_and_review',
    registeredName: '',
    panEntityType: checked.entityType!,
    notice:
      'PAN format and taxpayer category verified. Automated PAN registry lookup is not configured in this environment — enter the exact name printed on your PAN card for review.',
  };
}

export interface GstinByPanAssistResult {
  pan: string;
  entityType: string;
  providerConfigured: boolean;
  gstins: Array<{ gstin: string; stateName: string; status: string; legalName?: string }>;
  officialPortalUrl: string;
}

export async function assistGstinByPan(rawPan: string): Promise<GstinByPanAssistResult | null> {
  const checked = validatePan(rawPan);
  if (!checked.valid) return null;

  const searchUrl = process.env.GST_PAN_SEARCH_API_URL?.trim();
  const apiKey = process.env.GST_VERIFICATION_API_KEY?.trim();
  const officialPortalUrl = 'https://services.gst.gov.in/services/searchtpbypan';

  if (searchUrl && apiKey) {
    try {
      const res = await fetch(searchUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'x-api-key': apiKey,
        },
        body: JSON.stringify({ pan: checked.pan }),
      });
      if (res.ok) {
        const data = (await res.json()) as { gstins?: Array<{ gstin: string; stateName?: string; status?: string; legalName?: string }> };
        const list = Array.isArray(data.gstins) ? data.gstins : [];
        return {
          pan: checked.pan,
          entityType: checked.entityType!,
          providerConfigured: true,
          gstins: list.map((item) => ({
            gstin: item.gstin,
            stateName: item.stateName || '',
            status: item.status || 'Active',
            legalName: item.legalName,
          })),
          officialPortalUrl,
        };
      }
    } catch {
      // Fall through to official portal guidance.
    }
  }

  return {
    pan: checked.pan,
    entityType: checked.entityType!,
    providerConfigured: false,
    gstins: [],
    officialPortalUrl,
  };
}
