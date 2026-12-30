import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { generateStructuredJson, getPublicAiProviderStatus } from '@/lib/ai/provider';
import {
  getStoreAiQuotaSummary,
  recordStoreAiQuotaSuccess,
} from '@/lib/ai/quotas.server';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';
export const maxDuration = 20;

interface VoiceAiResponse {
  intent?: unknown;
  productQuery?: unknown;
  newIsAvailable?: unknown;
  newPrice?: unknown;
}

const SYSTEM_PROMPT = [
  'You parse ambiguous Indian grocery shopkeeper voice commands (Kannada, English, Hindi, or Dakhni).',
  'Return strictly a JSON object with keys: intent ("search"|"set_stock"|"set_price"|"delete"), productQuery (string), newIsAvailable (boolean|null), newPrice (number|null).',
  'Never invent prices or products. If unclear, use intent="search".',
].join('\n');

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }
    const storeData = (storeSnap.data() || {}) as StorePlanLike;
    const plan = resolveEffectivePlan(storeData);
    if (plan === 'STARTER') {
      return NextResponse.json(
        { error: 'Voice stock updates require growth or power plan.', code: 'PLAN_REQUIRED' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as { transcript?: unknown };
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim().slice(0, 200) : '';
    if (!transcript) {
      return NextResponse.json({ error: 'transcript is required.' }, { status: 400 });
    }

    const quota = await getStoreAiQuotaSummary(storeSnap.id, storeData);
    const provider = getPublicAiProviderStatus();
    if (quota.titleCleanup.exceeded || !provider.textConfigured) {
      return NextResponse.json({
        aiUnavailable: true,
        parsed: null,
      });
    }

    const aiRes = await generateStructuredJson<VoiceAiResponse>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: transcript,
      timeoutMs: 8000,
      maxOutputTokens: 160,
    });

    if (!aiRes.ok) {
      return NextResponse.json({ aiUnavailable: true, parsed: null });
    }

    await recordStoreAiQuotaSuccess(storeSnap.id, storeData, 'titleCleanup', identity.uid);
    return NextResponse.json({
      aiUnavailable: false,
      parsed: {
        intent:
          aiRes.data.intent === 'set_stock' ||
          aiRes.data.intent === 'set_price' ||
          aiRes.data.intent === 'delete'
            ? aiRes.data.intent
            : 'search',
        productQuery:
          typeof aiRes.data.productQuery === 'string'
            ? aiRes.data.productQuery.trim().slice(0, 100)
            : '',
        newIsAvailable:
          typeof aiRes.data.newIsAvailable === 'boolean' ? aiRes.data.newIsAvailable : undefined,
        newPrice:
          typeof aiRes.data.newPrice === 'number' && Number.isFinite(aiRes.data.newPrice)
            ? aiRes.data.newPrice
            : undefined,
      },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ aiUnavailable: true, parsed: null });
  }
}
