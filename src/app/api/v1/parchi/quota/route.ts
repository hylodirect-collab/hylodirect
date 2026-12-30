import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { getPublicAiProviderStatus } from '@/lib/ai/provider';
import { getStoreAiQuotaSummary } from '@/lib/ai/quotas.server';
import type { StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const storeId = (req.nextUrl.searchParams.get('storeId') || '').trim();
    if (!storeId || storeId.includes('/')) {
      return NextResponse.json({ error: 'Valid storeId is required.' }, { status: 400 });
    }

    const storeSnap = await adminDb.collection('stores').doc(storeId).get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    const storeData = (storeSnap.data() || {}) as StorePlanLike;
    const quota = await getStoreAiQuotaSummary(storeId, storeData);
    const provider = getPublicAiProviderStatus();

    return NextResponse.json({
      monthKey: quota.monthKey,
      plan: quota.plan,
      parchiScan: quota.parchiScan,
      aiConfigured: provider.textConfigured,
      provider: provider.provider,
    });
  } catch {
    return NextResponse.json({ error: 'Could not load parchi quota.' }, { status: 500 });
  }
}
