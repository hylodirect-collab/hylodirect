import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const snapshot = await adminDb
      .collection('product_reviews')
      .where('status', '==', 'pending')
      .get();
    const reviews = await Promise.all(
      snapshot.docs.map(async (review) => {
        const storeItemId = String(review.get('storeItemId') || '');
        const storeItem = storeItemId
          ? await adminDb.collection('store_items').doc(storeItemId).get()
          : null;
        const name = storeItem?.exists ? storeItem.get('name') : null;
        return {
        id: review.id,
        storeItemId,
        rating: Number(review.get('rating') || 0),
        comment: String(review.get('comment') || ''),
        createdAt: String(review.get('createdAt') || ''),
        productName:
          typeof name?.en === 'string'
            ? name.en
            : storeItem?.exists
              ? storeItemId
              : 'Removed product',
        };
      })
    );
    reviews.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return NextResponse.json({ reviews });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[admin/reviews] Failed to load moderation queue:', error);
    return NextResponse.json({ error: 'Could not load review moderation queue.' }, { status: 500 });
  }
}
