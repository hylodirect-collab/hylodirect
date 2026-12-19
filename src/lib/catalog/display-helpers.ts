export interface LowStockBadgeInfo {
  text: string;
  tone: 'out' | 'critical' | 'low';
}

/**
 * Computes a customer-facing stock badge ONLY when stock is out (0) or strictly < 10.
 * Returns null when stock >= 10 or unknown so high-inventory cards stay uncluttered.
 */
export function getLowStockBadge(
  stockQty: number | undefined,
  inStock: boolean,
  locale: 'en' | 'kn'
): LowStockBadgeInfo | null {
  const isKn = locale === 'kn';
  if (!inStock || stockQty === 0) {
    return {
      text: isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of stock',
      tone: 'out',
    };
  }
  if (typeof stockQty !== 'number' || !Number.isFinite(stockQty) || stockQty < 0) {
    return null;
  }
  if (stockQty >= 10) {
    return null;
  }
  if (stockQty <= 3) {
    return {
      text: isKn ? `ತ್ವರೆ ಮಾಡಿ, ಕೇವಲ ${stockQty} ಬಾಕಿ!` : `Hurry, only ${stockQty} left!`,
      tone: 'critical',
    };
  }
  return {
    text: isKn ? `ತ್ವರೆ ಮಾಡಿ, ಕೇವಲ ${stockQty} ಬಾಕಿ` : `Hurry, only ${stockQty} left`,
    tone: 'low',
  };
}

/**
 * Normalizes unit strings into clean standard customer labels (ml, L, g, kg, pcs, pack).
 */
export function formatStandardUnit(rawUnit: string | undefined | null): string {
  const cleaned = String(rawUnit || '').trim();
  if (!cleaned) return '';

  return cleaned
    .replace(/\b(litres?|liters?|ltrs?|ltr)\b/gi, 'L')
    .replace(/(?<=\d)\s*l\b/gi, ' L')
    .replace(/\b(millilitres?|milliliters?|mls?)\b/gi, 'ml')
    .replace(/\b(kilograms?|kgs?)\b/gi, 'kg')
    .replace(/\b(grams?|grms?|gms?|gm)\b/gi, 'g')
    .replace(/\b(pieces?|pcs?|pc)\b/gi, 'pcs')
    .replace(/\b(packets?|packs?|pkts?|pkt)\b/gi, 'pack')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalUnitKey(value: string): string {
  return formatStandardUnit(value)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9.]/g, '');
}

/**
 * Returns false when the product title already ends with the same normalized unit/size
 * (e.g. "Fortune Oil 1 L" or "Fortune Oil (1L)") so the unit is never duplicated.
 */
export function shouldShowUnitLabel(
  title: string | undefined | null,
  unit: string | undefined | null
): boolean {
  const normalizedUnit = formatStandardUnit(unit);
  if (!normalizedUnit) return false;
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return true;

  const unitKey = canonicalUnitKey(normalizedUnit);
  if (!unitKey) return false;

  const titleStripped = canonicalUnitKey(
    cleanTitle.replace(/[\(\)\[\]\-–—]+$/g, '').trim()
  );
  if (titleStripped.endsWith(unitKey)) {
    return false;
  }

  return true;
}
