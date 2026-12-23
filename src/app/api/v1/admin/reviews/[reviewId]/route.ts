import { NextRequest, NextResponse } from 'next/server';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';

interface RouteContext {
  params: Promise<{ reviewId: string }>;
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateProducts',
      'You do not have permission to moderate product reviews.'
    );
    const { reviewId } = await context.params;
    if (!reviewId || reviewId.includes('/')) {
      return NextResponse.json({ error: 'A valid reviewId is required.' }, { status: 400 });
    }

    const body: unknown = await req.json();
    const status = (body as { status?: unknown } | null)?.status;
    if (status !== 'approved' && status !== 'rejected') {
      return NextResponse.json(
        { error: 'Review status must be approved or rejected.' },
        { status: 400 }
      );
    }

    const reviewRef = adminDb.collection('product_reviews').doc(reviewId);
    const review = await reviewRef.get();
    if (!review.exists || review.get('status') !== 'pending') {
      return NextResponse.json({ error: 'Pending review not found.' }, { status: 404 });
    }

    await reviewRef.update({
      status,
      moderatedBy: identity.uid,
      moderatedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const storeItemId = String(review.get('storeItemId') || '');
    revalidateCacheTags([
      CACHE_TAGS.ENGAGEMENT,
      ...(storeItemId ? [`reviews:${storeItemId}`] : []),
    ]);
    return NextResponse.json({ success: true, status });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[admin/reviews] Failed to moderate review:', error);
    return NextResponse.json({ error: 'Could not update review status.' }, { status: 500 });
  }
}
