import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireCustomerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { notifyOrderParticipants } from '@/lib/notifications/dispatcher.server';

const NUDGE_COOLDOWN_MS = 5 * 60_000;
const NUDGEABLE_STATUSES = new Set([
  'PENDING_ACCEPTANCE',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
]);

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);
    const body = (await req.json()) as { orderId?: string };
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId || orderId.includes('/')) {
      return NextResponse.json({ error: 'A valid orderId is required.' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(orderId);
    const cooldownRef = orderRef.collection('nudge_cooldowns').doc(identity.uid);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const result = await adminDb.runTransaction(async (tx) => {
      const [orderSnap, cooldownSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(cooldownRef),
      ]);
      if (!orderSnap.exists) throw new Error('ORDER_NOT_FOUND');
      const order = orderSnap.data()!;
      if (order.customerUid !== identity.uid) throw new Error('FORBIDDEN');
      if (!NUDGEABLE_STATUSES.has(String(order.status)) && order.cancellationRequested !== true) {
        throw new Error('ORDER_NOT_NUDGEABLE');
      }

      const priorNudge = Date.parse(String(cooldownSnap.get('nudgedAt') || ''));
      if (Number.isFinite(priorNudge) && now - priorNudge < NUDGE_COOLDOWN_MS) {
        return {
          nudged: false,
          retryAfterAt: new Date(priorNudge + NUDGE_COOLDOWN_MS).toISOString(),
        };
      }

      tx.set(cooldownRef, { uid: identity.uid, nudgedAt: nowIso });
      tx.update(orderRef, { lastSellerNudgedAt: nowIso, sellerNudgedBy: identity.uid });
      return {
        nudged: true,
        nudgedAt: nowIso,
        storeOwnerUid: String(order.storeOwnerUid || ''),
      };
    });

    if (!result.nudged) {
      return NextResponse.json({ error: 'NUDGE_COOLDOWN', ...result }, { status: 429 });
    }

    const shortId = orderId.slice(0, 8).toUpperCase();
    await notifyOrderParticipants({
      orderId,
      storeOwnerUid: result.storeOwnerUid,
      title: `Customer needs an order update (#HD-${shortId})`,
      customerMessage: '',
      sellerMessage: `The customer is asking for an update on order #HD-${shortId}.`,
      actionHref: '/en/vendor/dashboard',
      dedupeKey: `customer_nudge_${orderId}_${result.nudgedAt}`,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    const message = error instanceof Error ? error.message : 'Nudge failed.';
    const status =
      message === 'FORBIDDEN' ? 403 : message === 'ORDER_NOT_FOUND' ? 404 : 409;
    return NextResponse.json({ error: message }, { status });
  }
}
