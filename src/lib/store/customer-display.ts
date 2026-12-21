export function sanitizeCustomerDisplayLabel(
  value: string | null | undefined,
  fallback: string
): string {
  const label = (value || '')
    .replace(/\bcustom-incomplete-sku\b/gi, '')
    .replace(/\bseed-master-[a-z0-9]+(?:[-_][a-z0-9]+)*\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:._/-]+|[\s:._/-]+$/g, '')
    .trim();

  return label || fallback;
}
