import { adminDb } from '@/lib/firebase/admin';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { notifyOrderParticipants } from '@/lib/notifications/dispatcher.server';
import { CACHE_TAGS, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import {
  applyCouponRollbackWritesInTransaction,
  findOfferByCouponCode,
  prepareCouponRollbackReadsInTransaction,
} from '@/lib/offers/coupon-engine';
import {
  applyStoreAcceptanceWriteInTransaction,
  prepareStoreAcceptanceReadInTransaction,
} from '@/lib/ranking/personalization.server';
import {
  applyReferralOffsetRollbackInTransaction,
  prepareReferralOffsetRollbackInTransaction,
} from '@/lib/orders/referral-offset.server';

type OrderData = FirebaseFirestore.DocumentData;

const DEFAULT_PLATFORM_COMMISSION_RATE = 0;

function safeNonNegativeAmount(value: unknown): number {
  const num = Number(value ?? 0);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function safeCommissionRate(value: unknown): number {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_PLATFORM_COMMISSION_RATE;
  }
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate <= 0.2
    ? rate
    : DEFAULT_PLATFORM_COMMISSION_RATE;
}

function toMillis(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const toMillisFn = (value as { toMillis?: () => number }).toMillis;
    if (typeof toMillisFn === 'function') return toMillisFn();
  }
  const parsed = Date.parse(String(value || ''));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function timeoutForStatus(
  status: string,
  timeouts: Awaited<ReturnType<typeof getPlatformSettings>>['orderInactivityTimeouts']
): number {
  switch (status) {
    case 'PENDING_ACCEPTANCE':
      return timeouts.pendingAcceptanceMinutes;
    case 'ACCEPTED':
      return timeouts.acceptedMinutes;
    case 'PREPARING':
      return timeouts.preparingMinutes;
    case 'READY_FOR_PICKUP':
      return timeouts.readyForPickupMinutes;
    case 'OUT_FOR_DELIVERY':
      return timeouts.outForDeliveryMinutes;
    case 'DELIVERED':
      return timeouts.deliveredMinutes;
    default:
      return 0;
  }
}

function inactivitySince(order: OrderData): number {
  return toMillis(order.status === 'DELIVERED' ? order.deliveredAt || order.updatedAt : order.updatedAt) ||
    toMillis(order.createdAt);
}

function staleOrderAction(
  order: OrderData,
  timeouts: Awaited<ReturnType<typeof getPlatformSettings>>['orderInactivityTimeouts'],
  now: number
): { status: 'AUTO_CANCELLED' | 'COMPLETED'; reason?: string } | null {
  const status = String(order.status || '');
  const timeoutMinutes = timeoutForStatus(status, timeouts);
  if (timeoutMinutes <= 0) return null;
  if (
    status === 'PENDING_ACCEPTANCE' &&
    toMillis(order.acceptDeadlineAt) > 0 &&
    now >= toMillis(order.acceptDeadlineAt)
  ) {
    const deadlineMinutes = Math.max(
      1,
      Math.round(Number(order.autoCancelMinutes || timeoutMinutes))
    );
    return {
      status: 'AUTO_CANCELLED',
      reason: `Auto-cancelled: Store did not accept the order within ${deadlineMinutes} minutes.`,
    };
  }
  const since = inactivitySince(order);
  if (!since || now - since < timeoutMinutes * 60_000) return null;

  if (status === 'DELIVERED') {
    return { status: 'COMPLETED' };
  }

  const stage = {
    PENDING_ACCEPTANCE: 'accept the order',
    ACCEPTED: 'start preparing the order',
    PREPARING: 'mark the order ready or out for delivery',
    READY_FOR_PICKUP: 'complete pickup handoff',
    OUT_FOR_DELIVERY: 'complete delivery',
  }[status];
  if (!stage) return null;
  return {
    status: 'AUTO_CANCELLED',
    reason: `Auto-cancelled: Store did not ${stage} within ${timeoutMinutes} minutes.`,
  };
}

export async function restoreOrderStockInTransaction(
  tx: FirebaseFirestore.Transaction,
  order: OrderData,
  nowIso: string
): Promise<number> {
  if (!order.stockDeducted || order.stockRestored) return 0;
  const restoreMap = new Map<string, number>();
  const items = Array.isArray(order.items) ? (order.items as OrderData[]) : [];
  for (const line of items) {
    const lineQty = Math.max(1, Math.floor(Number(line.qty || 1)));
    if (line.isCombo && Array.isArray(line.bundleConstituents)) {
      for (const constituent of line.bundleConstituents as OrderData[]) {
        const itemId = String(constituent.storeItemId || '');
        if (!itemId) continue;
        const quantity = Math.max(1, Math.floor(Number(constituent.qtyPerBundle || 1))) * lineQty;
        restoreMap.set(itemId, (restoreMap.get(itemId) || 0) + quantity);
      }
    } else {
      const itemId = String(line.storeItemId || '');
      if (itemId) restoreMap.set(itemId, (restoreMap.get(itemId) || 0) + lineQty);
    }
  }

  const ids = [...restoreMap.keys()];
  if (ids.length === 0) return 0;
  const snapshots = await tx.getAll(
    ...ids.map((id) => adminDb.collection('store_items').doc(id))
  );
  let restored = 0;
  for (const snapshot of snapshots) {
    const item = snapshot.data();
    if (!snapshot.exists || typeof item?.stockQty !== 'number') continue;
    tx.update(snapshot.ref, {
      stockQty: item.stockQty + (restoreMap.get(snapshot.id) || 0),
      isAvailable: true,
      updatedAt: nowIso,
    });
    restored++;
  }
  return restored;
}

export async function postOrderDuesInTransaction(
  tx: FirebaseFirestore.Transaction,
  orderRef: FirebaseFirestore.DocumentReference,
  order: OrderData,
  nowIso: string,
  referral?: {
    ref: FirebaseFirestore.DocumentReference;
    minimumOrderInr: number;
  }
): Promise<{ duesAdded: number; duesBalance?: number; isPausedForDues?: boolean; referralCreditedInr: number }> {
  if (order.duesPostedAt) {
    return { duesAdded: 0, referralCreditedInr: 0 };
  }

  const existingLedgerSnap = await tx.get(
    adminDb.collection('ledger_entries').where('orderId', '==', orderRef.id).limit(5)
  );
  const existingDuesDoc = existingLedgerSnap.docs.find((doc) => {
    const entryType = String(doc.get('entryType') || '');
    return (
      entryType !== 'REFERRAL_CREDIT_OFFSET' &&
      entryType !== 'REFERRAL_CREDIT_REVERSAL'
    );
  });
  if (existingDuesDoc) {
    tx.update(orderRef, {
      duesPostedAt: existingDuesDoc.get('createdAt') || nowIso,
    });
    return {
      duesAdded: Number(existingDuesDoc.get('totalAddedDues') || 0),
      duesBalance: Number(existingDuesDoc.get('duesBalanceAfter') || 0),
      referralCreditedInr: 0,
    };
  }

  const storeRef = adminDb.collection('stores').doc(String(order.storeId || ''));
  const [storeSnap, platformSettings] = await Promise.all([
    tx.get(storeRef),
    getPlatformSettings(),
  ]);
  const storeData = storeSnap.exists ? storeSnap.data()! : {};
  const subtotal = safeNonNegativeAmount(order.itemsSubtotal);
  const commissionRate = safeCommissionRate(platformSettings.commissionRate);
  const commissionDue = Math.max(0, Math.round(subtotal * commissionRate));
  const platformDeliveryDue =
    order.deliveryFeeOwner === 'PLATFORM' ? safeNonNegativeAmount(order.deliveryFee) : 0;
  const totalAddedDues = commissionDue + platformDeliveryDue;
  const currentDues = safeNonNegativeAmount(storeData.duesBalance);
  const nextDues = currentDues + totalAddedDues;
  const maxPendingDuesRaw = Number(platformSettings.storeSuspensionRules?.maxPendingDuesInr ?? 2500);
  const maxPendingDuesInr =
    Number.isFinite(maxPendingDuesRaw) && maxPendingDuesRaw >= 0 ? maxPendingDuesRaw : 2500;
  const shouldPause = maxPendingDuesInr > 0 && nextDues >= maxPendingDuesInr;

  const spentReferralCredit =
    Math.max(0, Number(order.referralCreditUsed || 0)) > 0 ||
    order.referralOffsetApplied === true;

  let pendingReferral: FirebaseFirestore.DocumentSnapshot | null = null;
  let referrerSnap: FirebaseFirestore.DocumentSnapshot | null = null;
  let referrerRef: FirebaseFirestore.DocumentReference | null = null;
  if (referral && subtotal >= referral.minimumOrderInr && !spentReferralCredit) {
    pendingReferral = await tx.get(referral.ref);
    const referrerUid = String(pendingReferral.get('referrerUid') || '');
    if (
      pendingReferral.exists &&
      pendingReferral.get('status') === 'PENDING_FIRST_ORDER' &&
      referrerUid
    ) {
      referrerRef = adminDb.collection('users').doc(referrerUid);
      referrerSnap = await tx.get(referrerRef);
    }
  }

  const ledgerRef = adminDb.collection('ledger_entries').doc();
  tx.set(ledgerRef, {
    id: ledgerRef.id,
    entryType: 'ORDER_DUES',
    storeId: order.storeId,
    orderId: order.id || orderRef.id,
    cityId: order.cityId,
    commissionDue,
    platformDeliveryDue,
    totalAddedDues,
    duesBalanceAfter: nextDues,
    autoPausedTriggered: shouldPause,
    createdAt: nowIso,
  });
  if (storeSnap.exists) {
    tx.update(storeRef, {
      duesBalance: nextDues,
      isPausedForDues: shouldPause ? true : Boolean(storeData.isPausedForDues),
      updatedAt: nowIso,
    });
  }

  let referralCreditedInr = 0;
  const rewardInr = Number(pendingReferral?.get('rewardInr') || 0);
  if (
    !spentReferralCredit &&
    pendingReferral?.exists &&
    referrerRef &&
    referrerSnap?.exists &&
    rewardInr > 0
  ) {
    tx.set(
      referrerRef,
      {
        walletBalance: Number(referrerSnap.get('walletBalance') || 0) + rewardInr,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    tx.update(pendingReferral.ref, {
      status: 'CREDITED',
      creditedOrderId: order.id || orderRef.id,
      creditedAt: nowIso,
    });
    referralCreditedInr = rewardInr;
  }
  tx.update(orderRef, { duesPostedAt: nowIso });

  return {
    duesAdded: totalAddedDues,
    duesBalance: nextDues,
    isPausedForDues: shouldPause,
    referralCreditedInr,
  };
}

export async function evaluateAndAutoCancelStaleOrders(
  candidates: Array<{ id: string; data: OrderData }>,
  maxMutations = 5
): Promise<Map<string, OrderData>> {
  const settings = await getPlatformSettings();
  const maxPendingDuesInr = Number(settings.storeSuspensionRules?.maxPendingDuesInr ?? 2500);
  const now = Date.now();
  const updated = new Map<string, OrderData>();
  const touchedStoreIds = new Set<string>();
  const touchedCityIds = new Set<string>();
  let mutations = 0;

  for (const candidate of candidates) {
    if (mutations >= maxMutations) break;
    const candidateAction = staleOrderAction(candidate.data, settings.orderInactivityTimeouts, now);
    if (!candidateAction) continue;

    const orderRef = adminDb.collection('orders').doc(candidate.id);
    const nowIso = new Date(now).toISOString();
    const preResolvedOfferId =
      candidateAction.status === 'AUTO_CANCELLED' &&
      candidate.data.couponCode &&
      !candidate.data.couponOfferId &&
      candidate.data.couponRestored !== true
        ? await findOfferByCouponCode(String(candidate.data.couponCode))
            .then((o) => o?.id || null)
            .catch(() => null)
        : null;

    const transactionResult = await adminDb.runTransaction(async (tx) => {
      const fresh = await tx.get(orderRef);
      if (!fresh.exists) return null;
      const order = fresh.data()!;
      const action = staleOrderAction(order, settings.orderInactivityTimeouts, now);
      if (!action) return null;

      if (action.status === 'AUTO_CANCELLED') {
        const [preparedCouponRollback, preparedStoreAcceptance, preparedReferralRollback] =
          await Promise.all([
            prepareCouponRollbackReadsInTransaction(tx, order, preResolvedOfferId),
            prepareStoreAcceptanceReadInTransaction(
              tx,
              String(order.storeId || ''),
              Boolean(order.rankingAcceptanceTrackedAt)
            ),
            prepareReferralOffsetRollbackInTransaction(tx, orderRef, order),
          ]);
        const restoredCount = await restoreOrderStockInTransaction(tx, order, nowIso);
        const couponRolledBack = applyCouponRollbackWritesInTransaction(
          tx,
          preparedCouponRollback,
          nowIso
        );
        const acceptanceUpdated = applyStoreAcceptanceWriteInTransaction(
          tx,
          preparedStoreAcceptance,
          'EXPIRED',
          nowIso
        );
        const referralRollback = applyReferralOffsetRollbackInTransaction(
          tx,
          preparedReferralRollback,
          maxPendingDuesInr,
          nowIso
        );
        const orderPatch = {
          status: 'AUTO_CANCELLED',
          paymentStatus: order.paymentStatus === 'PAID_CONFIRMED' ? 'PAID_CONFIRMED' : 'AUTO_CANCELLED',
          cancellationCode: 'SLA_TIMEOUT',
          cancellationReason: action.reason,
          pickupCode: null,
          isLockedForEdit: true,
          isLockedForCancel: true,
          ...(restoredCount > 0 ? { stockRestored: true } : {}),
          ...(couponRolledBack ? { couponRestored: true } : {}),
          ...(acceptanceUpdated ? { rankingAcceptanceTrackedAt: nowIso } : {}),
          ...referralRollback.orderPatch,
          updatedAt: nowIso,
        };
        tx.update(orderRef, orderPatch);
        return {
          ...order,
          ...orderPatch,
          _storeTouched: referralRollback.storeTouched,
        };
      }

      await postOrderDuesInTransaction(tx, orderRef, order, nowIso);
      tx.update(orderRef, {
        status: 'COMPLETED',
        completedAt: nowIso,
        completedBy: 'system:auto-timeout',
        isLockedForEdit: true,
        isLockedForCancel: true,
        updatedAt: nowIso,
      });
      return { ...order, status: 'COMPLETED', completedAt: nowIso, updatedAt: nowIso };
    });

    if (!transactionResult) continue;
    mutations++;
    const { _storeTouched, ...cleanResult } = transactionResult as OrderData & {
      _storeTouched?: boolean;
    };
    if (_storeTouched || cleanResult.status === 'COMPLETED' || cleanResult.status === 'AUTO_CANCELLED') {
      if (typeof cleanResult.storeId === 'string' && cleanResult.storeId) {
        touchedStoreIds.add(cleanResult.storeId);
      }
      if (typeof cleanResult.cityId === 'string' && cleanResult.cityId) {
        touchedCityIds.add(cleanResult.cityId);
      }
    }
    updated.set(candidate.id, { ...cleanResult, id: candidate.id });
    await notifyOrderParticipants({
      orderId: candidate.id,
      customerUid: String(candidate.data.customerUid || ''),
      storeOwnerUid: String(candidate.data.storeOwnerUid || ''),
      title:
        cleanResult.status === 'AUTO_CANCELLED'
          ? `Order Auto-Cancelled (#HD-${candidate.id.slice(0, 8).toUpperCase()})`
          : `Order Completed (#HD-${candidate.id.slice(0, 8).toUpperCase()})`,
      customerMessage:
        cleanResult.status === 'AUTO_CANCELLED'
          ? `The order was automatically cancelled because the store did not advance it in time. ${String('cancellationReason' in cleanResult ? cleanResult.cancellationReason || '' : '')}`
          : 'Your order has been completed after the receipt confirmation window expired.',
      sellerMessage:
        cleanResult.status === 'AUTO_CANCELLED'
          ? `Order #HD-${candidate.id.slice(0, 8).toUpperCase()} was auto-cancelled because it was not advanced in time.`
          : `Order #HD-${candidate.id.slice(0, 8).toUpperCase()} was automatically completed after the receipt window.`,
      dedupeKey: `order_lifecycle_${candidate.id}_${String(cleanResult.status).toLowerCase()}`,
    });
  }

  if (touchedStoreIds.size > 0 || touchedCityIds.size > 0) {
    // Scope invalidation to affected store(s) and admin overview; avoid town-wide catalog cache thrashing
    // on every order lifecycle event (city catalog & sales signals refresh on their short TTLs).
    revalidateCacheTags([
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...Array.from(touchedStoreIds).map(storeTag),
    ]);
  }
  return updated;
}
