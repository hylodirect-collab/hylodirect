import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);

    const body = (await req.json().catch(() => ({}))) as {
      orderId?: unknown;
      stars?: unknown;
      comment?: unknown;
    };

    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const stars = typeof body.stars === 'number' ? body.stars : Number(body.stars);
    const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 240) : '';

    if (!orderId || orderId.includes('/')) {
      return NextResponse.json({ error: 'Valid orderId is required.' }, { status: 400 });
    }
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return NextResponse.json({ error: 'Please select a whole-number star rating from 1 to 5.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const orderRef = adminDb.collection('orders').doc(orderId);

    const txResult = await adminDb.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        throw new Error('ORDER_NOT_FOUND');
      }
      const order = orderSnap.data()!;
      if (String(order.customerUid || '') !== identity.uid) {
        throw new Error('FORBIDDEN');
      }
      const status = String(order.status || '').toUpperCase();
      if (status !== 'DELIVERED' && status !== 'COMPLETED') {
        throw new Error('ORDER_NOT_DELIVERED');
      }
      if (order.rating && typeof order.rating === 'object' && Number(order.rating.stars) >= 1) {
        throw new Error('ALREADY_RATED');
      }

      const storeId = String(order.storeId || '');
      const cityId = String(order.cityId || '').trim().toLowerCase();
      const storeRef = storeId ? adminDb.collection('stores').doc(storeId) : null;
      const storeSnap = storeRef ? await tx.get(storeRef) : null;

      const ratingPayload = {
        stars,
        ...(comment ? { comment } : {}),
        ratedAt: nowIso,
        ratedBy: identity.uid,
      };

      tx.update(orderRef, {
        rating: ratingPayload,
        updatedAt: nowIso,
      });

      if (storeRef && storeSnap?.exists) {
        const sData = storeSnap.data()!;
        const prevCount = Math.max(
          0,
          Math.floor(Number(sData.orderRatingCount ?? sData.ratingCount ?? sData.reviewCount ?? 0) || 0)
        );
        const prevAvg = Number(sData.averageRating || 0);
        const prevSum = Number.isFinite(Number(sData.ratingSum))
          ? Number(sData.ratingSum)
          : prevCount * prevAvg;
        const nextCount = prevCount + 1;
        const nextSum = prevSum + stars;
        const nextAvg = Math.round((nextSum / nextCount) * 10) / 10;

        tx.update(storeRef, {
          ratingSum: nextSum,
          ratingCount: nextCount,
          orderRatingCount: nextCount,
          reviewCount: nextCount,
          averageRating: nextAvg,
          updatedAt: nowIso,
        });
      }

      return { rating: ratingPayload, storeId, cityId };
    });

    if (txResult.storeId) {
      revalidateCacheTags([
        storeTag(txResult.storeId),
        CACHE_TAGS.STORES,
        ...(txResult.cityId ? [cityCatalogTag(txResult.cityId)] : []),
      ]);
    }

    return NextResponse.json({ ok: true, rating: txResult.rating });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    const msg = error instanceof Error ? error.message : 'RATING_FAILED';
    const statusMap: Record<string, number> = {
      ORDER_NOT_FOUND: 404,
      FORBIDDEN: 403,
      ORDER_NOT_DELIVERED: 409,
      ALREADY_RATED: 409,
    };
    const friendly: Record<string, string> = {
      ORDER_NOT_FOUND: 'Order not found.',
      FORBIDDEN: 'You cannot rate this order.',
      ORDER_NOT_DELIVERED: 'Only delivered or completed orders can be rated.',
      ALREADY_RATED: 'You have already rated this order.',
    };
    return NextResponse.json(
      { error: friendly[msg] || 'Could not submit rating.' },
      { status: statusMap[msg] || 400 }
    );
  }
}
