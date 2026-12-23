const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Formats an INR amount consistently as `₹1,091` (no `INR ` prefix, Indian digit grouping).
 */
export function formatInr(amount: number | null | undefined, options?: { showDecimals?: boolean }): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  const rounded = options?.showDecimals ? num : Math.round(num);
  const abs = Math.abs(rounded);
  const formatted = options?.showDecimals
    ? inrDecimalFormatter.format(abs)
    : inrFormatter.format(abs);
  return rounded < 0 ? `−₹${formatted}` : `₹${formatted}`;
}

/**
 * Simple EN/KN pluralization helper for item counts (`1 item` / `3 items`).
 */
export function formatItemCount(count: number, locale: 'en' | 'kn'): string {
  const safe = Math.max(0, Math.floor(Number(count) || 0));
  if (locale === 'kn') {
    return `${safe} ${safe === 1 ? 'ವಸ್ತು' : 'ವಸ್ತುಗಳು'}`;
  }
  return `${safe} ${safe === 1 ? 'item' : 'items'}`;
}
