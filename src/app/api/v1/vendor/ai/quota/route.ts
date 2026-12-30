import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { getPublicAiProviderStatus } from '@/lib/ai/provider';
import { getStoreAiQuotaSummary } from '@/lib/ai/quotas.server';
import type { StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }

    const storeData = (storeSnap.data() || {}) as StorePlanLike;
    const quota = await getStoreAiQuotaSummary(storeSnap.id, storeData);
    const provider = getPublicAiProviderStatus();

    return NextResponse.json({ quota, provider });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not load AI quota.' }, { status: 500 });
  }
}
