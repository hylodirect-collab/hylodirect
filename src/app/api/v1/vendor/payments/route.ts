import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
  requireStoreOwnerRole,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { clampPageSize, queryCollectionCursorPage } from '@/lib/cache/firestore-cache.server';
import { getPlatformPaymentConfig } from '@/lib/platform/payments-config.server';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import {
  SellerPaymentError,
  serializeSellerPaymentDoc,
  submitSellerPaymentProof,
} from '@/lib/payments/seller-payments.server';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);
    const isAdmin = getIdentityRoles(identity).includes('admin');
    const storeId = req.nextUrl.searchParams.get('storeId')?.trim() || identity.uid;
    if (!isAdmin && storeId !== identity.uid) {
      throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
    }

    const cursor = req.nextUrl.searchParams.get('cursor')?.trim() || null;
    const pageSize = clampPageSize(req.nextUrl.searchParams.get('limit'), 20, 1, 20);

    const [storeSnap, paymentConfig, settings, page] = await Promise.all([
      adminDb.collection('stores').doc(storeId).get(),
      getPlatformPaymentConfig(),
      getPlatformSettings(),
      queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
        collectionName: 'seller_payments',
        baseQuery: adminDb
          .collection('seller_payments')
          .where('storeId', '==', storeId)
          .orderBy('submittedAt', 'desc'),
        pageSize,
        cursor,
      }),
    ]);

    if (
      !storeSnap.exists ||
      (!isAdmin && String(storeSnap.get('ownerUid') || storeId) !== identity.uid)
    ) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    return NextResponse.json(
      {
        platformPaymentConfig: {
          upiId: paymentConfig.upiId,
          upiName: paymentConfig.upiName,
          isConfigured: paymentConfig.isConfigured,
        },
        maxPendingDuesInr: Number(settings.storeSuspensionRules?.maxPendingDuesInr ?? 2500),
        duesBalance: Number(storeSnap.get('duesBalance') || 0),
        isPausedForDues: Boolean(storeSnap.get('isPausedForDues')),
        payments: page.items.map((item) => serializeSellerPaymentDoc(item.id, item)),
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[vendor/payments GET] Failed:', error);
    return NextResponse.json({ error: 'Could not load payment history.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);
    const isAdmin = getIdentityRoles(identity).includes('admin');

    const body = (await req.json()) as {
      storeId?: unknown;
      purpose?: unknown;
      amount?: unknown;
      utr?: unknown;
      screenshotUrl?: unknown;
      planId?: unknown;
    };

    const requestedStoreId =
      isAdmin && typeof body.storeId === 'string' && body.storeId.trim()
        ? body.storeId.trim()
        : identity.uid;

    const payment = await submitSellerPaymentProof({
      actorUid: identity.uid,
      isAdmin,
      storeId: requestedStoreId,
      purpose: body.purpose,
      amount: body.amount,
      utr: body.utr,
      screenshotUrl: body.screenshotUrl,
      planId: body.planId,
    });

    return NextResponse.json({ ok: true, payment }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    if (error instanceof SellerPaymentError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode }
      );
    }
    console.error('[vendor/payments POST] Failed:', error);
    return NextResponse.json({ error: 'Could not submit payment proof.' }, { status: 500 });
  }
}
