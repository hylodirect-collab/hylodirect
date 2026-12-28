import { createHash } from 'node:crypto';
import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity, requireCustomerRole, SESSION_COOKIE_NAME } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import type { ProductReview } from '@/types/customer';

const REVIEW_RATE_WINDOW_MS = 10 * 60 * 1000;
const REVIEW_RATE_MAX = 10;
const REVIEW_RETRY_AFTER = String(Math.ceil(REVIEW_RATE_WINDOW_MS / 1000));

function isDocumentId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 150 && !value.includes('/');
}

async function getCachedApprovedReviews(storeItemId: string): Promise<ProductReview[]> {
  const runner = unstable_cache(
    async (): Promise<ProductReview[]> => {
      const snapshot = await adminDb
        .collection('product_reviews')
        .where('storeItemId', '==', storeItemId)
        .where('status', '==', 'approved')
        .limit(30)
        .get();
      return snapshot.docs
        .map((review) => ({
          id: review.id,
          storeItemId,
          rating: Number(review.get('rating') || 0),
          comment: String(review.get('comment') || ''),
          reviewerLabel: 'Verified customer',
          createdAt: String(review.get('createdAt') || ''),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    ['hylo-item-reviews-v1', storeItemId],
    { tags: [CACHE_TAGS.ENGAGEMENT, `reviews:${storeItemId}`], revalidate: 600 }
  );
  return runner();
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const storeItemId = url.searchParams.get('storeItemId');
  if (!isDocumentId(storeItemId)) {
    return NextResponse.json({ error: 'A valid storeItemId is required.' }, { status: 400 });
  }

  try {
    const reviews = await getCachedApprovedReviews(storeItemId);

    let canReview = false;
    let reviewStatus: string | null = null;
    if (req.cookies.get(SESSION_COOKIE_NAME)?.value) {
      try {
        const identity = await requireApiIdentity(req);
        // Skip customer role enforcement on GET so signed-in sellers/admins can view PDPs cleanly
        if (getIdentityRoles(identity).includes('customer')) {
          const reviewId = createHash('sha256')
            .update(`${identity.uid}:${storeItemId}`)
            .digest('hex');
          const [orders, previousReview] = await Promise.all([
            adminDb
              .collection('orders')
              .where('customerUid', '==', identity.uid)
              .where('status', 'in', ['DELIVERED', 'COMPLETED'])
              .limit(50)
              .get(),
            adminDb.collection('product_reviews').doc(reviewId).get(),
          ]);
          canReview = orders.docs.some((order) => {
            const items = order.get('items');
            return (
              Array.isArray(items) &&
              items.some((item: { storeItemId?: unknown }) => item?.storeItemId === storeItemId)
            );
          });
          reviewStatus = previousReview.exists ? String(previousReview.get('status') || '') : null;
        }
      } catch (authErr) {
        if (!(authErr instanceof ApiAuthenticationError)) {
          throw authErr;
        }
      }
    }

    return NextResponse.json({ reviews, canReview, reviewStatus });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        {
          status: error.status,
          ...(error.status === 429 ? { headers: { 'Retry-After': REVIEW_RETRY_AFTER } } : {}),
        }
      );
    }
    console.error('[customer/reviews] Failed to load product reviews:', error);
    return NextResponse.json({ error: 'Could not load product reviews.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    await enforceRateLimit({
      scope: 'review_submit',
      key: `${identity.uid}:${getClientIp(req)}`,
      limit: REVIEW_RATE_MAX,
      windowMs: REVIEW_RATE_WINDOW_MS,
      errorMessage: 'Too many review submissions. Please try again in a few minutes.',
    });
    const body: unknown = await req.json();
    const input = body as { storeItemId?: unknown; rating?: unknown; comment?: unknown } | null;
    const storeItemId = input?.storeItemId;
    const rating = Number(input?.rating);
    const comment = typeof input?.comment === 'string' ? input.comment.trim() : '';

    if (
      !isDocumentId(storeItemId) ||
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5 ||
      comment.length < 5 ||
      comment.length > 500
    ) {
      return NextResponse.json(
        { error: 'Choose a 1–5 star rating and enter a 5–500 character review.' },
        { status: 400 }
      );
    }

    const itemSnapshot = await adminDb.collection('store_items').doc(storeItemId).get();
    if (!itemSnapshot.exists) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const orders = await adminDb
      .collection('orders')
      .where('customerUid', '==', identity.uid)
      .where('status', 'in', ['DELIVERED', 'COMPLETED'])
      .limit(50)
      .get();
    const verifiedOrder = orders.docs.find((order) => {
      const items = order.get('items');
      return (
        Array.isArray(items) &&
        items.some(
          (item: { storeItemId?: unknown }) => item?.storeItemId === storeItemId
        )
      );
    });
    if (!verifiedOrder) {
      return NextResponse.json(
        { error: 'Only customers with a delivered or completed order can review this product.' },
        { status: 403 }
      );
    }

    const reviewId = createHash('sha256')
      .update(`${identity.uid}:${storeItemId}`)
      .digest('hex');
    const reviewRef = adminDb.collection('product_reviews').doc(reviewId);
    const createdAt = new Date().toISOString();
    const reviewData = {
      storeItemId,
      reviewerUid: identity.uid,
      verifiedOrderId: verifiedOrder.id,
      rating,
      comment,
      status: 'pending',
      createdAt,
      updatedAt: createdAt,
    };

    const alreadySubmitted = await adminDb.runTransaction(async (tx) => {
      const previousReview = await tx.get(reviewRef);
      if (previousReview.exists && previousReview.get('status') !== 'rejected') {
        return true;
      }
      if (previousReview.exists) {
        tx.update(reviewRef, reviewData);
      } else {
        tx.create(reviewRef, reviewData);
      }
      return false;
    });
    if (alreadySubmitted) {
      return NextResponse.json(
        { error: 'You have already submitted a review for this product.' },
        { status: 409 }
      );
    }

    revalidateCacheTags([CACHE_TAGS.ENGAGEMENT, `reviews:${storeItemId}`]);
    return NextResponse.json({ success: true, status: 'pending' }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        {
          status: error.status,
          ...(error.status === 429 ? { headers: { 'Retry-After': REVIEW_RETRY_AFTER } } : {}),
        }
      );
    }
    console.error('[customer/reviews] Failed to submit product review:', error);
    return NextResponse.json({ error: 'Could not submit product review.' }, { status: 500 });
  }
}
