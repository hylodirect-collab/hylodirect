import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { CACHE_TAGS, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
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
      const touchedStores = new Set<string>();
      for (const doc of candidateDocs) {
        if (updated.get(doc.id)?.status !== 'AUTO_CANCELLED') continue;
        const d = doc.data();
        if (typeof d.storeId === 'string' && d.storeId) touchedStores.add(d.storeId);
      }
      revalidateCacheTags([
        CACHE_TAGS.ADMIN_OVERVIEW,
        CACHE_TAGS_P4.STORE_BUNDLES,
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