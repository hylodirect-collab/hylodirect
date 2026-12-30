import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { generateVisionJson, getPublicAiProviderStatus } from '@/lib/ai/provider';
import {
  getStoreAiQuotaSummary,
  recordStoreAiQuotaSuccess,
} from '@/lib/ai/quotas.server';
import {
  isLikelyPiiLine,
  matchParchiLinesToShelf,
  normalizeParchiUnit,
  parseParchiText,
  stripPiiFromText,
  type ParchLineExtracted,
  type ParchiShelfCandidate,
} from '@/lib/orders/parchi-parser';
import { resolveServerProductImage } from '@/lib/media/product-images.server';
import { logServerEvent } from '@/lib/observability/logger.server';
import type { StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';
export const maxDuration = 45;

const MAX_SLIP_BYTES = 6 * 1024 * 1024;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const PARCHI_VISION_SYSTEM_PROMPT = [
  'You transcribe handwritten or printed Indian grocery slips (parchi) written in English, Kannada, Hindi, or Dakhni.',
  'PRIVACY RULE: Strictly IGNORE and EXCLUDE any phone numbers, email addresses, home addresses, street names, PIN codes, and personal names.',
  'Return strictly a JSON object: {"items": [{"rawText": "...", "normalizedName": "...", "qty": 1, "unit": "kg"}]}',
  'Rules:',
  '1. normalizedName: concise English product name (keep brand if written, e.g. "Toor Dal", "Aashirvaad Atta", "Amul Milk").',
  '2. qty: positive integer count (default 1). For fractional weights like 500g or 250ml, set qty=1 and put "500 g" / "250 ml" in unit.',
  '3. unit: normalized unit string ("kg", "g", "L", "ml", "pkt", "pcs", "dozen", or empty).',
  '4. If the slip is completely unreadable or contains no grocery items, return {"items": []}.',
].join('\n');

function mapStoreItemDoc(docId: string, data: Record<string, unknown>): ParchiShelfCandidate | null {
  if (data.isDeleted === true) return null;
  const status = String(data.status || 'APPROVED').toUpperCase();
  if (status === 'DRAFT' || status === 'REJECTED') return null;
  const nameObj =
    data.name && typeof data.name === 'object'
      ? (data.name as { en?: string; kn?: string })
      : { en: '', kn: '' };
  const nameEn = String(nameObj.en || '').trim();
  if (!nameEn) return null;
  const stockQty =
    typeof data.stockQty === 'number' && Number.isFinite(data.stockQty)
      ? Math.max(0, Math.floor(data.stockQty))
      : data.isAvailable === false
        ? 0
        : 25;
  const inStock = data.isAvailable !== false && stockQty > 0;
  const sellingPrice = Math.max(0, Number(data.sellingPrice) || 0);
  const mrp = Math.max(sellingPrice, Number(data.mrp) || sellingPrice);
  const rawImg =
    typeof data.imageUrl === 'string' && data.imageUrl.trim()
      ? data.imageUrl.trim()
      : Array.isArray(data.images) && typeof data.images[0] === 'string'
        ? data.images[0].trim()
        : '';

  return {
    id: docId,
    masterItemId: String(data.masterItemId || docId),
    nameEn,
    nameKn: String(nameObj.kn || nameEn).trim(),
    brand: typeof data.brand === 'string' ? data.brand.trim() : '',
    unit: String(data.unit || '').trim(),
    sellingPrice,
    mrp,
    stockQty,
    inStock,
    imageUrl: rawImg ? resolveServerProductImage(rawImg, 'thumb') : '',
    categoryId: typeof data.categoryId === 'string' ? data.categoryId : undefined,
  };
}

async function fetchStoreShelfCandidates(storeId: string): Promise<ParchiShelfCandidate[]> {
  const snap = await adminDb
    .collection('store_items')
    .where('storeId', '==', storeId)
    .limit(150)
    .get();
  const candidates: ParchiShelfCandidate[] = [];
  for (const doc of snap.docs) {
    const mapped = mapStoreItemDoc(doc.id, doc.data() as Record<string, unknown>);
    if (mapped) candidates.push(mapped);
  }
  return candidates;
}

function sanitizeExtractedItems(rawItems: unknown): ParchLineExtracted[] {
  if (!Array.isArray(rawItems)) return [];
  const out: ParchLineExtracted[] = [];
  for (const entry of rawItems) {
    if (out.length >= 40) break;
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawText = stripPiiFromText(String(obj.rawText || '')).slice(0, 120);
    const normalizedName = stripPiiFromText(String(obj.normalizedName || rawText)).slice(0, 100);
    if (!normalizedName || normalizedName.length < 2) continue;
    if (isLikelyPiiLine(normalizedName)) continue;
    const qtyRaw = Number(obj.qty);
    const qty = Number.isFinite(qtyRaw) ? Math.max(1, Math.min(99, Math.round(qtyRaw))) : 1;
    const unitRaw = String(obj.unit || '').trim();
    const unit = unitRaw ? normalizeParchiUnit(unitRaw) : '';
    out.push({
      rawText: rawText || normalizedName,
      normalizedName,
      qty,
      unit: unit.slice(0, 20),
    });
  }
  return out;
}

function getCacheDocRef(storeId: string, hashHex: string) {
  const safeStore = storeId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return adminDb.collection('system_limits').doc(`parchi_cache_${safeStore}_${hashHex.slice(0, 20)}`);
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    // Mode 1: Zero-cost deterministic Text Paste parse
    if (contentType.includes('application/json')) {
      const body = (await req.json()) as {
        storeId?: unknown;
        mode?: unknown;
        text?: unknown;
      };
      const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!storeId || storeId.includes('/')) {
        return NextResponse.json({ error: 'Valid storeId is required.' }, { status: 400 });
      }
      if (!rawText) {
        return NextResponse.json({ error: 'Please paste a grocery list first.' }, { status: 400 });
      }

      const storeSnap = await adminDb.collection('stores').doc(storeId).get();
      if (!storeSnap.exists) {
        return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
      }

      const lines = parseParchiText(rawText.slice(0, 4000));
      const shelf = await fetchStoreShelfCandidates(storeId);
      const matches = matchParchiLinesToShelf(lines, shelf);
      const storeData = (storeSnap.data() || {}) as StorePlanLike;
      const quota = await getStoreAiQuotaSummary(storeId, storeData);

      return NextResponse.json({
        mode: 'text',
        cached: false,
        aiUnavailable: false,
        lines,
        matches,
        shelfItems: shelf.map((s) => ({
          id: s.id,
          masterItemId: s.masterItemId,
          nameEn: s.nameEn,
          nameKn: s.nameKn,
          brand: s.brand || '',
          unit: s.unit,
          sellingPrice: s.sellingPrice,
          mrp: s.mrp,
          stockQty: s.stockQty,
          inStock: s.inStock,
          imageUrl: s.imageUrl,
          categoryId: s.categoryId,
        })),
        quota: {
          monthKey: quota.monthKey,
          plan: quota.plan,
          parchiScan: quota.parchiScan,
        },
      });
    }

    // Mode 2: In-memory compressed Photo Vision parse with SHA-256 cache + quota
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const storeId = String(form.get('storeId') || '').trim();
      const file = form.get('file');
      if (!storeId || storeId.includes('/')) {
        return NextResponse.json({ error: 'Valid storeId is required.' }, { status: 400 });
      }
      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'Please select a parchi slip photo.' }, { status: 400 });
      }
      if (file.size <= 0 || file.size > MAX_SLIP_BYTES) {
        return NextResponse.json(
          { error: 'Slip photo must be smaller than 6 MB.' },
          { status: 400 }
        );
      }

      const storeSnap = await adminDb.collection('stores').doc(storeId).get();
      if (!storeSnap.exists) {
        return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
      }
      const storeData = (storeSnap.data() || {}) as StorePlanLike;

      const sourceBuffer = Buffer.from(await file.arrayBuffer());
      const sourceMime = (file.type || 'image/webp').split(';')[0].trim() || 'image/webp';
      const imageHash = createHash('sha256')
        .update(storeId)
        .update(':')
        .update(sourceBuffer)
        .digest('hex');

      const cacheRef = getCacheDocRef(storeId, imageHash);
      const cacheSnap = await cacheRef.get();
      const nowMs = Date.now();
      const shelf = await fetchStoreShelfCandidates(storeId);
      const quota = await getStoreAiQuotaSummary(storeId, storeData);
      const provider = getPublicAiProviderStatus();

      // Instant Rs.0 cache hit — NEVER consumes quota
      if (cacheSnap.exists) {
        const expiresAtMs = Date.parse(String(cacheSnap.get('expiresAt') || ''));
        if (Number.isFinite(expiresAtMs) && expiresAtMs > nowMs) {
          const cachedLines = sanitizeExtractedItems(cacheSnap.get('lines'));
          const matches = matchParchiLinesToShelf(cachedLines, shelf);
          return NextResponse.json({
            mode: 'photo',
            cached: true,
            aiUnavailable: false,
            lines: cachedLines,
            matches,
            shelfItems: shelf,
            quota: {
              monthKey: quota.monthKey,
              plan: quota.plan,
              parchiScan: quota.parchiScan,
            },
          });
        }
      }

      if (quota.parchiScan.exceeded) {
        return NextResponse.json(
          {
            error: 'Monthly parchi photo scan limit reached.',
            code: 'AI_QUOTA_EXCEEDED',
            fallbackAvailable: true,
            quota: {
              monthKey: quota.monthKey,
              plan: quota.plan,
              parchiScan: quota.parchiScan,
            },
            provider: { provider: provider.provider, aiConfigured: provider.textConfigured },
          },
          { status: 429 }
        );
      }

      if (!provider.textConfigured) {
        return NextResponse.json({
          mode: 'photo',
          cached: false,
          aiUnavailable: true,
          lines: [],
          matches: [],
          shelfItems: shelf,
          quota: {
            monthKey: quota.monthKey,
            plan: quota.plan,
            parchiScan: quota.parchiScan,
          },
          provider: { provider: provider.provider, aiConfigured: false },
        });
      }

      const aiRes = await generateVisionJson<{ items?: unknown }>({
        systemPrompt: PARCHI_VISION_SYSTEM_PROMPT,
        userPrompt:
          'Transcribe the grocery items from this slip into JSON matching {"items":[{"rawText":"","normalizedName":"","qty":1,"unit":""}]}.',
        sourceBuffer,
        sourceMime,
        timeoutMs: 25000,
        maxOutputTokens: 900,
      });

      if (!aiRes.ok) {
        if (aiRes.reason === 'aiUnavailable') {
          return NextResponse.json({
            mode: 'photo',
            cached: false,
            aiUnavailable: true,
            lines: [],
            matches: [],
            shelfItems: shelf,
            quota: {
              monthKey: quota.monthKey,
              plan: quota.plan,
              parchiScan: quota.parchiScan,
            },
          });
        }
        logServerEvent('warn', 'parchi_vision_parse_failed', {
          provider: aiRes.provider,
          reason: aiRes.reason,
        });
        return NextResponse.json(
          {
            error: aiRes.message,
            code: aiRes.reason === 'timeout' ? 'UPSTREAM_TIMEOUT' : 'AI_UPSTREAM_ERROR',
            fallbackAvailable: true,
          },
          { status: aiRes.reason === 'timeout' ? 504 : 502 }
        );
      }

      const lines = sanitizeExtractedItems(aiRes.data.items);
      const matches = matchParchiLinesToShelf(lines, shelf);

      // Persist sanitized PII-free cache (7-day expiry checked on-read) — zero raw image stored
      const expiresAt = new Date(nowMs + CACHE_TTL_MS).toISOString();
      await cacheRef.set(
        {
          storeId,
          kind: 'parchi_cache',
          imageHash,
          lines,
          createdAt: new Date(nowMs).toISOString(),
          expiresAt,
        },
        { merge: true }
      );

      // Charge quota atomically ONLY on non-cached, successful AI Vision parse
      const nextQuota = await recordStoreAiQuotaSuccess(
        storeId,
        storeData,
        'parchiScan',
        'parchi_scan'
      );

      return NextResponse.json({
        mode: 'photo',
        cached: false,
        aiUnavailable: false,
        lines,
        matches,
        shelfItems: shelf,
        quota: {
          monthKey: nextQuota.monthKey,
          plan: nextQuota.plan,
          parchiScan: nextQuota.parchiScan,
        },
        provider: {
          provider: aiRes.provider,
          model: aiRes.model,
          aiConfigured: true,
        },
      });
    }

    return NextResponse.json({ error: 'Unsupported content type.' }, { status: 415 });
  } catch (error) {
    logServerEvent('error', 'parchi_parse_error', { error });
    return NextResponse.json(
      { error: 'Could not read this list right now. Try the Text Paste tab.' },
      { status: 500 }
    );
  }
}
