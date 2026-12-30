import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  requireAdminRole,
  requireApiIdentity,
  requireCustomerRole,
  requireStoreOwnerRole,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { getOrderDisplayNumber } from '@/lib/orders/order-queue';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import type { SupportTicket, TicketPriority, TicketStatus } from '@/types/ticket';

function formatTicketNo(seq: number): string {
  const safe = Math.max(1, Math.floor(seq));
  return `T${String(safe).padStart(2, '0')}`;
}

function inferPriority(category: string, orderStatus: string): TicketPriority {
  const cat = category.toLowerCase();
  if (
    cat.includes('missing') ||
    cat.includes('damaged') ||
    cat.includes('expired') ||
    cat.includes('wrong') ||
    cat.includes('payment') ||
    cat.includes('upi') ||
    cat.includes('unreachable') ||
    orderStatus === 'OUT_FOR_DELIVERY'
  ) {
    return 'HIGH';
  }
  if (cat.includes('delay') || cat.includes('cancel') || cat.includes('modify')) {
    return 'MEDIUM';
  }
  return 'MEDIUM';
}

function sanitizeOptionalPhotoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed.slice(0, 500);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const sp = req.nextUrl.searchParams;
    const portal = (sp.get('portal') || 'customer').trim();
    const statusFilter = (sp.get('status') || 'ALL').trim().toUpperCase();
    const storeIdFilter = (sp.get('storeId') || '').trim();
    const orderIdFilter = (sp.get('orderId') || '').trim();
    const cursor = (sp.get('cursor') || '').trim();
    const rawLimit = Number(sp.get('limit') || 20);
    const pageSize = Number.isFinite(rawLimit)
      ? Math.max(5, Math.min(50, Math.round(rawLimit)))
      : 20;

    let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];

    if (portal === 'admin') {
      requireAdminRole(identity);
      await requireAdminModulePermission(
        identity,
        'canManageTickets',
        'You do not have permission to manage support tickets.'
      );
      const snap = storeIdFilter
        ? await adminDb
            .collection('tickets')
            .where('storeId', '==', storeIdFilter)
            .limit(200)
            .get()
        : await adminDb.collection('tickets').limit(250).get();
      docs = snap.docs;
    } else if (portal === 'seller') {
      requireStoreOwnerRole(identity);
      const [byStore, byOwner] = await Promise.all([
        adminDb.collection('tickets').where('storeId', '==', identity.uid).limit(150).get(),
        adminDb.collection('tickets').where('storeOwnerUid', '==', identity.uid).limit(150).get(),
      ]);
      const merged = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
      for (const d of [...byStore.docs, ...byOwner.docs]) merged.set(d.id, d);
      docs = [...merged.values()];
    } else {
      requireCustomerRole(identity);
      const snap = await adminDb
        .collection('tickets')
        .where('customerId', '==', identity.uid)
        .limit(150)
        .get();
      docs = snap.docs;
    }

    const allTickets = docs
      .map((d) => ({ ...(d.data() as Omit<SupportTicket, 'id'>), id: d.id }))
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));

    const counts = {
      all: allTickets.length,
      open: allTickets.filter((t) => t.status === 'OPEN').length,
      inProgress: allTickets.filter((t) => t.status === 'IN_PROGRESS').length,
      resolved: allTickets.filter((t) => t.status === 'RESOLVED').length,
      closed: allTickets.filter((t) => t.status === 'CLOSED').length,
    };

    const filtered = allTickets.filter((t) => {
      if (orderIdFilter && t.orderId !== orderIdFilter) return false;
      if (
        statusFilter !== 'ALL' &&
        (['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const).includes(
          statusFilter as TicketStatus
        )
      ) {
        if (t.status !== statusFilter) return false;
      }
      return true;
    });

    const startIdx = cursor
      ? Math.max(0, filtered.findIndex((t) => t.id === cursor) + 1)
      : 0;
    const pageSlice = filtered.slice(startIdx, startIdx + pageSize);
    const hasMore = startIdx + pageSize < filtered.length;
    const nextCursor = hasMore && pageSlice.length > 0 ? pageSlice[pageSlice.length - 1].id : null;

    return NextResponse.json({
      tickets: pageSlice,
      totalFiltered: filtered.length,
      counts,
      nextCursor,
      hasMore,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[tickets] GET failed:', error);
    return NextResponse.json({ error: 'Could not load support tickets.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireCustomerRole(identity);

    const body = (await req.json().catch(() => ({}))) as {
      orderId?: unknown;
      category?: unknown;
      description?: unknown;
      photoUrl?: unknown;
    };

    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const category = typeof body.category === 'string' ? body.category.trim().slice(0, 80) : '';
    const rawDesc = typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '';
    const photoUrl = sanitizeOptionalPhotoUrl(body.photoUrl);

    if (!orderId || orderId.includes('/')) {
      return NextResponse.json({ error: 'Valid orderId is required.' }, { status: 400 });
    }
    if (!category) {
      return NextResponse.json({ error: 'Please select an issue category.' }, { status: 400 });
    }
    if (category.toLowerCase() === 'other' && rawDesc.length < 5) {
      return NextResponse.json(
        { error: 'Please describe your concern (at least 5 characters).' },
        { status: 400 }
      );
    }

    const description = rawDesc || category;
    const nowIso = new Date().toISOString();
    const orderRef = adminDb.collection('orders').doc(orderId);
    const counterRef = adminDb.collection('platform_counters').doc('tickets');
    const ticketRef = adminDb.collection('tickets').doc();

    const createdTicket = await adminDb.runTransaction(async (tx) => {
      const [orderSnap, counterSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(counterRef),
      ]);

      if (!orderSnap.exists) {
        throw new Error('ORDER_NOT_FOUND');
      }
      const order = orderSnap.data()!;
      if (String(order.customerUid || '') !== identity.uid) {
        throw new Error('FORBIDDEN');
      }

      const prevSeq = Number(counterSnap.exists ? counterSnap.get('nextSeq') : 0);
      const nextSeq = Number.isFinite(prevSeq) && prevSeq >= 0 ? Math.floor(prevSeq) + 1 : 1;
      const ticketNo = formatTicketNo(nextSeq);
      const shortOrderNo = getOrderDisplayNumber({
        id: orderSnap.id,
        orderNumber: typeof order.orderNumber === 'string' ? order.orderNumber : undefined,
      });
      const orderStatus = String(order.status || '');
      const storeName =
        typeof order.storeName === 'object' && order.storeName
          ? String((order.storeName as { en?: string }).en || order.storeId || 'Local Store')
          : String(order.storeId || 'Local Store');
      const customerName = String(order.customerName || identity.name || 'Shopper');
      const customerPhone = String(order.customerPhone || identity.phone || '');

      const ticketDoc: Omit<SupportTicket, 'id'> = {
        ticketNo,
        orderId: orderSnap.id,
        shortOrderNo,
        storeId: String(order.storeId || ''),
        storeOwnerUid: String(order.storeOwnerUid || ''),
        storeName,
        customerId: identity.uid,
        customerName,
        customerPhone,
        orderStatusSnapshot: orderStatus,
        category,
        description,
        ...(photoUrl ? { photoUrl } : {}),
        status: 'OPEN',
        priority: inferPriority(category, orderStatus),
        messages: [
          {
            id: `msg_${Date.now().toString(36)}`,
            senderUid: identity.uid,
            senderRole: 'customer',
            senderName: customerName,
            text: description,
            createdAt: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(counterRef, { nextSeq, updatedAt: nowIso }, { merge: true });
      tx.set(ticketRef, ticketDoc);

      return { id: ticketRef.id, ...ticketDoc } satisfies SupportTicket;
    });

    if (createdTicket.storeOwnerUid) {
      await dispatchPersonalizedNotification({
        uid: createdTicket.storeOwnerUid,
        category: 'orders',
        title: `New Concern ${createdTicket.ticketNo} · Order #${createdTicket.shortOrderNo}`,
        message: `${createdTicket.customerName} raised a concern (${createdTicket.category}) on order #${createdTicket.shortOrderNo}.`,
        referenceId: createdTicket.id,
        actionHref: '/en/vendor/dashboard',
      }).catch(() => undefined);
    }

    return NextResponse.json({ ticket: createdTicket }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    const msg = error instanceof Error ? error.message : 'CREATE_FAILED';
    if (msg === 'ORDER_NOT_FOUND') {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }
    if (msg === 'FORBIDDEN') {
      return NextResponse.json({ error: 'You can only raise a concern for your own order.' }, { status: 403 });
    }
    console.error('[tickets] POST failed:', error);
    return NextResponse.json({ error: 'Could not create support ticket.' }, { status: 500 });
  }
}
