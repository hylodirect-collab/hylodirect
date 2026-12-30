import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';
import { stripPiiFromText } from '@/lib/orders/parchi-parser';
import {
  buildShortDraftNumber,
  DRAFT_TOKEN_TTL_MS,
  generateConfirmToken,
  getTokenPointerRef,
  type WhatsAppDraftItem,
  type WhatsAppDraftRecord,
  type WhatsAppDraftStatus,
} from '@/lib/orders/whatsapp-drafts.server';

export const runtime = 'nodejs';

async function getAuthorizedStore(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireStoreOwnerRole(identity);
  const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
  if (!storeSnap.exists) {
    throw new ApiAuthenticationError('Create your store profile first.', 404, 'STORE_REQUIRED');
  }
  const storeData = (storeSnap.data() || {}) as StorePlanLike & {
    name?: { en?: string; kn?: string };
    cityId?: string;
    upiId?: string;
  };
  return { identity, storeSnap, storeData };
}

export async function GET(req: NextRequest) {
  try {
    const { storeSnap, storeData } = await getAuthorizedStore(req);
    const plan = resolveEffectivePlan(storeData);

    // Single-field query avoids composite index deploy requirement
    const snap = await adminDb
      .collection('orders')
      .where('storeId', '==', storeSnap.id)
      .limit(80)
      .get();

    const drafts: WhatsAppDraftRecord[] = [];
    for (const doc of snap.docs) {
      const d = doc.data() || {};
      if (d.source !== 'whatsapp_inbox') continue;
      drafts.push({
        id: doc.id,
        orderNumber: String(d.orderNumber || doc.id.slice(-6).toUpperCase()),
        storeId: String(d.storeId || storeSnap.id),
        storeNameEn: String(d.storeNameEn || storeData.name?.en || ''),
        storeNameKn: String(d.storeNameKn || storeData.name?.kn || storeData.name?.en || ''),
        source: 'whatsapp_inbox',
        isDraft: true,
        status: (d.status as WhatsAppDraftStatus) || 'DRAFT_AWAITING_CONFIRM',
        fulfillmentMode: d.fulfillmentMode === 'STORE_DELIVERY' ? 'STORE_DELIVERY' : 'SELF_PICKUP',
        customerLabel: String(d.customerLabel || ''),
        items: Array.isArray(d.items) ? (d.items as WhatsAppDraftItem[]) : [],
        subtotal: Number(d.subtotal || 0),
        grandTotal: Number(d.grandTotal || 0),
        confirmPath: String(d.confirmPath || ''),
        createdAt: String(d.createdAt || ''),
        updatedAt: String(d.updatedAt || ''),
        expiresAt: String(d.expiresAt || ''),
        ...(typeof d.buyerConfirmedAt === 'string' ? { buyerConfirmedAt: d.buyerConfirmedAt } : {}),
        ...(typeof d.sellerAcceptedAt === 'string' ? { sellerAcceptedAt: d.sellerAcceptedAt } : {}),
      });
    }

    drafts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({
      plan: plan.toLowerCase(),
      allowed: plan === 'GROWTH' || plan === 'POWER',
      drafts: drafts.slice(0, 25),
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not load WhatsApp drafts.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { identity, storeSnap, storeData } = await getAuthorizedStore(req);
    const plan = resolveEffectivePlan(storeData);
    if (plan === 'STARTER') {
      return NextResponse.json(
        { error: 'WhatsApp Order Inbox requires growth or power plan.', code: 'PLAN_REQUIRED' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      items?: Array<{ storeItemId?: unknown; qty?: unknown }>;
      customerLabel?: unknown;
      fulfillmentMode?: unknown;
      locale?: unknown;
    };

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0 || rawItems.length > 40) {
      return NextResponse.json(
        { error: 'Select between 1 and 40 matched shelf items.' },
        { status: 400 }
      );
    }

    // Re-read authoritative store_items prices via batched getAll (NEVER lock/decrement stock on draft!)
    const dedupedQty = new Map<string, number>();
    for (const row of rawItems) {
      const id = typeof row.storeItemId === 'string' ? row.storeItemId.trim() : '';
      if (!id || id.includes('/')) continue;
      const qty = Math.max(1, Math.min(99, Math.round(Number(row.qty) || 1)));
      dedupedQty.set(id, Math.min(99, (dedupedQty.get(id) || 0) + qty));
    }

    const itemIds = Array.from(dedupedQty.keys());
    if (itemIds.length === 0) {
      return NextResponse.json({ error: 'No valid shelf items provided.' }, { status: 400 });
    }

    const refs = itemIds.map((id) => adminDb.collection('store_items').doc(id));
    const snaps = await adminDb.getAll(...refs);
    const verifiedItems: WhatsAppDraftItem[] = [];
    let subtotal = 0;

    for (const snap of snaps) {
      if (!snap.exists || snap.get('storeId') !== storeSnap.id) continue;
      const data = snap.data() || {};
      const qty = dedupedQty.get(snap.id) || 1;
      const unitPrice = Math.max(0, Number(data.sellingPrice) || 0);
      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      const nameObj =
        data.name && typeof data.name === 'object'
          ? (data.name as { en?: string; kn?: string })
          : { en: '', kn: '' };
      verifiedItems.push({
        storeItemId: snap.id,
        nameEn: String(nameObj.en || snap.id),
        nameKn: String(nameObj.kn || nameObj.en || snap.id),
        unit: String(data.unit || ''),
        qty,
        unitPrice,
        lineTotal,
      });
    }

    if (verifiedItems.length === 0) {
      return NextResponse.json(
        { error: 'Could not verify selected items against your store shelf.' },
        { status: 400 }
      );
    }

    const locale = body.locale === 'kn' ? 'kn' : 'en';
    const customerLabel = stripPiiFromText(
      typeof body.customerLabel === 'string' ? body.customerLabel : ''
    ).slice(0, 48);
    const fulfillmentMode: 'SELF_PICKUP' | 'STORE_DELIVERY' =
      body.fulfillmentMode === 'STORE_DELIVERY' ? 'STORE_DELIVERY' : 'SELF_PICKUP';

    const { rawToken, tokenHash } = generateConfirmToken();
    const orderNumber = buildShortDraftNumber();
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + DRAFT_TOKEN_TTL_MS).toISOString();
    const confirmPath = `/${locale}/order-confirm/${rawToken}`;

    const draftRef = adminDb.collection('orders').doc();
    const draftPayload: WhatsAppDraftRecord = {
      id: draftRef.id,
      orderNumber,
      storeId: storeSnap.id,
      storeNameEn: String(storeData.name?.en || 'Store'),
      storeNameKn: String(storeData.name?.kn || storeData.name?.en || 'Store'),
      source: 'whatsapp_inbox',
      isDraft: true,
      status: 'DRAFT_AWAITING_CONFIRM',
      fulfillmentMode,
      customerLabel,
      items: verifiedItems,
      subtotal: Math.round(subtotal),
      grandTotal: Math.round(subtotal),
      confirmPath,
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt,
    };

    const batch = adminDb.batch();
    batch.set(draftRef, {
      ...draftPayload,
      ownerUid: identity.uid,
      cityId: String(storeData.cityId || ''),
      confirmTokenHash: tokenHash,
      paymentStatus: 'UNPAID',
      inventoryLocked: false,
    });
    batch.set(getTokenPointerRef(tokenHash), {
      kind: 'wa_order_confirm_token',
      orderId: draftRef.id,
      storeId: storeSnap.id,
      createdAt: nowIso,
      expiresAt,
    });
    await batch.commit();

    return NextResponse.json({
      draft: draftPayload,
      confirmPath,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not create draft order.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { storeSnap } = await getAuthorizedStore(req);
    const body = (await req.json()) as { draftId?: unknown; action?: unknown };
    const draftId = typeof body.draftId === 'string' ? body.draftId.trim() : '';
    const action = body.action === 'accept' ? 'accept' : body.action === 'cancel' ? 'cancel' : '';
    if (!draftId || draftId.includes('/') || !action) {
      return NextResponse.json({ error: 'Valid draftId and action are required.' }, { status: 400 });
    }

    const docRef = adminDb.collection('orders').doc(draftId);
    const snap = await docRef.get();
    if (!snap.exists || snap.get('storeId') !== storeSnap.id || snap.get('source') !== 'whatsapp_inbox') {
      return NextResponse.json({ error: 'Draft order not found.' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const nextStatus: WhatsAppDraftStatus = action === 'accept' ? 'SELLER_ACCEPTED' : 'CANCELLED';
    await docRef.set(
      {
        status: nextStatus,
        updatedAt: nowIso,
        ...(action === 'accept' ? { sellerAcceptedAt: nowIso } : {}),
      },
      { merge: true }
    );

    return NextResponse.json({
      ok: true,
      draftId,
      status: nextStatus,
      updatedAt: nowIso,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not update draft order.' }, { status: 500 });
  }
}
