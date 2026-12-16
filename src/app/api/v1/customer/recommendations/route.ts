import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';

export async function GET(req: NextRequest) {
  try {
    const cityId = new URL(req.url).searchParams.get('cityId');
    if (!cityId || cityId.length > 80) {
      return NextResponse.json({ error: 'A valid cityId is required.' }, { status: 400 });
    }

    if (!req.headers.has('authorization')) {
      return NextResponse.json({ categoryIds: [] });
    }

    const identity = await requireApiIdentity(req);
    const orders = await adminDb
      .collection('orders')
      .where('customerUid', '==', identity.uid)
      .where('status', '==', 'DELIVERED')
      .get();
    const categoryCounts = new Map<string, number>();
    for (const order of orders.docs) {
      if (order.get('cityId') && order.get('cityId') !== cityId) continue;
      const items = order.get('items');
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const categoryId =
          typeof item?.categoryId === 'string' ? item.categoryId.trim() : '';
        if (categoryId) categoryCounts.set(categoryId, (categoryCounts.get(categoryId) || 0) + 1);
      }
    }

    const categoryIds = [...categoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([categoryId]) => categoryId);
    return NextResponse.json({ categoryIds });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[customer/recommendations] Failed to build recommendations:', error);
    return NextResponse.json({ error: 'Could not load recommendations.' }, { status: 500 });
  }
}
