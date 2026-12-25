import { adminDb } from '@/lib/firebase/admin';
import { resolveServerProductImage } from '@/lib/media/product-images.server';
import {
  normalizeBarcode,
  type BarcodeLookupResult,
  type OpenApiBarcodeDraft,
} from './types';

export {
  normalizeBarcode,
  type BarcodeLookupResult,
  type BarcodeNotFoundResult,
  type MasterBarcodeMatch,
  type OpenApiBarcodeDraft,
} from './types';

const OPEN_API_TIMEOUT_MS = 5000;

interface OpenFactsApiResponse {
  status?: number;
  product?: {
    product_name?: string;
    product_name_en?: string;
    brands?: string;
    quantity?: string;
    image_front_small_url?: string;
    image_front_thumb_url?: string;
    image_small_url?: string;
    image_thumb_url?: string;
    image_url?: string;
  };
}

async function fetchOpenFactsProduct(
  code: string,
  provider: 'openfoodfacts' | 'openbeautyfacts'
): Promise<OpenApiBarcodeDraft | null> {
  const host =
    provider === 'openfoodfacts'
      ? 'https://world.openfoodfacts.org'
      : 'https://world.openbeautyfacts.org';
  const url = `${host}/api/v2/product/${encodeURIComponent(
    code
  )}.json?fields=product_name,product_name_en,brands,quantity,image_front_small_url,image_front_thumb_url,image_small_url,image_thumb_url,image_url`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPEN_API_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HyloDirect/1.0 (https://hylodirect.vercel.app)',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as OpenFactsApiResponse;
    if (payload?.status !== 1 || !payload.product) return null;

    const p = payload.product;
    const name = String(p.product_name_en || p.product_name || '').trim();
    const brand = String(p.brands || '')
      .split(',')[0]
      ?.trim() || '';
    const quantity = String(p.quantity || '').trim();
    const thumbnailUrl = String(
      p.image_front_small_url ||
        p.image_front_thumb_url ||
        p.image_small_url ||
        p.image_thumb_url ||
        p.image_url ||
        ''
    ).trim();

    if (!name && !brand) return null;

    return {
      source: 'open_api',
      barcode: code,
      provider,
      draft: {
        name: name || brand,
        brand,
        quantity,
        thumbnailUrl,
      },
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 3-step barcode lookup waterfall:
 * 1. Firestore `master_items` exact barcode match (`limit(1)`).
 * 2. OpenFoodFacts -> OpenBeautyFacts (5s timeout each), returned as editable draft (never auto-saved).
 * 3. `{ source: 'not_found', barcode }`.
 */
export async function lookupProductByBarcode(rawCode: string): Promise<BarcodeLookupResult> {
  const code = normalizeBarcode(rawCode);
  if (!code || code.length < 6 || code.length > 18) {
    return { source: 'not_found', barcode: code };
  }

  // Step 1: Query Firestore master_items by normalized digits-only barcode
  try {
    const snap = await adminDb
      .collection('master_items')
      .where('barcode', '==', code)
      .limit(1)
      .get();

    if (!snap.empty) {
      const doc = snap.docs[0];
      const data = doc.data();
      if (data.isDeleted !== true && data.isActive !== false) {
        const nameObj = (data.name as { en?: string; kn?: string } | undefined) || {};
        const nameEn = String(nameObj.en || data.nameEn || doc.id).trim();
        const nameKn = String(nameObj.kn || data.nameKn || '').trim();
        const mrp = Number(data.suggestedMrp ?? data.mrp ?? data.price ?? 0) || 0;
        const suggestedSellingPrice =
          Number(data.suggestedSellingPrice ?? data.price ?? data.mrp ?? 0) || mrp;

        return {
          source: 'master',
          barcode: code,
          masterItem: {
            id: doc.id,
            nameEn,
            nameKn,
            brand: String(data.brand || '').trim(),
            unit: String(data.unit || data.packSize || '').trim(),
            categoryId: String(data.categoryId || '').trim(),
            imageUrl: resolveServerProductImage(
              doc.id,
              typeof data.imageUrl === 'string' ? data.imageUrl : '',
              'medium'
            ),
            mrp,
            suggestedSellingPrice,
          },
        };
      }
    }
  } catch (err) {
    console.warn('[barcode/lookup] Master query failed, continuing waterfall:', err);
  }

  // Step 2: OpenFoodFacts -> OpenBeautyFacts (5s timeout, review-only draft)
  const offMatch = await fetchOpenFactsProduct(code, 'openfoodfacts');
  if (offMatch) return offMatch;

  const obfMatch = await fetchOpenFactsProduct(code, 'openbeautyfacts');
  if (obfMatch) return obfMatch;

  // Step 3: Not found
  return {
    source: 'not_found',
    barcode: code,
  };
}
