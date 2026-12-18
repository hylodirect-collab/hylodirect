import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    requireSameOrigin(req);
    await enforceRateLimit({
      scope: 'storefront_events',
      key: ip,
      limit: 120,
      windowMs: 60 * 1000,
      errorMessage: 'Too many storefront event requests.',
    });

    const body = (await req.json()) as {
      storeItemId?: unknown;
      event?: unknown;
    };
    const storeItemId = typeof body.storeItemId === 'string' ? body.storeItemId.trim() : '';
    const navEvent =
      body.event === 'how_it_works_expand' ||
      body.event === 'how_it_works_cta' ||
      body.event === 'category_browse' ||
      body.event === 'stores_directory'
        ? body.event
        : null;

    if (navEvent) {
      await adminDb
        .collection('platform_metrics')
        .doc('navigation_discovery')
        .set(
          {
            [navEvent]: FieldValue.increment(1),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      return NextResponse.json({ ok: true });
    }

    const event =
      body.event === 'add_to_cart'
        ? 'add_to_cart'
        : body.event === 'view'
          ? 'view'
          : body.event === 'guest_continue'
            ? 'guest_continue'
            : null;

    if (event === 'guest_continue') {
      await adminDb
        .collection('platform_metrics')
        .doc('guest_auth')
        .set(
          {
            guestContinueCount: FieldValue.increment(1),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      return NextResponse.json({ ok: true });
    }

    if (!storeItemId || storeItemId.length > 150 || storeItemId.includes('/') || !event) {
      return NextResponse.json({ error: 'Invalid product event.' }, { status: 400 });
    }

    const field = event === 'add_to_cart' ? 'cartAddCount' : 'viewCount';
    await adminDb
      .collection('product_metrics')
      .doc(storeItemId)
      .set(
        {
          [field]: FieldValue.increment(1),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
