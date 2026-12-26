import { isValidUpiId } from '@/lib/verification/indian-tax';

export { isValidUpiId };

export function isValidUtrLast4(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[0-9]{4}$/.test(raw.trim());
}

export function isValidTwelveDigitUtr(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[0-9]{12}$/.test(raw.trim());
}

/**
 * Validates that an image URL came from our signed Cloudinary upload endpoint (`res.cloudinary.com/.../hylodirect/...`).
 * Rejects arbitrary external domains or non-HTTPS URLs.
 */
export function isTrustedCloudinaryUrl(
  raw: unknown,
  configuredCloudName?: string
): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
      return false;
    }
    const cleanCloud = (configuredCloudName || '').trim();
    if (cleanCloud) {
      if (!parsed.pathname.startsWith(`/${cleanCloud}/image/upload/`)) {
        return false;
      }
    } else if (!/^\/[^/]+\/image\/upload\//.test(parsed.pathname)) {
      return false;
    }
    return parsed.pathname.includes('/hylodirect/');
  } catch {
    return false;
  }
}

export function sanitizeTrustedCloudinaryUrl(
  raw: unknown,
  configuredCloudName?: string
): string | null {
  if (!isTrustedCloudinaryUrl(raw, configuredCloudName)) return null;
  return raw.trim();
}

export function getConfiguredCloudinaryCloudName(): string {
  const direct = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  if (direct) return direct;
  const cloudinaryUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (cloudinaryUrl.startsWith('cloudinary://')) {
    try {
      return (new URL(cloudinaryUrl).hostname || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export const isTrustedCloudinaryScreenshotUrl = isTrustedCloudinaryUrl;

/**
 * Formats a clean human-readable UPI transaction note (`tn=`) for customer orders:
 * prefers `Order <shortOrderNumber>` (e.g. `Order HD-1042` / `Order A01`), falling back
 * to the last 6 chars of the Firestore doc ID — never exposing the raw 20-char ID.
 */
export function formatStoreUpiPaymentNote(params: {
  orderId: string;
  orderNumber?: string | null;
}): string {
  const shortNo = typeof params.orderNumber === 'string' ? params.orderNumber.trim() : '';
  if (shortNo) {
    return `Order ${shortNo}`.slice(0, 80);
  }
  const cleanId = typeof params.orderId === 'string' ? params.orderId.trim() : '';
  const fallbackRef = cleanId.slice(-6).toUpperCase();
  return fallbackRef ? `Order ${fallbackRef}` : 'Order HyloDirect';
}

/**
 * Builds a validated direct UPI payment deep-link (`upi://pay?...`).
 * Returns null if the store UPI ID is invalid or payable amount is <= 0.
 */
export function buildStoreUpiDeepLink(params: {
  upiId: string | null | undefined;
  storeName: string | null | undefined;
  payableAmount: number;
  orderId: string;
  orderNumber?: string | null;
}): string | null {
  const cleanUpi = typeof params.upiId === 'string' ? params.upiId.trim() : '';
  if (!cleanUpi || !isValidUpiId(cleanUpi)) {
    return null;
  }

  const amount = Number(params.payableAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const cleanOrderId = typeof params.orderId === 'string' ? params.orderId.trim() : '';
  if (!cleanOrderId && !params.orderNumber) {
    return null;
  }

  const cleanStoreName =
    typeof params.storeName === 'string' && params.storeName.trim()
      ? params.storeName.trim().slice(0, 80)
      : 'HyloDirect Store';

  const formattedAmount = amount.toFixed(2);
  const cleanNote = formatStoreUpiPaymentNote({
    orderId: cleanOrderId,
    orderNumber: params.orderNumber,
  });
  return `upi://pay?pa=${cleanUpi}&pn=${encodeURIComponent(cleanStoreName)}&am=${formattedAmount}&cu=INR&tn=${encodeURIComponent(cleanNote)}`;
}

/**
 * Builds a validated HyloDirect platform UPI deep-link for seller Dues or Plan payments.
 */
export function buildPlatformUpiDeepLink(params: {
  upiId: string | null | undefined;
  upiName?: string | null;
  amount: number;
  purpose: 'DUES' | 'PLAN';
  storeId: string;
}): string | null {
  const cleanUpi = typeof params.upiId === 'string' ? params.upiId.trim() : '';
  if (!cleanUpi || !isValidUpiId(cleanUpi)) {
    return null;
  }

  const amount = Number(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const cleanStoreId = typeof params.storeId === 'string' ? params.storeId.trim() : '';
  if (!cleanStoreId) {
    return null;
  }

  const cleanName =
    typeof params.upiName === 'string' && params.upiName.trim()
      ? params.upiName.trim().slice(0, 80)
      : 'HyloDirect';

  const note = `${params.purpose}-${cleanStoreId}`.slice(0, 80);
  return `upi://pay?pa=${cleanUpi}&pn=${encodeURIComponent(cleanName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
}
