import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity, SESSION_COOKIE_NAME } from '@/lib/api/auth';

export async function GET(req: NextRequest) {
  try {
    const cityId = new URL(req.url).searchParams.get('cityId')?.trim().toLowerCase();
    if (!cityId || cityId.length > 80) {
      return NextResponse.json({ error: 'A valid cityId is required.' }, { status: 400 });
    }

    // Build city-wide category popularity & co-purchase affinity for both guest and signed-in users
    const cityOrdersSnap = await adminDb
      .collection('orders')
      .where('cityId', '==', cityId)
      .limit(200)
      .get();

    const cityCategoryCounts = new Map<string, number>();
    const coPurchaseCounts = new Map<string, Map<string, number>>();

    for (const order of cityOrdersSnap.docs) {
      const status = String(order.get('status') || '');
      if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(status)) continue;
      const items = order.get('items');
      if (!Array.isArray(items)) continue;
      const itemIds: string[] = [];
      for (const item of items) {
        const categoryId = typeof item?.categoryId === 'string' ? item.categoryId.trim() : '';
        if (categoryId) {
          cityCategoryCounts.set(categoryId, (cityCategoryCounts.get(categoryId) || 0) + 1);
        }
        const sid = typeof item?.storeItemId === 'string' ? item.storeItemId.trim() : '';
        if (sid) itemIds.push(sid);
      }

      if (itemIds.length > 1) {
        for (const a of itemIds) {
          const mapA = coPurchaseCounts.get(a) || new Map<string, number>();
          for (const b of itemIds) {
            if (a === b) continue;
            mapA.set(b, (mapA.get(b) || 0) + 1);
          }
          coPurchaseCounts.set(a, mapA);
        }
      }
    }

    const guestPopularCategoryIds = [...cityCategoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id]) => id);

    const frequentlyBoughtMap: Record<string, string[]> = {};
    for (const [sid, map] of coPurchaseCounts.entries()) {
      frequentlyBoughtMap[sid] = [...map.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([id]) => id);
    }

    if (!req.cookies.get(SESSION_COOKIE_NAME)?.value) {
      return NextResponse.json({
        personalized: false,
        categoryIds: guestPopularCategoryIds,
        boughtItemIds: [],
        frequentlyBoughtMap,
      });
    }

    let identity;
    try {
      identity = await requireApiIdentity(req);
    } catch (authError) {
      if (authError instanceof ApiAuthenticationError && authError.status === 401) {
        return NextResponse.json({
          personalized: false,
          categoryIds: guestPopularCategoryIds,
          boughtItemIds: [],
          frequentlyBoughtMap,
        });
      }
      throw authError;
    }

    const userOrders = await adminDb
      .collection('orders')
      .where('customerUid', '==', identity.uid)
      .limit(50)
      .get();

    const userCategoryCounts = new Map<string, number>();
    const boughtItemCounts = new Map<string, number>();
    for (const order of userOrders.docs) {
      const status = String(order.get('status') || '');
      if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(status)) continue;
      if (order.get('cityId') && order.get('cityId') !== cityId) continue;
      const items = order.get('items');
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const categoryId = typeof item?.categoryId === 'string' ? item.categoryId.trim() : '';
        if (categoryId) userCategoryCounts.set(categoryId, (userCategoryCounts.get(categoryId) || 0) + 1);
        const sid = typeof item?.storeItemId === 'string' ? item.storeItemId.trim() : '';
        if (sid) boughtItemCounts.set(sid, (boughtItemCounts.get(sid) || 0) + Number(item?.qty || 1));
      }
    }

    const userCategoryIds = [...userCategoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([categoryId]) => categoryId);

    const boughtItemIds = [...boughtItemCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id]) => id);

    return NextResponse.json({
      personalized: userCategoryIds.length > 0,
      categoryIds: userCategoryIds.length > 0 ? userCategoryIds : guestPopularCategoryIds,
      boughtItemIds,
      frequentlyBoughtMap,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/recommendations] Failed to build recommendations:', error);
    return NextResponse.json({ error: 'Could not load recommendations.' }, { status: 500 });
  }
}
