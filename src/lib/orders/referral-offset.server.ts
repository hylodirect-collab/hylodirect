import 'server-only';

import { adminDb } from '@/lib/firebase/admin';

type OrderData = FirebaseFirestore.DocumentData;

export type PreparedReferralOffsetSettlement =
  | { action: 'NONE' }
  | { action: 'ALREADY_APPLIED'; amount: number }
  | {
      action: 'APPLY';
      amount: number;
      buyerRef: FirebaseFirestore.DocumentReference;
      nextWallet: number;
      storeRef: FirebaseFirestore.DocumentReference;
      storeExists: boolean;
      ledgerRef: FirebaseFirestore.DocumentReference;
      duesOffset: number;
      planCreditAdded: number;
      nextDues: number;
      nextPlanCredit: number;
      cityId: string;
    };

export type PreparedReferralOffsetRollback =
  | { action: 'NONE' }
  | { action: 'CLEAR_RESERVATION' }
  | { action: 'ALREADY_REVERSED'; refundAmount: number }
  | {
      action: 'REVERSE';
      orderId: string;
      refundAmount: number;
      buyerRef: FirebaseFirestore.DocumentReference;
      nextWallet: number;
      storeRef: FirebaseFirestore.DocumentReference;
      storeExists: boolean;
      storePausedForDues: boolean;
      reversalLedgerRef: FirebaseFirestore.DocumentReference;
      duesRestored: number;
      actualPlanCreditDeducted: number;
      nextDues: number;
      nextPlanCredit: number;
      cityId: string;
    };

/**
 * Phase 1 (reads only): Prepare atomic referral wallet deduction + store ledger offset at ACCEPTED.
 * Re-checks buyer `walletBalance >= referralCreditUsed` inside the transaction to prevent double-spend.
 */
export async function prepareReferralOffsetSettlementInTransaction(
  tx: FirebaseFirestore.Transaction,
  orderRef: FirebaseFirestore.DocumentReference,
  order: OrderData
): Promise<PreparedReferralOffsetSettlement> {
  const requestedCredit = Math.max(0, Math.floor(Number(order.referralCreditUsed || 0)));
  if (
    requestedCredit <= 0 ||
    order.referralOffsetApplied === true ||
    order.referralOffsetReversed === true
  ) {
    return { action: 'NONE' };
  }

  const buyerUid = String(order.customerUid || '').trim();
  const storeId = String(order.storeId || '').trim();
  if (!buyerUid || !storeId) {
    throw new Error('REFERRAL_CREDIT_UNAVAILABLE');
  }

  const buyerRef = adminDb.collection('users').doc(buyerUid);
  const storeRef = adminDb.collection('stores').doc(storeId);
  const ledgerRef = adminDb.collection('ledger_entries').doc(`ref_offset_${orderRef.id}`);

  const [buyerSnap, storeSnap, ledgerSnap] = await Promise.all([
    tx.get(buyerRef),
    tx.get(storeRef),
    tx.get(ledgerRef),
  ]);

  if (ledgerSnap.exists) {
    return { action: 'ALREADY_APPLIED', amount: requestedCredit };
  }

  const walletBalance = Math.max(0, Number(buyerSnap.exists ? buyerSnap.get('walletBalance') : 0));
  if (walletBalance < requestedCredit) {
    throw new Error('REFERRAL_CREDIT_UNAVAILABLE');
  }

  const currentDues = Math.max(0, Number(storeSnap.exists ? storeSnap.get('duesBalance') : 0));
  const currentPlanCredit = Math.max(
    0,
    Number(storeSnap.exists ? storeSnap.get('planCreditBalance') : 0)
  );
  const duesOffset = Math.min(currentDues, requestedCredit);
  const planCreditAdded = requestedCredit - duesOffset;
  const nextDues = currentDues - duesOffset;
  const nextPlanCredit = currentPlanCredit + planCreditAdded;

  return {
    action: 'APPLY',
    amount: requestedCredit,
    buyerRef,
    nextWallet: walletBalance - requestedCredit,
    storeRef,
    storeExists: storeSnap.exists,
    ledgerRef,
    duesOffset,
    planCreditAdded,
    nextDues,
    nextPlanCredit,
    cityId: String(order.cityId || (storeSnap.exists ? storeSnap.get('cityId') : '') || 'shiggaon'),
  };
}

/**
 * Phase 2 (writes only): Apply referral wallet deduction + `-referralCreditUsed` store offset.
 */
export function applyReferralOffsetSettlementInTransaction(
  tx: FirebaseFirestore.Transaction,
  prepared: PreparedReferralOffsetSettlement,
  orderRef: FirebaseFirestore.DocumentReference,
  nowIso: string
): {
  applied: boolean;
  amount: number;
  duesOffset: number;
  planCreditAdded: number;
  orderPatch: Record<string, unknown>;
} {
  if (prepared.action === 'NONE') {
    return { applied: false, amount: 0, duesOffset: 0, planCreditAdded: 0, orderPatch: {} };
  }
  if (prepared.action === 'ALREADY_APPLIED') {
    return {
      applied: true,
      amount: prepared.amount,
      duesOffset: 0,
      planCreditAdded: 0,
      orderPatch: { referralOffsetApplied: true },
    };
  }

  tx.set(
    prepared.buyerRef,
    {
      walletBalance: prepared.nextWallet,
      updatedAt: nowIso,
    },
    { merge: true }
  );

  if (prepared.storeExists) {
    tx.update(prepared.storeRef, {
      duesBalance: prepared.nextDues,
      ...(prepared.planCreditAdded > 0 ? { planCreditBalance: prepared.nextPlanCredit } : {}),
      updatedAt: nowIso,
    });
  }

  tx.set(prepared.ledgerRef, {
    id: prepared.ledgerRef.id,
    entryType: 'REFERRAL_CREDIT_OFFSET',
    storeId: prepared.storeRef.id,
    orderId: orderRef.id,
    cityId: prepared.cityId,
    commissionDue: 0,
    platformDeliveryDue: 0,
    totalAddedDues: -prepared.amount,
    duesOffsetInr: prepared.duesOffset,
    planCreditAddedInr: prepared.planCreditAdded,
    duesBalanceAfter: prepared.nextDues,
    planCreditBalanceAfter: prepared.nextPlanCredit,
    createdAt: nowIso,
  });

  return {
    applied: true,
    amount: prepared.amount,
    duesOffset: prepared.duesOffset,
    planCreditAdded: prepared.planCreditAdded,
    orderPatch: {
      referralOffsetApplied: true,
      referralOffsetAmount: prepared.amount,
      referralOffsetDuesInr: prepared.duesOffset,
      referralOffsetPlanCreditInr: prepared.planCreditAdded,
      referralOffsetAppliedAt: nowIso,
    },
  };
}

/**
 * Phase 1 (reads only): Prepare rollback/refund for REJECTED / CANCELLED / AUTO_CANCELLED orders before COMPLETED.
 */
export async function prepareReferralOffsetRollbackInTransaction(
  tx: FirebaseFirestore.Transaction,
  orderRef: FirebaseFirestore.DocumentReference,
  order: OrderData
): Promise<PreparedReferralOffsetRollback> {
  const reservedCredit = Math.max(0, Math.floor(Number(order.referralCreditUsed || 0)));
  const wasApplied = order.referralOffsetApplied === true;
  const alreadyReversed = order.referralOffsetReversed === true;

  if (!wasApplied || alreadyReversed) {
    if (reservedCredit > 0 && !wasApplied) {
      return { action: 'CLEAR_RESERVATION' };
    }
    return { action: 'NONE' };
  }

  const refundAmount = Math.max(
    0,
    Math.floor(Number(order.referralOffsetAmount ?? order.referralCreditUsed ?? 0))
  );
  if (refundAmount <= 0) {
    return { action: 'CLEAR_RESERVATION' };
  }

  const buyerUid = String(order.customerUid || '').trim();
  const storeId = String(order.storeId || '').trim();
  const buyerRef = adminDb.collection('users').doc(buyerUid || 'missing');
  const storeRef = adminDb.collection('stores').doc(storeId || 'missing');
  const offsetLedgerRef = adminDb.collection('ledger_entries').doc(`ref_offset_${orderRef.id}`);
  const reversalLedgerRef = adminDb.collection('ledger_entries').doc(`ref_reversal_${orderRef.id}`);

  const [buyerSnap, storeSnap, offsetSnap, reversalSnap] = await Promise.all([
    tx.get(buyerRef),
    tx.get(storeRef),
    tx.get(offsetLedgerRef),
    tx.get(reversalLedgerRef),
  ]);

  if (reversalSnap.exists) {
    return { action: 'ALREADY_REVERSED', refundAmount };
  }

  const rawDuesOffset =
    typeof order.referralOffsetDuesInr === 'number'
      ? order.referralOffsetDuesInr
      : offsetSnap.exists
        ? Number(offsetSnap.get('duesOffsetInr') ?? refundAmount)
        : refundAmount;
  const rawPlanCreditAdded =
    typeof order.referralOffsetPlanCreditInr === 'number'
      ? order.referralOffsetPlanCreditInr
      : offsetSnap.exists
        ? Number(offsetSnap.get('planCreditAddedInr') ?? 0)
        : 0;

  const duesToRestore = Math.max(0, Math.floor(Number(rawDuesOffset || 0)));
  const planCreditToDeduct = Math.max(0, Math.floor(Number(rawPlanCreditAdded || 0)));

  const currentWallet = Math.max(0, Number(buyerSnap.exists ? buyerSnap.get('walletBalance') : 0));
  const currentDues = Math.max(0, Number(storeSnap.exists ? storeSnap.get('duesBalance') : 0));
  const currentPlanCredit = Math.max(
    0,
    Number(storeSnap.exists ? storeSnap.get('planCreditBalance') : 0)
  );

  const actualPlanCreditDeducted = Math.min(currentPlanCredit, planCreditToDeduct);
  const duesRestored = duesToRestore + (planCreditToDeduct - actualPlanCreditDeducted);
  const nextDues = currentDues + duesRestored;
  const nextPlanCredit = currentPlanCredit - actualPlanCreditDeducted;

  return {
    action: 'REVERSE',
    orderId: orderRef.id,
    refundAmount,
    buyerRef,
    nextWallet: currentWallet + refundAmount,
    storeRef,
    storeExists: storeSnap.exists,
    storePausedForDues: Boolean(storeSnap.exists ? storeSnap.get('isPausedForDues') : false),
    reversalLedgerRef,
    duesRestored,
    actualPlanCreditDeducted,
    nextDues,
    nextPlanCredit,
    cityId: String(order.cityId || (storeSnap.exists ? storeSnap.get('cityId') : '') || 'shiggaon'),
  };
}

/**
 * Phase 2 (writes only): Refund buyer wallet and reverse store credit offset (or clear reservation).
 */
export function applyReferralOffsetRollbackInTransaction(
  tx: FirebaseFirestore.Transaction,
  prepared: PreparedReferralOffsetRollback,
  maxPendingDuesInr: number,
  nowIso: string
): {
  refundedInr: number;
  storeTouched: boolean;
  orderPatch: Record<string, unknown>;
} {
  if (prepared.action === 'NONE') {
    return { refundedInr: 0, storeTouched: false, orderPatch: {} };
  }
  if (prepared.action === 'CLEAR_RESERVATION') {
    return {
      refundedInr: 0,
      storeTouched: false,
      orderPatch: {
        referralCreditUsed: 0,
        referralOffsetApplied: false,
        referralReservationClearedAt: nowIso,
      },
    };
  }
  if (prepared.action === 'ALREADY_REVERSED') {
    return {
      refundedInr: 0,
      storeTouched: false,
      orderPatch: {
        referralOffsetReversed: true,
      },
    };
  }

  tx.set(
    prepared.buyerRef,
    {
      walletBalance: prepared.nextWallet,
      updatedAt: nowIso,
    },
    { merge: true }
  );

  const shouldPause = maxPendingDuesInr > 0 && prepared.nextDues >= maxPendingDuesInr;
  if (prepared.storeExists) {
    tx.update(prepared.storeRef, {
      duesBalance: prepared.nextDues,
      planCreditBalance: prepared.nextPlanCredit,
      isPausedForDues: shouldPause ? true : prepared.storePausedForDues,
      updatedAt: nowIso,
    });
  }

  tx.set(prepared.reversalLedgerRef, {
    id: prepared.reversalLedgerRef.id,
    entryType: 'REFERRAL_CREDIT_REVERSAL',
    storeId: prepared.storeRef.id,
    orderId: prepared.orderId,
    cityId: prepared.cityId,
    commissionDue: 0,
    platformDeliveryDue: 0,
    totalAddedDues: prepared.refundAmount,
    duesRestoredInr: prepared.duesRestored,
    planCreditReversedInr: prepared.actualPlanCreditDeducted,
    duesBalanceAfter: prepared.nextDues,
    planCreditBalanceAfter: prepared.nextPlanCredit,
    autoPausedTriggered: shouldPause,
    createdAt: nowIso,
  });

  return {
    refundedInr: prepared.refundAmount,
    storeTouched: true,
    orderPatch: {
      referralOffsetReversed: true,
      referralOffsetReversedAt: nowIso,
    },
  };
}
