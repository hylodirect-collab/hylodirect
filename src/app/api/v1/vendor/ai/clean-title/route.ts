import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { generateStructuredJson, getPublicAiProviderStatus } from '@/lib/ai/provider';
import {
  getStoreAiQuotaSummary,
  recordStoreAiQuotaSuccess,
} from '@/lib/ai/quotas.server';
import { hasKannadaScript } from '@/lib/i18n/autoTranslateKn';
import { logServerEvent } from '@/lib/observability/logger.server';
import type { StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';
export const maxDuration = 30;

interface CleanTitleAiResponse {
  titleEn?: unknown;
  titleKn?: unknown;
  brand?: unknown;
  unit?: unknown;
  keptExistingKannada?: unknown;
}

const CLEAN_TITLE_SYSTEM_PROMPT = [
  'You are a bilingual (English and Kannada) product title normalizer for Indian local shops.',
  'Return strictly a JSON object with keys: titleEn, titleKn, brand, unit, keptExistingKannada.',
  'Rules:',
  '1. titleEn: Clean, readable Title Case English product name (max 90 chars). Remove ALL CAPS shouting, spam words ("BEST", "OFFER", "100%"), repeated punctuation, and duplicate pack sizes.',
  '2. brand: Normalized brand name (or empty string if generic/loose).',
  '3. unit: Normalized pack size/unit (e.g., "500 g", "1 kg", "1 L", "250 ml", "6 pcs"). Keep empty if unclear.',
  '4. titleKn: Natural, accurate, concise Kannada product name (max 100 chars). Keep brand names clear.',
  '5. CRITICAL: If existingTitleKn is already provided AND contains clean, accurate Kannada script matching the product, PRESERVE it closely and set keptExistingKannada to true. Otherwise generate clean Kannada and set keptExistingKannada to false.',
  '6. Never invent fake flavors, weights, prices, or town names.',
].join('\n');

function sanitizeTitle(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }
    const storeData = (storeSnap.data() || {}) as StorePlanLike;

    const body = (await req.json()) as {
      titleEn?: unknown;
      titleKn?: unknown;
      brand?: unknown;
      unit?: unknown;
      categoryName?: unknown;
    };

    const titleEn = sanitizeTitle(body.titleEn, 160);
    const titleKn = sanitizeTitle(body.titleKn, 160);
    const brand = sanitizeTitle(body.brand, 80);
    const unit = sanitizeTitle(body.unit, 40);
    const categoryName = sanitizeTitle(body.categoryName, 80);

    if (!titleEn) {
      return NextResponse.json({ error: 'English product title is required.' }, { status: 400 });
    }

    const quota = await getStoreAiQuotaSummary(storeSnap.id, storeData);
    const provider = getPublicAiProviderStatus();

    if (quota.titleCleanup.exceeded) {
      return NextResponse.json(
        {
          error: 'Monthly AI title cleanup limit reached.',
          code: 'AI_QUOTA_EXCEEDED',
          quota,
          provider,
        },
        { status: 429 }
      );
    }

    if (!provider.textConfigured) {
      return NextResponse.json({
        aiUnavailable: true,
        reason: 'aiUnavailable',
        suggestion: null,
        quota,
        provider,
      });
    }

    const existingHasKannada = Boolean(titleKn && hasKannadaScript(titleKn));
    const userPrompt = JSON.stringify({
      titleEn,
      existingTitleKn: titleKn,
      existingHasKannada,
      brand,
      unit,
      categoryName,
    });

    const aiRes = await generateStructuredJson<CleanTitleAiResponse>({
      systemPrompt: CLEAN_TITLE_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: 12000,
      maxOutputTokens: 320,
    });

    if (!aiRes.ok) {
      if (aiRes.reason === 'aiUnavailable') {
        return NextResponse.json({
          aiUnavailable: true,
          reason: aiRes.reason,
          suggestion: null,
          quota,
          provider,
        });
      }
      logServerEvent('warn', 'ai_clean_title_failed', {
        provider: aiRes.provider,
        reason: aiRes.reason,
      });
      return NextResponse.json(
        {
          error: aiRes.message,
          code: aiRes.reason === 'timeout' ? 'UPSTREAM_TIMEOUT' : 'AI_UPSTREAM_ERROR',
          quota,
          provider,
        },
        { status: aiRes.reason === 'timeout' ? 504 : 502 }
      );
    }

    const outTitleEn = sanitizeTitle(aiRes.data.titleEn, 120);
    const outTitleKn = sanitizeTitle(aiRes.data.titleKn, 120);
    const outBrand = sanitizeTitle(aiRes.data.brand, 80);
    const outUnit = sanitizeTitle(aiRes.data.unit, 40);
    const keptExistingKannada =
      existingHasKannada && Boolean(aiRes.data.keptExistingKannada === true);

    if (!outTitleEn) {
      return NextResponse.json(
        {
          error: 'AI did not return a usable product title.',
          code: 'AI_INVALID_OUTPUT',
          quota,
          provider,
        },
        { status: 502 }
      );
    }

    // Increment monthly quota atomically ONLY on successful structured output.
    const nextQuota = await recordStoreAiQuotaSuccess(
      storeSnap.id,
      storeData,
      'titleCleanup',
      identity.uid
    );

    return NextResponse.json({
      aiUnavailable: false,
      suggestion: {
        titleEn: outTitleEn,
        titleKn: keptExistingKannada ? titleKn : outTitleKn || titleKn || outTitleEn,
        brand: outBrand || brand,
        unit: outUnit || unit,
        keptExistingKannada,
      },
      quota: nextQuota,
      provider: {
        ...provider,
        activeProvider: aiRes.provider,
        model: aiRes.model,
      },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    logServerEvent('error', 'ai_clean_title_error', { error });
    return NextResponse.json(
      { error: 'Could not clean product title right now.' },
      { status: 500 }
    );
  }
}
