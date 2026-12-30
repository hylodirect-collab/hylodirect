/**
 * Write-path guard rejecting inline `data:image/...` base64 payloads from being
 * persisted into Firestore documents. Client-side-only previews (e.g. Canvas PNG
 * export blobs / data URLs) never pass through Firestore write APIs.
 */
export const INLINE_BASE64_IMAGE_ERROR =
  'Inline base64 images (data:image/...) cannot be saved to Firestore. Please upload images via /api/v1/media/upload first.';

export function isInlineBase64Image(value: unknown): boolean {
  return typeof value === 'string' && /^\s*data:image\//i.test(value);
}

/**
 * Recursively checks an unknown payload (up to bounded depth) and returns the
 * first dotted field path containing a raw `data:image/...` string, or `null`.
 */
export function findInlineBase64ImagePath(
  value: unknown,
  prefix = '',
  depth = 0
): string | null {
  if (depth > 6 || value === null || value === undefined) return null;
  if (typeof value === 'string') {
    return isInlineBase64Image(value) ? prefix || 'image' : null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findInlineBase64ImagePath(value[i], `${prefix}[${i}]`, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      const nextPath = prefix ? `${prefix}.${key}` : key;
      const hit = findInlineBase64ImagePath(nested, nextPath, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}
