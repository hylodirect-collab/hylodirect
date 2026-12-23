import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getIdentityRoles, requireAnyRole, requireApiIdentity } from '@/lib/api/auth';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { recomputeAllCatalogSummaries } from '@/lib/cache/catalog-summaries.server';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAnyRole(identity, ['vendor', 'admin']);
    const isAdmin = getIdentityRoles(identity).includes('admin');

    const raw = await req.text();
    let body: { cityId?: unknown; action?: unknown } = {};
    if (raw.trim()) {
      try {
        body = JSON.parse(raw) as { cityId?: unknown; action?: unknown };
      } catch {
        return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
      }
    }
    const cityId = typeof body.cityId === 'string' ? body.cityId.trim().toLowerCase() : undefined;
    if (body.action === 'recomputeCounters') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const summary = await recomputeAllCatalogSummaries(cityId);
      revalidatePath('/en', 'layout');
      revalidatePath('/kn', 'layout');
      return NextResponse.json({ revalidated: true, recomputed: summary, at: new Date().toISOString() });
    }

    if (!isAdmin && cityId) {
      const store = await adminDb.collection('stores').doc(identity.uid).get();
      if (!store.exists || store.get('cityId') !== cityId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    revalidateCacheTags([
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.CATEGORIES,
      CACHE_TAGS.STORES,
      CACHE_TAGS.STORE_ITEMS,
      ...(cityId ? [cityCatalogTag(cityId)] : []),
    ]);
    revalidatePath('/en', 'layout');
    revalidatePath('/kn', 'layout');
    if (cityId) {
      revalidatePath(`/api/v1/catalog/${cityId}`);
    }

    return NextResponse.json({ revalidated: true, at: new Date().toISOString() });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Cache revalidation error:', error);
    return NextResponse.json({ error: 'Failed to revalidate cache' }, { status: 500 });
  }
}