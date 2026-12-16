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
    const reviews = snapshot.docs
      .map((review) => ({
        id: review.id,
        storeItemId: String(review.get('storeItemId') || ''),
        rating: Number(review.get('rating') || 0),
        comment: String(review.get('comment') || ''),
        createdAt: String(review.get('createdAt') || ''),
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return NextResponse.json({ reviews });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[admin/reviews] Failed to load moderation queue:', error);
    return NextResponse.json({ error: 'Could not load review moderation queue.' }, { status: 500 });
  }
}
