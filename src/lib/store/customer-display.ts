/**
 * Strips trailing or standalone 12–13 digit EAN/GS1 barcodes from display titles
 * without mutating stored Firestore product titles.
 */
export function stripBarcodeFromTitle(value: string | null | undefined): string {
  return (value || '')
    .replace(/(?:^|\s)[(\[-]*\d{12,13}[)\]]*(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:._,\-\/]+|[\s:._,\-\/]+$/g, '')
    .trim();
}

export function sanitizeCustomerDisplayLabel(
  value: string | null | undefined,
  fallback: string
): string {
  const cleaned = stripBarcodeFromTitle(
    (value || '')
      .replace(/\bcustom-incomplete-sku\b/gi, '')
      .replace(/\bseed-master-[a-z0-9]+(?:[-_][a-z0-9]+)*\b/gi, '')
  );

  return cleaned || fallback;
}
