import type { PlatformSettingsAuditLog } from '@/types/platform';

const LABEL_VALUE_MAP: Record<string, Record<string, string>> = {
  glowIntensity: { off: 'Off', low: 'Low', medium: 'Medium' },
  accentToken: {
    navy_amber: 'Navy & Amber',
    emerald_gold: 'Emerald & Gold',
    indigo_sky: 'Indigo & Sky',
    crimson_warm: 'Crimson & Warm',
  },
  cardElevation: { flat: 'Flat', soft: 'Soft', elevated: 'Elevated' },
  customerBgTheme: {
    shiggaon_ivory: 'Shiggaon Ivory',
    smart_mesh: 'Shiggaon Ivory',
    warm_market_mesh: 'Warm Market Mesh',
    warm_saffron: 'Warm Market Mesh',
    fresh_mint: 'Fresh Mint Gradient',
    festival_soft_glow: 'Festival Soft Glow',
    clean_slate: 'Clean Slate',
    classic_paper: 'Classic Paper',
    crisp_minimal: 'Classic Paper',
  },
  sellerBgTheme: {
    merchant_slate: 'Merchant Slate',
    trust_blue_mist: 'Trust Blue Mist',
    warm_cream: 'Warm Cream',
    clean_minimal: 'Clean Minimal',
    fresh_green_accent: 'Fresh Green Accent',
  },
  mode: {
    auto: 'Auto',
    full: 'Full Choreography',
    reduced: 'Reduced Fade',
    instant: 'Instant Skip',
  },
  phoneOtpProvider: {
    firebase: 'Firebase Phone Auth (Shared Shortcode)',
    msg91: 'MSG91 (DLT Sender HYLODR)',
    fast2sms: 'Fast2SMS (DLT Sender HYLODR)',
    none: 'Disabled (None)',
    wa_assisted: 'WhatsApp / Manual Assisted',
  },
  runnerEnabled: { true: 'Enabled', false: 'Disabled' },
  storeDeliveryEnabled: { true: 'Enabled', false: 'Disabled' },
  selfPickupEnabled: { true: 'Enabled', false: 'Disabled' },
};

const FIELD_LABEL_MAP: Record<string, string> = {
  minProductsBeforeSubmission: 'Min Products Before Submission',
  requireStoreLogoAndBanner: 'Require Store Logo & Banner',
  requireBankDetails: 'Require Bank Details',
  requireProductApproval: 'Require Product Approval',
  requireNewSkuReview: 'Require New SKU Review',
  autoSyncMasterUpdatesToSeller: 'Auto-Sync Master Updates',
  maxImageSizeMb: 'Max Upload Size (MB)',
  maxImagesPerProduct: 'Max Images / Product',
  trashRetentionDays: 'Trash Retention (Days)',
  sessionDurationDays: 'Persistent Session Duration (Days)',
  platformFeeInr: 'Customer Platform Fee (₹)',
  allowedImageMimeTypes: 'Allowed Image MIME Types',
  glowIntensity: 'Glow Intensity',
  accentToken: 'Accent Palette',
  cardElevation: 'Card Elevation',
  animatedPendingHighlights: 'Animated KPI Highlights',
  customerBgTheme: 'Customer Smart Background',
  sellerBgTheme: 'Seller Console Background',
  enabled: 'Launch Animation Enabled',
  mode: 'Launch Motion Mode',
  minDurationMs: 'Launch Min Duration (ms)',
  maxDurationMs: 'Launch Max Duration (ms)',
  maxPendingDuesInr: 'Auto-Suspend Dues Threshold (₹)',
  autoPauseOnHighCancellations: 'Cancellation Review Threshold',
  storeSubmittedTitle: 'Template: Store Submitted',
  storeApprovedTitle: 'Template: Store Approved',
  storeChangesTitle: 'Template: Changes Requested',
  skuApprovedTitle: 'Template: New Master SKU Approved',
  skuMatchedTitle: 'Template: SKU Matched to Master',
  supportPhone: 'Support Phone',
  supportEmail: 'Support Email',
  aboutEn: 'About Us Copy',
  termsEn: 'Terms & Conditions Copy',
  privacyEn: 'Privacy Policy Copy',
  refundEn: 'Refund Policy Copy',
  helpEn: 'Help & Support Copy',
  footerCreditCopy: 'Footer Credit Copy',
  verticalTemplateDefaults: 'Vertical Default Store Templates',
  priceCompareMarketplaces: 'Price Comparison Marketplaces',
  hotels_tiffins: 'Default Template: Hotels & Tiffins',
  kirana_groceries: 'Default Template: Kirana & Groceries',
  dairy_bakery: 'Default Template: Dairy & Bakery',
  farm_fresh: 'Default Template: Farm Fresh Produce',
  pharmacy_health: 'Default Template: Pharmacy & Health',
  hardware_electricals: 'Default Template: Hardware & Electricals',
  stationery_books: 'Default Template: Stationery & Books',
  home_general: 'Default Template: Home & General',
  'verification.phoneOtpEnabled': 'Phone OTP Enabled',
  'verification.phoneOtpProvider': 'Phone OTP Provider',
  'verification.enforceCustomerOtpOnCheckout': 'Require Customer OTP at Checkout',
  'verification.otpLength': 'OTP Length',
  'verification.otpExpirySeconds': 'OTP Expiry (Seconds)',
  'verification.resendCooldownSeconds': 'OTP Resend Cooldown (Seconds)',
  'verification.maxVerificationAttempts': 'OTP Verification Attempts',
  'verification.dailySendLimit': 'Daily OTP Send Limit',
  'verification.hourlySendLimit': 'Hourly OTP Send Limit',
  'fulfillment.runnerEnabled': 'HyloDirect Runner',
  'fulfillment.storeDeliveryEnabled': 'Store-Owned Delivery',
  'fulfillment.selfPickupEnabled': 'Self-Pickup',
  'fulfillment.runnerNote': 'Runner Note',
  'fulfillment.defaultPickupPrepMinutes': 'Default Pickup Prep Time (Minutes)',
  'fulfillment.defaultDeliveryFee': 'Default Store Delivery Fee',
  'fulfillment.defaultFreeDeliveryMinCart': 'Default Free-Delivery Minimum Cart',
};

function formatScalar(fieldKey: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Empty';
  if (Array.isArray(value)) return value.join(', ') || 'None';
  const str = String(value);
  const mapped = LABEL_VALUE_MAP[fieldKey.split('.').pop() || fieldKey]?.[str];
  if (mapped) return mapped;
  if (typeof value === 'boolean') return value ? 'Enabled' : 'Disabled';
  return str.length > 64 ? `${str.slice(0, 61)}...` : str;
}

export interface HumanAuditChangeRow {
  label: string;
  before: string;
  after: string;
}

export function formatSettingsAuditLog(log: PlatformSettingsAuditLog): HumanAuditChangeRow[] {
  const prev = log.previousValue;
  const next = log.nextValue;

  if (
    prev &&
    next &&
    typeof prev === 'object' &&
    typeof next === 'object' &&
    !Array.isArray(prev) &&
    !Array.isArray(next)
  ) {
    const prevObj = prev as Record<string, unknown>;
    const nextObj = next as Record<string, unknown>;
    const keys = Array.from(new Set([...Object.keys(prevObj), ...Object.keys(nextObj)]));
    const rows: HumanAuditChangeRow[] = [];

    for (const k of keys) {
      if (JSON.stringify(prevObj[k]) !== JSON.stringify(nextObj[k])) {
        rows.push({
          label: FIELD_LABEL_MAP[k] || k,
          before: formatScalar(k, prevObj[k]),
          after: formatScalar(k, nextObj[k]),
        });
      }
    }

    if (rows.length > 0) return rows;
  }

  const label = FIELD_LABEL_MAP[log.settingKey] || log.settingKey;
  return [
    {
      label,
      before: formatScalar(log.settingKey, prev),
      after: formatScalar(log.settingKey, next),
    },
  ];
}
