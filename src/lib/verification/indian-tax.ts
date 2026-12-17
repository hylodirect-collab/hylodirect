import { createHash } from 'node:crypto';
import type { GstEligibilityOutcome } from '@/types/seller-onboarding';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const INDIAN_MOBILE_REGEX = /^[6-9][0-9]{9}$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (Old)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
};

export const PAN_ENTITY_CODES: Record<string, string> = {
  P: 'Individual / Sole Proprietor',
  C: 'Private / Public Limited Company',
  H: 'Hindu Undivided Family (HUF)',
  F: 'Partnership Firm / LLP',
  A: 'Association of Persons (AOP)',
  T: 'Trust',
  B: 'Body of Individuals (BOI)',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
  G: 'Government',
};

export function normalizeIndianMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(-10);
}

export function isValidIndianMobile(raw: string): boolean {
  const normalized = normalizeIndianMobile(raw);
  return INDIAN_MOBILE_REGEX.test(normalized);
}

export function maskMobile(mobile: string): string {
  const clean = normalizeIndianMobile(mobile);
  if (clean.length !== 10) return '******';
  return `${clean.slice(0, 2)}******${clean.slice(8)}`;
}

export function normalizePan(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function normalizeGstin(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
}

export function maskPan(pan: string): string {
  const clean = normalizePan(pan);
  if (clean.length !== 10) return '**********';
  return `${clean.slice(0, 3)}****${clean.slice(7)}`;
}

export function maskGstin(gstin: string): string {
  const clean = normalizeGstin(gstin);
  if (clean.length !== 15) return '***************';
  return `${clean.slice(0, 4)}*******${clean.slice(11)}`;
}

export function hashTaxIdentifier(type: 'gstin' | 'pan' | 'phone', value: string): string {
  const pepper = process.env.TAX_HASH_PEPPER || process.env.FIREBASE_PROJECT_ID || 'hylodirect';
  return `${type}_${createHash('sha256').update(`${pepper}:${type}:${value}`).digest('hex')}`;
}

export function computeGstinCheckDigit(gstin14: string): string | null {
  if (gstin14.length !== 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARSET.indexOf(gstin14[i]);
    if (codePoint === -1) return null;
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  return GSTIN_CHARSET[checkCodePoint] ?? null;
}

export interface PanValidationResult {
  valid: boolean;
  pan: string;
  entityCode?: string;
  entityType?: string;
  errorCode?: 'LENGTH' | 'FORMAT' | 'ENTITY_CODE';
}

export function validatePan(rawPan: string): PanValidationResult {
  const pan = normalizePan(rawPan);
  if (pan.length !== 10) {
    return { valid: false, pan, errorCode: 'LENGTH' };
  }
  if (!PAN_REGEX.test(pan)) {
    return { valid: false, pan, errorCode: 'FORMAT' };
  }
  const entityCode = pan[3];
  const entityType = PAN_ENTITY_CODES[entityCode];
  if (!entityType) {
    return { valid: false, pan, entityCode, errorCode: 'ENTITY_CODE' };
  }
  return { valid: true, pan, entityCode, entityType };
}

export interface GstinValidationResult {
  valid: boolean;
  gstin: string;
  stateCode?: string;
  stateName?: string;
  embeddedPan?: string;
  constitution?: string;
  expectedCheckDigit?: string;
  errorCode?: 'LENGTH' | 'FORMAT' | 'STATE_CODE' | 'EMBEDDED_PAN' | 'CHECKSUM';
}

export function validateGstin(rawGstin: string): GstinValidationResult {
  const gstin = normalizeGstin(rawGstin);
  if (gstin.length !== 15) {
    return { valid: false, gstin, errorCode: 'LENGTH' };
  }
  if (!GSTIN_REGEX.test(gstin)) {
    return { valid: false, gstin, errorCode: 'FORMAT' };
  }
  const stateCode = gstin.slice(0, 2);
  const stateName = GST_STATE_CODES[stateCode];
  if (!stateName) {
    return { valid: false, gstin, stateCode, errorCode: 'STATE_CODE' };
  }
  const embeddedPan = gstin.slice(2, 12);
  const panResult = validatePan(embeddedPan);
  if (!panResult.valid) {
    return { valid: false, gstin, stateCode, stateName, embeddedPan, errorCode: 'EMBEDDED_PAN' };
  }
  const expectedCheckDigit = computeGstinCheckDigit(gstin.slice(0, 14));
  if (!expectedCheckDigit || gstin[14] !== expectedCheckDigit) {
    return {
      valid: false,
      gstin,
      stateCode,
      stateName,
      embeddedPan,
      constitution: panResult.entityType,
      expectedCheckDigit: expectedCheckDigit ?? undefined,
      errorCode: 'CHECKSUM',
    };
  }
  return {
    valid: true,
    gstin,
    stateCode,
    stateName,
    embeddedPan,
    constitution: panResult.entityType,
    expectedCheckDigit,
  };
}

export function extractPincodeFromAddress(address: string): string | null {
  const match = address.match(/\b([1-9][0-9]{5})\b/);
  return match ? match[1] : null;
}

export function evaluateNonGstEligibility(input: {
  turnoverBand: 'under_limit' | 'unsure' | 'above_limit';
  supplyScope: 'intra_state' | 'unsure' | 'inter_state';
  notCompulsoryCategory: boolean;
}): GstEligibilityOutcome {
  if (
    input.turnoverBand === 'above_limit' ||
    input.supplyScope === 'inter_state' ||
    !input.notCompulsoryCategory
  ) {
    return 'GST_REQUIRED';
  }
  if (input.turnoverBand === 'unsure' || input.supplyScope === 'unsure') {
    return 'NEEDS_REVIEW';
  }
  return 'ELIGIBLE_NON_GST';
}

export function isValidUpiId(upiId: string): boolean {
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(upiId.trim());
}
