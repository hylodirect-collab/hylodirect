import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { clampPageSize, queryCollectionCursorPage } from '@/lib/cache/firestore-cache.server';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateProducts',
      'You do not have permission to moderate product reviews.'
    );

    const limit = clampPageSize(req.nextUrl.searchParams.get('limit'), 30, 5, 50);
    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;

    const page = await queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
      collectionName: 'product_reviews',
      baseQuery: adminDb.collection('product_reviews').where('status', '==', 'pending'),
      pageSize: limit,
      cursor,
      useDocumentIdOrder: false,
    });

    const uniqueItemIds = Array.from(
      new Set(
        page.items
          .map((review) => (typeof review.storeItemId === 'string' ? review.storeItemId.trim() : ''))
          .filter((id) => Boolean(id) && !id.includes('/'))
      )
    ).slice(0, 30);

    const itemDocs =
      uniqueItemIds.length > 0
        ? await adminDb.getAll(...uniqueItemIds.map((id) => adminDb.collection('store_items').doc(id)))
        : [];
    const itemNameById = new Map<string, string>();
    for (const itemDoc of itemDocs) {
      if (!itemDoc.exists) continue;
      const name = itemDoc.get('name');
      itemNameById.set(
        itemDoc.id,
        typeof name?.en === 'string' && name.en.trim() ? name.en : itemDoc.id
      );
    }

    const reviews = page.items.map((review) => {
      const storeItemId = String(review.storeItemId || '');
      return {
        id: review.id,
        storeItemId,
        rating: Number(review.rating || 0),
        comment: String(review.comment || ''),
        createdAt: String(review.createdAt || ''),
        productName: storeItemId ? itemNameById.get(storeItemId) || 'Removed product' : 'Removed product',
      };
    });
    reviews.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return NextResponse.json({
      reviews,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/reviews] Failed to load moderation queue:', error);
    return NextResponse.json({ error: 'Could not load review moderation queue.' }, { status: 500 });
  }
}
