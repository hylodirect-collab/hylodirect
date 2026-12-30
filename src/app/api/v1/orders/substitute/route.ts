import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { resolveServerProductImage } from '@/lib/media/product-images.server';
import {
  getCanonicalSubstitutePlan,
  rankSubstituteCandidates,
  SUBSTITUTE_HOLD_WINDOW_MS,
  type SubstituteCandidateInput,
} from '@/lib/orders/substitute-ranker';
import type { OrderLineItem, OrderRecord, SubstituteProposal } from '@/types/order';

const MAX_CANDIDATE_FETCH = 60;
const PACKING_ALLOWED_STATUSES = new Set(['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP']);

function isAdminRole(role: string | undefined): boolean {
  return role === 'admin' || role === 'super_admin' || role === 'sub_admin';
}

function recomputeOrderTotals(order: Partial<OrderRecord>, items: OrderLineItem[]) {
  const itemsSubtotal = Math.max(
    0,
    Math.round(items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0))
  );
  const deliveryFee = Math.max(0, Number(order.deliveryFee || 0));
  const platformFee = Math.max(0, Number(order.platformFee || 0));
  const discountAmount = Math.max(0, Number(order.discountAmount || 0));
  const deliveryDiscountAmount = Math.max(0, Number(order.deliveryDiscountAmount || 0));
  const referralCreditUsed = Math.max(0, Number(order.referralCreditUsed || 0));
  const effectiveDelivery = Math.max(0, deliveryFee - deliveryDiscountAmount);
  const grandTotal = Math.max(
    0,
    Math.round(itemsSubtotal - discountAmount + effectiveDelivery + platformFee - referralCreditUsed)
  );
  return { itemsSubtotal, grandTotal };
}

function isOrderPrepaid(order: Partial<OrderRecord>): boolean {
  return order.paymentStatus === 'PAID_CONFIRMED' || order.paymentVerification === 'VERIFIED';
}

function handleError(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[orders/substitute] error:', error);
  return NextResponse.json({ error: 'Could not process substitute request.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const sp = req.nextUrl.searchParams;
    const orderId = (sp.get('orderId') || '').trim();
    const itemIndex = Number(sp.get('itemIndex'));

    if (!orderId || orderId.includes('/') || !Number.isInteger(itemIndex) || itemIndex < 0) {
      return NextResponse.json({ error: 'Valid orderId and itemIndex are required.' }, { status: 400 });
    }

    const orderSnap = await adminDb.collection('orders').doc(orderId).get();
    if (!orderSnap.exists) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }
    const order = orderSnap.data() as OrderRecord;
    const isSellerOwner = order.storeOwnerUid === identity.uid;
    if (!isSellerOwner && !isAdminRole(identity.role)) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const items = Array.isArray(order.items) ? order.items : [];
    const original = items[itemIndex];
    if (!original) {
      return NextResponse.json({ error: 'Order item not found.' }, { status: 404 });
    }

    const [storeSnap, candidatesSnap] = await Promise.all([
      adminDb.collection('stores').doc(order.storeId).get(),
      adminDb
        .collection('store_items')
        .where('storeId', '==', order.storeId)
        .limit(MAX_CANDIDATE_FETCH)
        .get(),
    ]);

    const storeData = storeSnap.exists ? storeSnap.data() || {} : {};
    const planId = getCanonicalSubstitutePlan(storeData);
    const preferredMap =
      storeData.preferredSubstitutes && typeof storeData.preferredSubstitutes === 'object'
        ? (storeData.preferredSubstitutes as Record<string, string>)
        : {};
    const preferredSubstituteId = preferredMap[original.storeItemId] || null;

    // Enrich original item brand/variant from loaded candidate pool with zero extra reads
    let origBrand: string | undefined;
    let origVariant: string | undefined;
    const candidates: SubstituteCandidateInput[] = candidatesSnap.docs.map((docSnap) => {
      const d = docSnap.data() || {};
      if (docSnap.id === original.storeItemId) {
        origBrand = typeof d.brand === 'string' ? d.brand : undefined;
        origVariant = typeof d.variantGroupId === 'string' ? d.variantGroupId : undefined;
      }
      const masterOrId =
        typeof d.masterItemId === 'string' && d.masterItemId ? d.masterItemId : docSnap.id;
      return {
        id: docSnap.id,
        storeId: String(d.storeId || ''),
        masterItemId: typeof d.masterItemId === 'string' ? d.masterItemId : undefined,
        categoryId: typeof d.categoryId === 'string' ? d.categoryId : '',
        brand: typeof d.brand === 'string' ? d.brand : undefined,
        variantGroupId: typeof d.variantGroupId === 'string' ? d.variantGroupId : undefined,
        name: (d.name as { en: string; kn: string }) || { en: 'Item', kn: 'ವಸ್ತು' },
        unit: typeof d.unit === 'string' ? d.unit : '',
        imageUrl: resolveServerProductImage(
          masterOrId,
          typeof d.imageUrl === 'string' ? d.imageUrl : '',
          'medium'
        ),
        hasVerifiedImage: d.hasVerifiedImage === true,
        mrp: Number(d.mrp ?? d.sellingPrice ?? 0),
        sellingPrice: Number(d.sellingPrice ?? 0),
        stockQty: typeof d.stockQty === 'number' ? d.stockQty : undefined,
        isAvailable: d.isAvailable !== false,
        isDeleted: d.isDeleted === true,
        status: typeof d.status === 'string' ? d.status : undefined,
      };
    });

    const suggestions = rankSubstituteCandidates({
      original: {
        storeItemId: original.storeItemId,
        categoryId: original.categoryId,
        unit: original.unit,
        unitPrice: original.unitPrice,
        qty: original.qty,
        brand: origBrand,
        variantGroupId: origVariant,
      },
      candidates,
      preferredSubstituteId,
    });

    return NextResponse.json(
      {
        ok: true,
        planId,
        suggestions,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json().catch(() => null)) as {
      orderId?: unknown;
      action?: unknown;
      itemIndex?: unknown;
      substituteStoreItemId?: unknown;
      proposalId?: unknown;
    } | null;

    if (!body || typeof body.orderId !== 'string' || !body.orderId.trim() || body.orderId.includes('/')) {
      return NextResponse.json({ error: 'Valid orderId is required.' }, { status: 400 });
    }
    const orderId = body.orderId.trim();
    const action = String(body.action || '').trim().toUpperCase();
    if (!['PROPOSE', 'ACCEPT', 'SKIP_BUYER', 'SKIP_ITEM'].includes(action)) {
      return NextResponse.json({ error: 'Invalid substitute action.' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(orderId);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const result = await adminDb.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        throw new ApiAuthenticationError('Order not found.', 404, 'ORDER_NOT_FOUND');
      }
      const order = orderSnap.data() as OrderRecord;
      const isSellerOwner = order.storeOwnerUid === identity.uid;
      const isBuyerOwner = order.customerUid === identity.uid;
      const isAdmin = isAdminRole(identity.role);
      const items = Array.isArray(order.items) ? [...order.items] : [];
      const substitutions = Array.isArray(order.substitutions) ? [...order.substitutions] : [];

      if (action === 'PROPOSE') {
        if (!isSellerOwner && !isAdmin) {
          throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
        }
        if (!PACKING_ALLOWED_STATUSES.has(order.status)) {
          throw new ApiAuthenticationError(
            'Substitutes can only be proposed while packing this order.',
            400,
            'INVALID_ORDER_STATUS'
          );
        }
        const itemIndex = Number(body.itemIndex);
        if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= items.length) {
          throw new ApiAuthenticationError('Invalid order item index.', 400, 'INVALID_ITEM_INDEX');
        }
        const subItemId =
          typeof body.substituteStoreItemId === 'string' ? body.substituteStoreItemId.trim() : '';
        if (!subItemId || subItemId.includes('/')) {
          throw new ApiAuthenticationError('Valid substitute item is required.', 400, 'INVALID_SUBSTITUTE');
        }

        const original = items[itemIndex];
        const subRef = adminDb.collection('store_items').doc(subItemId);
        const subSnap = await tx.get(subRef);
        if (!subSnap.exists) {
          throw new ApiAuthenticationError('Substitute item not found.', 404, 'SUBSTITUTE_NOT_FOUND');
        }
        const subData = subSnap.data() || {};
        if (
          String(subData.storeId || '') !== order.storeId ||
          subData.isDeleted === true ||
          subData.isAvailable === false ||
          (subData.status && subData.status !== 'APPROVED')
        ) {
          throw new ApiAuthenticationError('Substitute item is not currently available.', 409, 'SUBSTITUTE_UNAVAILABLE');
        }
        const origQty = Math.max(1, Math.floor(Number(original.qty || 1)));
        if (typeof subData.stockQty === 'number' && subData.stockQty < origQty) {
          throw new ApiAuthenticationError('Insufficient stock for selected substitute.', 409, 'INSUFFICIENT_STOCK');
        }

        const subPrice = Number(subData.sellingPrice ?? 0);
        const origPrice = Number(original.unitPrice ?? 0);
        if (!Number.isFinite(subPrice) || subPrice <= 0) {
          throw new ApiAuthenticationError('Invalid substitute item price.', 400, 'INVALID_PRICE');
        }
        const masterOrId =
          typeof subData.masterItemId === 'string' && subData.masterItemId
            ? subData.masterItemId
            : subSnap.id;
        const priceDeltaInr = Math.round((subPrice - origPrice) * origQty);

        const proposal: SubstituteProposal = {
          id: `sub_${nowMs}_${itemIndex}`,
          originalItemIndex: itemIndex,
          originalStoreItemId: original.storeItemId,
          originalName: original.name,
          originalUnit: original.unit,
          originalUnitPrice: origPrice,
          originalQty: origQty,
          substituteStoreItemId: subSnap.id,
          substituteMasterItemId: masterOrId,
          substituteName: (subData.name as { en: string; kn: string }) || original.name,
          substituteUnit: typeof subData.unit === 'string' ? subData.unit : '',
          substituteUnitPrice: subPrice,
          substituteImageUrl: resolveServerProductImage(
            masterOrId,
            typeof subData.imageUrl === 'string' ? subData.imageUrl : '',
            'medium'
          ),
          substituteCategoryId: typeof subData.categoryId === 'string' ? subData.categoryId : '',
          priceDeltaInr,
          status: 'PENDING',
          proposedAt: nowIso,
          expiresAt: new Date(nowMs + SUBSTITUTE_HOLD_WINDOW_MS).toISOString(),
          proposedByUid: identity.uid,
        };

        const filtered = substitutions.filter(
          (p) => !(p.originalItemIndex === itemIndex && p.status === 'PENDING')
        );
        const nextSubs = [...filtered, proposal];
        tx.update(orderRef, {
          substitutions: nextSubs,
          updatedAt: nowIso,
        });
        return { substitutions: nextSubs, items, itemsSubtotal: order.itemsSubtotal, grandTotal: order.grandTotal };
      }

      if (action === 'ACCEPT') {
        if (!isBuyerOwner) {
          throw new ApiAuthenticationError(
            'Only the customer can approve a substitute item.',
            403,
            'BUYER_ONLY'
          );
        }
        const proposalId = typeof body.proposalId === 'string' ? body.proposalId.trim() : '';
        const pIdx = substitutions.findIndex((p) => p.id === proposalId);
        if (pIdx < 0) {
          throw new ApiAuthenticationError('Substitute proposal not found.', 404, 'PROPOSAL_NOT_FOUND');
        }
        const prop = substitutions[pIdx];
        if (prop.status !== 'PENDING') {
          throw new ApiAuthenticationError('This proposal is no longer pending.', 409, 'PROPOSAL_RESOLVED');
        }
        if (Date.parse(prop.expiresAt) <= nowMs) {
          substitutions[pIdx] = {
            ...prop,
            status: 'HELD_EXPIRED',
            resolvedAt: nowIso,
            resolvedBy: 'auto_hold',
          };
          tx.update(orderRef, { substitutions, updatedAt: nowIso });
          throw new ApiAuthenticationError(
            'This substitute offer expired after 5 minutes.',
            409,
            'PROPOSAL_EXPIRED'
          );
        }
        const targetIdx = items.findIndex((it) => it.storeItemId === prop.originalStoreItemId);
        if (targetIdx < 0 || !prop.substituteStoreItemId || !prop.substituteUnitPrice) {
          throw new ApiAuthenticationError('Original order item is no longer present.', 409, 'ITEM_NOT_FOUND');
        }

        const origLine = items[targetIdx];
        const qty = Math.max(1, Math.floor(Number(origLine.qty || 1)));
        const nextUnitPrice = Number(prop.substituteUnitPrice);
        items[targetIdx] = {
          ...origLine,
          storeItemId: prop.substituteStoreItemId,
          masterItemId: prop.substituteMasterItemId || prop.substituteStoreItemId,
          categoryId: prop.substituteCategoryId || origLine.categoryId,
          name: prop.substituteName || origLine.name,
          unit: prop.substituteUnit || origLine.unit,
          unitPrice: nextUnitPrice,
          lineTotal: Math.round(nextUnitPrice * qty),
          imageUrl: prop.substituteImageUrl || origLine.imageUrl,
        };

        const totals = recomputeOrderTotals(order, items);
        const prepaidAdj = isOrderPrepaid(order) && prop.priceDeltaInr !== 0;
        substitutions[pIdx] = {
          ...prop,
          status: 'ACCEPTED',
          resolvedAt: nowIso,
          resolvedBy: 'buyer',
          ...(prepaidAdj ? { prepaidAdjustmentNote: true } : {}),
        };

        tx.update(orderRef, {
          items,
          substitutions,
          itemsSubtotal: totals.itemsSubtotal,
          grandTotal: totals.grandTotal,
          updatedAt: nowIso,
        });

        // Persist accepted substitute preference on store doc (powers rule (c) with zero extra scans)
        if (order.storeId) {
          const storeRef = adminDb.collection('stores').doc(order.storeId);
          tx.set(
            storeRef,
            {
              preferredSubstitutes: {
                [prop.originalStoreItemId]: prop.substituteStoreItemId,
              },
            },
            { merge: true }
          );
        }

        return { substitutions, items, ...totals };
      }

      if (action === 'SKIP_BUYER') {
        if (!isBuyerOwner) {
          throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
        }
        const proposalId = typeof body.proposalId === 'string' ? body.proposalId.trim() : '';
        const pIdx = substitutions.findIndex((p) => p.id === proposalId);
        if (pIdx < 0) {
          throw new ApiAuthenticationError('Substitute proposal not found.', 404, 'PROPOSAL_NOT_FOUND');
        }
        const prop = substitutions[pIdx];
        if (prop.status !== 'PENDING') {
          return { substitutions, items, itemsSubtotal: order.itemsSubtotal, grandTotal: order.grandTotal };
        }
        substitutions[pIdx] = {
          ...prop,
          status: 'SKIPPED',
          resolvedAt: nowIso,
          resolvedBy: 'buyer',
        };
        tx.update(orderRef, { substitutions, updatedAt: nowIso });
        return { substitutions, items, itemsSubtotal: order.itemsSubtotal, grandTotal: order.grandTotal };
      }

      // SKIP_ITEM (Seller / Admin removes only the OOS item without cancelling the order)
      if (!isSellerOwner && !isAdmin) {
        throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
      }
      if (!PACKING_ALLOWED_STATUSES.has(order.status)) {
        throw new ApiAuthenticationError(
          'Items can only be skipped while packing this order.',
          400,
          'INVALID_ORDER_STATUS'
        );
      }
      const itemIndex = Number(body.itemIndex);
      if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= items.length) {
        throw new ApiAuthenticationError('Invalid order item index.', 400, 'INVALID_ITEM_INDEX');
      }
      if (items.length <= 1) {
        throw new ApiAuthenticationError(
          'Cannot skip the last item in an order. Use Reject or Cancel instead.',
          400,
          'LAST_ITEM_USE_CANCEL'
        );
      }

      const removed = items[itemIndex];
      const nextItems = items.filter((_, idx) => idx !== itemIndex);
      const totals = recomputeOrderTotals(order, nextItems);
      const prepaidAdj = isOrderPrepaid(order);

      const pendingIdx = substitutions.findIndex(
        (p) => p.originalStoreItemId === removed.storeItemId && (p.status === 'PENDING' || p.status === 'HELD_EXPIRED' || p.status === 'SKIPPED')
      );
      if (pendingIdx >= 0) {
        const prev = substitutions[pendingIdx];
        const expired = prev.status === 'PENDING' && Date.parse(prev.expiresAt) <= nowMs;
        substitutions[pendingIdx] = {
          ...prev,
          status: 'SKIPPED',
          resolvedAt: nowIso,
          resolvedBy: expired ? 'auto_hold' : 'seller',
          ...(prepaidAdj ? { prepaidAdjustmentNote: true } : {}),
        };
      } else {
        substitutions.push({
          id: `skip_${nowMs}_${itemIndex}`,
          originalItemIndex: itemIndex,
          originalStoreItemId: removed.storeItemId,
          originalName: removed.name,
          originalUnit: removed.unit,
          originalUnitPrice: Number(removed.unitPrice || 0),
          originalQty: Math.max(1, Math.floor(Number(removed.qty || 1))),
          priceDeltaInr: -Math.round(Number(removed.lineTotal || 0)),
          status: 'SKIPPED',
          proposedAt: nowIso,
          expiresAt: nowIso,
          proposedByUid: identity.uid,
          resolvedAt: nowIso,
          resolvedBy: 'seller',
          ...(prepaidAdj ? { prepaidAdjustmentNote: true } : {}),
        });
      }

      tx.update(orderRef, {
        items: nextItems,
        substitutions,
        itemsSubtotal: totals.itemsSubtotal,
        grandTotal: totals.grandTotal,
        updatedAt: nowIso,
      });

      return { substitutions, items: nextItems, ...totals };
    });

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return handleError(error);
  }
}
