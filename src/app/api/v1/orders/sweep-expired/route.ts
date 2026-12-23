import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import { markCityCatalogSummaryDirty } from '@/lib/cache/catalog-summaries.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { evaluateAndAutoCancelStaleOrders } from '@/lib/orders/order-lifecycle.server';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const roles = getIdentityRoles(identity);
    const isAdmin = roles.includes('admin');
    const isVendor = roles.includes('vendor');
    if (!isVendor && !isAdmin) {
      throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
    }

    const nowIso = new Date().toISOString();
    const candidateDocs = isAdmin
      ? (
          await adminDb
            .collection('orders')
            .where('status', '==', 'PENDING_ACCEPTANCE')
            .where('acceptDeadlineAt', '<=', nowIso)
            .limit(30)
            .get()
        ).docs
      : (
          await adminDb
            .collection('orders')
            .where('storeOwnerUid', '==', identity.uid)
            .orderBy('createdAt', 'desc')
            .limit(30)
            .get()
        ).docs.filter((doc) => {
          const d = doc.data();
          const deadline = typeof d.acceptDeadlineAt === 'string' ? d.acceptDeadlineAt : '';
          return d.status === 'PENDING_ACCEPTANCE' && Boolean(deadline) && deadline <= nowIso;
        });

    const updated = await evaluateAndAutoCancelStaleOrders(
      candidateDocs.map((order) => ({ id: order.id, data: order.data() })),
      10
    );

    const autoCancelledOrders = [...updated.values()].filter(
      (order) => order.status === 'AUTO_CANCELLED'
    );
    if (autoCancelledOrders.length > 0) {
      const touchedCities = new Set<string>();
      const touchedStores = new Set<string>();
      for (const doc of candidateDocs) {
        if (updated.get(doc.id)?.status !== 'AUTO_CANCELLED') continue;
        const d = doc.data();
        if (typeof d.cityId === 'string' && d.cityId) touchedCities.add(d.cityId);
        if (typeof d.storeId === 'string' && d.storeId) touchedStores.add(d.storeId);
      }
      await Promise.all(Array.from(touchedCities).map((cid) => markCityCatalogSummaryDirty(cid)));
      revalidateCacheTags([
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.STORE_ITEMS,
        CACHE_TAGS.RECOMMENDATIONS,
        CACHE_TAGS_P4.STORE_BUNDLES,
        ...Array.from(touchedCities).map(cityCatalogTag),
        ...Array.from(touchedStores).map(storeTag),
      ]);
    }

    return NextResponse.json({
      swept: true,
      cancelledCount: autoCancelledOrders.length,
      at: nowIso,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Auto-cancel sweep error:', error);
    return NextResponse.json({ error: 'Failed to sweep expired orders' }, { status: 500 });
  }
}