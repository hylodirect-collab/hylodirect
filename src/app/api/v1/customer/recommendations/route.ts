import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getOptionalApiIdentity, SESSION_COOKIE_NAME } from '@/lib/api/auth';
import { getCachedGuestRecommendations } from '@/lib/cache/firestore-cache.server';

export async function GET(req: NextRequest) {
  try {
    const cityId = new URL(req.url).searchParams.get('cityId')?.trim().toLowerCase();
    if (!cityId || cityId.length > 80) {
      return NextResponse.json({ error: 'A valid cityId is required.' }, { status: 400 });
    }

    const { categoryIds: guestPopularCategoryIds, frequentlyBoughtMap } =
      await getCachedGuestRecommendations(cityId);

    if (!req.cookies.get(SESSION_COOKIE_NAME)?.value) {
      return NextResponse.json({
        personalized: false,
        categoryIds: guestPopularCategoryIds,
        boughtItemIds: [],
        frequentlyBoughtMap,
      });
    }

    const identity = await getOptionalApiIdentity(req);
    if (!identity) {
      return NextResponse.json({
        personalized: false,
        categoryIds: guestPopularCategoryIds,
        boughtItemIds: [],
        frequentlyBoughtMap,
      });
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
