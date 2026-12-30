import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { buildStoreUpiDeepLink } from '@/lib/payments/upi';
import { lookupDraftByToken } from '@/lib/orders/whatsapp-drafts.server';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const result = await lookupDraftByToken(token);

    if (result.expired) {
      return NextResponse.json({ error: 'This confirmation link has expired.', code: 'EXPIRED' }, { status: 410 });
    }
    if (!result.draft) {
      return NextResponse.json({ error: 'Confirmation link not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    const d = result.draft;
    let upiDeepLink: string | null = null;
    // Pay-after-acceptance strictly enforced: UPI link exposed ONLY after seller acceptance!
    if (d.status === 'SELLER_ACCEPTED') {
      const storeSnap = await adminDb.collection('stores').doc(d.storeId).get();
      const upiId =
        typeof storeSnap.get('upiId') === 'string'
          ? (storeSnap.get('upiId') as string)
          : typeof storeSnap.get('paymentUpiId') === 'string'
            ? (storeSnap.get('paymentUpiId') as string)
            : '';
      upiDeepLink = buildStoreUpiDeepLink({
        upiId,
        storeName: d.storeNameEn,
        payableAmount: d.grandTotal,
        orderId: d.id,
        orderNumber: d.orderNumber,
      });
    }

    return NextResponse.json({
      order: {
        orderNumber: d.orderNumber,
        storeNameEn: d.storeNameEn,
        storeNameKn: d.storeNameKn,
        fulfillmentMode: d.fulfillmentMode,
        status: d.status,
        items: d.items,
        subtotal: d.subtotal,
        grandTotal: d.grandTotal,
        createdAt: d.createdAt,
        expiresAt: d.expiresAt,
        buyerConfirmedAt: d.buyerConfirmedAt || null,
        sellerAcceptedAt: d.sellerAcceptedAt || null,
      },
      upiDeepLink,
    });
  } catch {
    return NextResponse.json({ error: 'Could not load confirmation link.' }, { status: 500 });
  }
}

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const result = await lookupDraftByToken(token);

    if (result.expired) {
      return NextResponse.json({ error: 'This confirmation link has expired.', code: 'EXPIRED' }, { status: 410 });
    }
    if (!result.draft || !result.docRef) {
      return NextResponse.json({ error: 'Confirmation link not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    if (result.draft.status === 'CANCELLED') {
      return NextResponse.json({ error: 'This draft order was cancelled.', code: 'CANCELLED' }, { status: 409 });
    }

    if (result.draft.status === 'BUYER_CONFIRMED' || result.draft.status === 'SELLER_ACCEPTED') {
      return NextResponse.json({
        ok: true,
        alreadyConfirmed: true,
        status: result.draft.status,
      });
    }

    const nowIso = new Date().toISOString();
    await result.docRef.set(
      {
        status: 'BUYER_CONFIRMED',
        buyerConfirmedAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    return NextResponse.json({
      ok: true,
      alreadyConfirmed: false,
      status: 'BUYER_CONFIRMED',
      buyerConfirmedAt: nowIso,
    });
  } catch {
    return NextResponse.json({ error: 'Could not confirm order.' }, { status: 500 });
  }
}
