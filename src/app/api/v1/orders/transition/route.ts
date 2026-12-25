import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import { markCityCatalogSummaryDirty } from '@/lib/cache/catalog-summaries.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { notifyOrderParticipants } from '@/lib/notifications/dispatcher.server';
import {
  evaluateAndAutoCancelStaleOrders,
  postOrderDuesInTransaction,
} from '@/lib/orders/order-lifecycle.server';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import {
  applyReferralAttributionWritesInTransaction,
  finalizeReferralAttributionSideEffects,
  getCachedReferralConfig,
  prepareReferralAttributionReadsInTransaction,
  type PreparedReferralAttribution,
} from '@/lib/platform/referrals.server';
import {
  applyCouponRollbackWritesInTransaction,
  findOfferByCouponCode,
  prepareCouponRollbackReadsInTransaction,
} from '@/lib/offers/coupon-engine';
import { recordCustomerRiskIncident } from '@/lib/orders/customer-risk.server';
import {
  applyStoreAcceptanceWriteInTransaction,
  prepareStoreAcceptanceReadInTransaction,
  recordOrderAcceptedPersonalization,
} from '@/lib/ranking/personalization.server';
import type { BundleConstituent } from '@/types/phase4';
import type { CustomerOrderRestrictions } from '@/types/platform';

type TransitionAction =
  | 'ACCEPT'
  | 'REJECT'
  | 'CANCEL'
  | 'REQUEST_CANCELLATION'
  | 'ACCEPT_CANCELLATION'
  | 'DECLINE_CANCELLATION'
  | 'MARK_CUSTOMER_UNREACHABLE'
  | 'MARK_PICKUP_NO_SHOW'
  | 'MARK_READY'
  | 'OUT_FOR_DELIVERY'
  | 'MARK_DELIVERED'
  | 'CONFIRM_RECEIVED'
  | 'COMPLETE';

interface TransitionBody {
  orderId: string;
  action: TransitionAction;
  pickupOtp?: string;
  cancellationReason?: string;
  sellerNote?: string;
  attemptNote?: string;
  rejectionReason?: string;
}

export async function POST(req: NextRequest) {
  try {
    const decoded = await requireApiIdentity(req);
    const body = (await req.json()) as TransitionBody;

    if (!body.orderId || !body.action) {
      return NextResponse.json({ error: 'orderId and action are required.' }, { status: 400 });
    }

    const orderRef = adminDb.collection('orders').doc(body.orderId);
    let noShowSettings: CustomerOrderRestrictions | null = null;
    if (body.action === 'MARK_CUSTOMER_UNREACHABLE' || body.action === 'MARK_PICKUP_NO_SHOW') {
      try {
        noShowSettings = (await getPlatformSettings()).customerOrderRestrictions;
      } catch (settingsError) {
        console.error('[orders/transition] Failed to load no-show restrictions:', settingsError);
        throw new Error('NO_SHOW_SETTINGS_UNAVAILABLE');
      }
    }
    const orderTimeouts = (await getPlatformSettings()).orderInactivityTimeouts;

    // Lookup pending referral for customer before transaction if needed
    const preOrderSnap = await orderRef.get();
    const preOrder = preOrderSnap.data();
    if (preOrder) {
      const preActorRoles = getIdentityRoles(decoded);
      const preIsVendorOwner =
        preActorRoles.includes('admin') ||
        (preActorRoles.includes('vendor') && decoded.uid === preOrder.storeOwnerUid);
      const preIsCustomerOwner =
        preActorRoles.includes('customer') && decoded.uid === preOrder.customerUid;
      if (!preIsVendorOwner && !preIsCustomerOwner) throw new Error('FORBIDDEN');

      const evaluated = await evaluateAndAutoCancelStaleOrders(
        [{ id: preOrderSnap.id, data: preOrder }],
        1
      );
      const updated = evaluated.get(preOrderSnap.id);
      if (updated?.status === 'COMPLETED' && body.action === 'CONFIRM_RECEIVED') {
        return NextResponse.json({
          ok: true,
          result: { status: 'COMPLETED', alreadyCompleted: true },
        });
      }
      if (updated) {
        return NextResponse.json(
          { error: `ORDER_${String(updated.status)}`, status: updated.status },
          { status: 409 }
        );
      }
    }
    const customerUid = preOrderSnap.exists ? String(preOrderSnap.data()?.customerUid || '') : '';
    const mayRestoreCoupon =
      preOrderSnap.exists &&
      Boolean(preOrderSnap.data()?.couponCode) &&
      !preOrderSnap.data()?.couponOfferId &&
      preOrderSnap.data()?.couponRestored !== true &&
      (['REJECT', 'CANCEL', 'ACCEPT_CANCELLATION'].includes(body.action) ||
        preOrderSnap.data()?.status === 'PENDING_ACCEPTANCE');
    const preResolvedOfferId = mayRestoreCoupon
      ? await findOfferByCouponCode(String(preOrderSnap.data()?.couponCode || ''))
          .then((o) => o?.id || null)
          .catch(() => null)
      : null;
    const mayCompleteReferral =
      body.action === 'CONFIRM_RECEIVED' || body.action === 'COMPLETE';
    const referralConfig = mayCompleteReferral ? await getCachedReferralConfig() : null;
    let finalizedReferral: PreparedReferralAttribution | null = null;

    const result: { status: string; [key: string]: unknown } =
      await adminDb.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        throw new Error('ORDER_NOT_FOUND');
      }

      const order = orderSnap.data()!;
      const actorRoles = getIdentityRoles(decoded);
      const isVendorOwner =
        actorRoles.includes('admin') ||
        (actorRoles.includes('vendor') && decoded.uid === order.storeOwnerUid);
      const isCustomerOwner = actorRoles.includes('customer') && decoded.uid === order.customerUid;

      if (!isVendorOwner && !isCustomerOwner) {
        throw new Error('FORBIDDEN');
      }

      const nowIso = new Date().toISOString();

      const buildStockRestorePlan = async () => {
        if (!order.stockDeducted || order.stockRestored) {
          return [] as Array<{ ref: FirebaseFirestore.DocumentReference; nextStock: number }>;
        }
        const restoreMap = new Map<string, number>();
        const items = Array.isArray(order.items) ? order.items : [];
        for (const line of items) {
          const lineQty = Math.max(1, Math.floor(Number(line?.qty || 1)));
          if (line?.isCombo && Array.isArray(line?.bundleConstituents)) {
            for (const c of line.bundleConstituents as BundleConstituent[]) {
              if (!c?.storeItemId) continue;
              const inc = Math.max(1, Math.floor(Number(c.qtyPerBundle || 1))) * lineQty;
              restoreMap.set(c.storeItemId, (restoreMap.get(c.storeItemId) || 0) + inc);
            }
          } else if (typeof line?.storeItemId === 'string' && line.storeItemId) {
            restoreMap.set(line.storeItemId, (restoreMap.get(line.storeItemId) || 0) + lineQty);
          }
        }
        const ids = [...restoreMap.keys()];
        if (ids.length === 0) return [];
        const snaps = await tx.getAll(...ids.map((id) => adminDb.collection('store_items').doc(id)));
        const updates: Array<{ ref: FirebaseFirestore.DocumentReference; nextStock: number }> = [];
        for (const sSnap of snaps) {
          if (!sSnap.exists) continue;
          const sData = sSnap.data()!;
          if (typeof sData.stockQty !== 'number') continue;
          updates.push({
            ref: sSnap.ref,
            nextStock: sData.stockQty + (restoreMap.get(sSnap.id) || 0),
          });
        }
        return updates;
      };
      const cancellationEligibleStatuses = [
        'ACCEPTED',
        'PREPARING',
        'READY_FOR_PICKUP',
        'OUT_FOR_DELIVERY',
      ];

      if (
        orderTimeouts.pendingAcceptanceMinutes > 0 &&
        order.status === 'PENDING_ACCEPTANCE' &&
        order.acceptDeadlineAt &&
        String(order.acceptDeadlineAt) <= nowIso
      ) {
        const [preparedCouponRollback, restoreUpdates, preparedStoreAcceptance] = await Promise.all([
          prepareCouponRollbackReadsInTransaction(tx, order, preResolvedOfferId),
          buildStockRestorePlan(),
          prepareStoreAcceptanceReadInTransaction(
            tx,
            String(order.storeId || ''),
            Boolean(order.rankingAcceptanceTrackedAt)
          ),
        ]);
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
        for (const u of restoreUpdates) {
          tx.update(u.ref, {
            stockQty: u.nextStock,
            isAvailable: true,
            updatedAt: nowIso,
          });
        }
        tx.update(orderRef, {
          status: 'AUTO_CANCELLED',
          paymentStatus: 'AUTO_CANCELLED',
          cancellationCode: 'SLA_TIMEOUT',
          cancellationReason: 'SLA timeout — store did not respond before deadline',
          isLockedForEdit: true,
          isLockedForCancel: true,
          ...(restoreUpdates.length > 0 ? { stockRestored: true } : {}),
          ...(couponRolledBack ? { couponRestored: true } : {}),
          ...(acceptanceUpdated ? { rankingAcceptanceTrackedAt: nowIso } : {}),
          updatedAt: nowIso,
        });
        return { status: 'AUTO_CANCELLED', expiredAutoCancelled: true };
      }

      switch (body.action) {
        case 'ACCEPT': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE') {
            throw new Error('INVALID_STATE_FOR_ACCEPT');
          }
          const preparedStoreAcceptance = await prepareStoreAcceptanceReadInTransaction(
            tx,
            String(order.storeId || ''),
            Boolean(order.rankingAcceptanceTrackedAt)
          );
          const acceptanceUpdated = applyStoreAcceptanceWriteInTransaction(
            tx,
            preparedStoreAcceptance,
            'ACCEPTED',
            nowIso
          );
          tx.update(orderRef, {
            status: 'ACCEPTED',
            paymentStatus: 'UPI_REQUESTED',
            acceptedAt: nowIso,
            isLockedForEdit: true,
            isLockedForCancel: true,
            ...(acceptanceUpdated ? { rankingAcceptanceTrackedAt: nowIso } : {}),
            updatedAt: nowIso,
          });
          return { status: 'ACCEPTED', paymentStatus: 'UPI_REQUESTED' };
        }

        case 'REJECT': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE') {
            throw new Error('CANNOT_REJECT_AFTER_ACCEPTANCE');
          }
          const [preparedCouponRollback, restoreUpdates, preparedStoreAcceptance] = await Promise.all([
            prepareCouponRollbackReadsInTransaction(tx, order, preResolvedOfferId),
            buildStockRestorePlan(),
            prepareStoreAcceptanceReadInTransaction(
              tx,
              String(order.storeId || ''),
              Boolean(order.rankingAcceptanceTrackedAt)
            ),
          ]);
          const couponRolledBack = applyCouponRollbackWritesInTransaction(
            tx,
            preparedCouponRollback,
            nowIso
          );
          const acceptanceUpdated = applyStoreAcceptanceWriteInTransaction(
            tx,
            preparedStoreAcceptance,
            'REJECTED',
            nowIso
          );
          const rejectionReason =
            typeof body.rejectionReason === 'string'
              ? body.rejectionReason.trim().slice(0, 300)
              : '';
          for (const u of restoreUpdates) {
            tx.update(u.ref, {
              stockQty: u.nextStock,
              isAvailable: true,
              updatedAt: nowIso,
            });
          }
          tx.update(orderRef, {
            status: 'REJECTED',
            paymentStatus: 'AUTO_CANCELLED',
            cancellationCode: 'STORE_REJECTED',
            cancellationReason: rejectionReason || 'Rejected by store owner',
            rejectionReason,
            rejectedAt: nowIso,
            rejectedBy: decoded.uid,
            isLockedForEdit: true,
            isLockedForCancel: true,
            ...(restoreUpdates.length > 0 ? { stockRestored: true } : {}),
            ...(couponRolledBack ? { couponRestored: true } : {}),
            ...(acceptanceUpdated ? { rankingAcceptanceTrackedAt: nowIso } : {}),
            updatedAt: nowIso,
          });
          return { status: 'REJECTED' };
        }

        case 'CANCEL': {
          if (!isCustomerOwner && !isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE' || order.isLockedForCancel) {
            throw new Error('ORDER_LOCKED_FOR_CANCEL');
          }
          const preparedCouponRollback = await prepareCouponRollbackReadsInTransaction(
            tx,
            order,
            preResolvedOfferId
          );
          const restoreUpdates = await buildStockRestorePlan();
          const couponRolledBack = applyCouponRollbackWritesInTransaction(
            tx,
            preparedCouponRollback,
            nowIso
          );
          for (const u of restoreUpdates) {
            tx.update(u.ref, {
              stockQty: u.nextStock,
              isAvailable: true,
              updatedAt: nowIso,
            });
          }
          tx.update(orderRef, {
            status: 'CANCELLED',
            paymentStatus:
              order.paymentStatus === 'PAID_CONFIRMED' ? 'PAID_CONFIRMED' : 'AUTO_CANCELLED',
            cancellationCode: isVendorOwner ? 'STORE_CLOSED' : 'CUSTOMER_CANCELLED',
            cancellationReason: isVendorOwner
              ? 'Cancelled by store before acceptance'
              : 'Cancelled by customer before store acceptance',
            isLockedForEdit: true,
            isLockedForCancel: true,
            ...(restoreUpdates.length > 0 ? { stockRestored: true } : {}),
            ...(couponRolledBack ? { couponRestored: true } : {}),
            updatedAt: nowIso,
          });
          return { status: 'CANCELLED' };
        }

        case 'REQUEST_CANCELLATION': {
          if (!isCustomerOwner) throw new Error('FORBIDDEN');
          if (!cancellationEligibleStatuses.includes(String(order.status))) {
            throw new Error('CANNOT_REQUEST_CANCELLATION');
          }
          if (order.cancellationRejected === true || order.cancellationDeclined === true) {
            throw new Error('CANCELLATION_REJECTED_LOCKED');
          }
          if (order.cancellationRequested) throw new Error('CANCELLATION_ALREADY_REQUESTED');

          const cancellationReason =
            typeof body.cancellationReason === 'string'
              ? body.cancellationReason.trim().slice(0, 240)
              : '';
          tx.update(orderRef, {
            cancellationRequested: true,
            cancellationRequestReason: cancellationReason,
            cancellationRequestedAt: nowIso,
            cancellationDecisionAt: null,
            cancellationDeclined: false,
            cancellationRejected: false,
            updatedAt: nowIso,
          });
          return {
            status: String(order.status),
            cancellationRequested: true,
          };
        }

        case 'ACCEPT_CANCELLATION': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (
            !cancellationEligibleStatuses.includes(String(order.status)) ||
            !order.cancellationRequested
          ) {
            throw new Error('NO_CANCELLATION_REQUEST');
          }
          const preparedCouponRollback = await prepareCouponRollbackReadsInTransaction(
            tx,
            order,
            preResolvedOfferId
          );
          const restoreUpdates = await buildStockRestorePlan();
          const couponRolledBack = applyCouponRollbackWritesInTransaction(
            tx,
            preparedCouponRollback,
            nowIso
          );
          for (const u of restoreUpdates) {
            tx.update(u.ref, {
              stockQty: u.nextStock,
              isAvailable: true,
              updatedAt: nowIso,
            });
          }
          tx.update(orderRef, {
            status: 'CANCELLED',
            paymentStatus:
              order.paymentStatus === 'PAID_CONFIRMED' ? 'PAID_CONFIRMED' : 'AUTO_CANCELLED',
            cancellationCode: 'CUSTOMER_CANCEL_REQUEST',
            cancellationReason: 'Cancelled by Seller on Customer Request',
            cancellationRequested: false,
            cancellationDecisionAt: nowIso,
            cancellationDeclined: false,
            cancellationRejected: false,
            pickupCode: null,
            isLockedForEdit: true,
            isLockedForCancel: true,
            ...(restoreUpdates.length > 0 ? { stockRestored: true } : {}),
            ...(couponRolledBack ? { couponRestored: true } : {}),
            updatedAt: nowIso,
          });
          return { status: 'CANCELLED', cancellationDecision: 'ACCEPTED' };
        }

        case 'DECLINE_CANCELLATION': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (
            !cancellationEligibleStatuses.includes(String(order.status)) ||
            !order.cancellationRequested
          ) {
            throw new Error('NO_CANCELLATION_REQUEST');
          }
          tx.update(orderRef, {
            cancellationRequested: false,
            cancellationDecisionAt: nowIso,
            cancellationDeclined: true,
            cancellationRejected: true,
            ...(typeof body.sellerNote === 'string' && body.sellerNote.trim()
              ? { cancellationRejectionNote: body.sellerNote.trim().slice(0, 240) }
              : {}),
            updatedAt: nowIso,
          });
          return {
            status: String(order.status),
            cancellationDeclined: true,
          };
        }

        case 'MARK_CUSTOMER_UNREACHABLE':
        case 'MARK_PICKUP_NO_SHOW': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (!noShowSettings) throw new Error('NO_SHOW_SETTINGS_UNAVAILABLE');
          if (order.cancellationRequested === true) {
            throw new Error('CANNOT_MARK_NO_SHOW_WITH_PENDING_CANCELLATION');
          }

          const attemptNote =
            typeof body.attemptNote === 'string' ? body.attemptNote.trim().slice(0, 500) : '';
          if (attemptNote.length < 3) throw new Error('NO_SHOW_NOTE_REQUIRED');

          const noShowType =
            body.action === 'MARK_PICKUP_NO_SHOW'
              ? 'PICKUP_NO_SHOW'
              : 'CUSTOMER_UNREACHABLE';
          const validState =
            noShowType === 'PICKUP_NO_SHOW'
              ? order.fulfillmentMode === 'SELF_PICKUP' && order.status === 'READY_FOR_PICKUP'
              : order.fulfillmentMode !== 'SELF_PICKUP' && order.status === 'OUT_FOR_DELIVERY';
          if (!validState) throw new Error('INVALID_STATE_FOR_NO_SHOW');

          const customerUid = String(order.customerUid || '');
          if (!customerUid) throw new Error('ORDER_CUSTOMER_MISSING');
          const customerRiskRef = adminDb.collection('customer_risk').doc(customerUid);
          const customerRiskSnap = await tx.get(customerRiskRef);
          const reportedAt = nowIso;
          const riskResult = recordCustomerRiskIncident(
            customerRiskSnap.exists ? customerRiskSnap.data() : null,
            { orderId: orderRef.id, reportedAt, type: noShowType },
            noShowSettings,
            new Date(reportedAt)
          );
          if (!riskResult.duplicate) {
            tx.set(
              customerRiskRef,
              {
                incidents: riskResult.state.incidents,
                restrictedUntil: riskResult.state.restrictedUntil,
                updatedAt: reportedAt,
              },
              { merge: true }
            );
          }
          tx.update(orderRef, {
            status: 'NO_SHOW_DISPUTED',
            noShowType,
            noShowAttemptNote: attemptNote,
            noShowReportedAt: reportedAt,
            noShowReportedBy: decoded.uid,
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: reportedAt,
          });
          return {
            status: 'NO_SHOW_DISPUTED',
            noShowType,
            noShowReportedAt: reportedAt,
            restrictedUntil: riskResult.state.restrictedUntil,
          };
        }

        case 'MARK_READY': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'ACCEPTED') {
            throw new Error('ORDER_MUST_BE_ACCEPTED_FIRST');
          }
          const nextStatus =
            order.fulfillmentMode === 'SELF_PICKUP' ? 'READY_FOR_PICKUP' : 'PREPARING';
          tx.update(orderRef, {
            status: nextStatus,
            ...(nextStatus === 'PREPARING'
              ? { preparingAt: nowIso }
              : { readyForPickupAt: nowIso }),
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: nextStatus };
        }

        case 'OUT_FOR_DELIVERY': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.fulfillmentMode === 'SELF_PICKUP') {
            throw new Error('SELF_PICKUP_USES_OTP_COMPLETE');
          }
          if (!['ACCEPTED', 'PREPARING'].includes(order.status)) {
            throw new Error('INVALID_STATE_FOR_DISPATCH');
          }
          tx.update(orderRef, {
            status: 'OUT_FOR_DELIVERY',
            outForDeliveryAt: nowIso,
            outForDeliveryBy: decoded.uid,
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: 'OUT_FOR_DELIVERY' };
        }

        case 'MARK_DELIVERED': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.fulfillmentMode === 'SELF_PICKUP') {
            throw new Error('SELF_PICKUP_USES_OTP_COMPLETE');
          }
          if (!['OUT_FOR_DELIVERY', 'DELIVERED'].includes(order.status)) {
            throw new Error('INVALID_STATE_FOR_DELIVERY');
          }
          const dues = await postOrderDuesInTransaction(
            tx,
            orderRef,
            order,
            nowIso
          );
          if (order.status === 'DELIVERED') {
            return { status: 'DELIVERED', alreadyDelivered: true, ...dues };
          }
          tx.update(orderRef, {
            status: 'DELIVERED',
            paymentStatus: 'PAID_CONFIRMED',
            deliveredAt: nowIso,
            deliveredBy: decoded.uid,
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: 'DELIVERED', paymentStatus: 'PAID_CONFIRMED', ...dues };
        }

        case 'CONFIRM_RECEIVED': {
          if (!isCustomerOwner) throw new Error('FORBIDDEN');
          if (order.status === 'COMPLETED') {
            return { status: 'COMPLETED', alreadyCompleted: true };
          }
          if (order.status !== 'DELIVERED') throw new Error('ORDER_NOT_DELIVERED');
          const preparedReferral = referralConfig
            ? await prepareReferralAttributionReadsInTransaction(tx, {
                referredUid: String(order.customerUid || ''),
                orderSubtotalInr: Number(order.itemsSubtotal || 0),
                event: 'ORDER_COMPLETED',
                config: referralConfig,
              })
            : null;
          const dues = await postOrderDuesInTransaction(
            tx,
            orderRef,
            order,
            nowIso
          );
          if (
            preparedReferral &&
            preparedReferral.outcome === 'CREDIT' &&
            preparedReferral.rewardType === 'SELLER_PLAN_AND_DUES' &&
            preparedReferral.referrerUid === String(order.storeId || '') &&
            dues.duesAdded > 0
          ) {
            const baseDues = Number(dues.duesBalance ?? preparedReferral.referrerNextDues ?? 0);
            const adjustedCredit = Math.min(baseDues, preparedReferral.rewardInr);
            preparedReferral.rewardDuesCreditedInr = adjustedCredit;
            preparedReferral.referrerNextDues = Math.max(0, baseDues - adjustedCredit);
          }
          const referralGrant = preparedReferral
            ? applyReferralAttributionWritesInTransaction(tx, preparedReferral, {
                nowIso,
                orderId: orderRef.id,
              })
            : { creditedInr: 0, planDaysAdded: 0 };
          finalizedReferral = preparedReferral;
          tx.update(orderRef, {
            status: 'COMPLETED',
            receivedAt: nowIso,
            receivedBy: decoded.uid,
            completedAt: nowIso,
            completedBy: decoded.uid,
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return {
            status: 'COMPLETED',
            ...dues,
            referralCreditedInr: referralGrant.creditedInr,
          };
        }

        case 'COMPLETE': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status === 'COMPLETED') {
            return { status: 'COMPLETED', alreadyCompleted: true };
          }
          if (['AUTO_CANCELLED', 'REJECTED', 'CANCELLED', 'NO_SHOW_DISPUTED'].includes(order.status)) {
            throw new Error('ORDER_ALREADY_CLOSED');
          }
          if (order.fulfillmentMode === 'SELF_PICKUP') {
            if (order.status !== 'READY_FOR_PICKUP') {
              throw new Error('INVALID_STATE_FOR_COMPLETION');
            }
            if (order.pickupCode) {
              const enteredOtp = String(body.pickupOtp || '').trim();
              if (enteredOtp !== String(order.pickupCode).trim()) {
                throw new Error('INVALID_PICKUP_OTP');
              }
            }
            const preparedReferral = referralConfig
              ? await prepareReferralAttributionReadsInTransaction(tx, {
                  referredUid: String(order.customerUid || ''),
                  orderSubtotalInr: Number(order.itemsSubtotal || 0),
                  event: 'ORDER_COMPLETED',
                  config: referralConfig,
                })
              : null;
            const dues = await postOrderDuesInTransaction(
              tx,
              orderRef,
              order,
              nowIso
            );
            if (
              preparedReferral &&
              preparedReferral.outcome === 'CREDIT' &&
              preparedReferral.rewardType === 'SELLER_PLAN_AND_DUES' &&
              preparedReferral.referrerUid === String(order.storeId || '') &&
              dues.duesAdded > 0
            ) {
              const baseDues = Number(dues.duesBalance ?? preparedReferral.referrerNextDues ?? 0);
              const adjustedCredit = Math.min(baseDues, preparedReferral.rewardInr);
              preparedReferral.rewardDuesCreditedInr = adjustedCredit;
              preparedReferral.referrerNextDues = Math.max(0, baseDues - adjustedCredit);
            }
            const referralGrant = preparedReferral
              ? applyReferralAttributionWritesInTransaction(tx, preparedReferral, {
                  nowIso,
                  orderId: orderRef.id,
                })
              : { creditedInr: 0, planDaysAdded: 0 };
            finalizedReferral = preparedReferral;
            tx.update(orderRef, {
              status: 'COMPLETED',
              paymentStatus: 'PAID_CONFIRMED',
              pickupCode: null,
              completedAt: nowIso,
              completedBy: decoded.uid,
              receivedAt: nowIso,
              receivedBy: decoded.uid,
              isLockedForEdit: true,
              isLockedForCancel: true,
              updatedAt: nowIso,
            });
            return {
              status: 'COMPLETED',
              paymentStatus: 'PAID_CONFIRMED',
              ...dues,
              referralCreditedInr: referralGrant.creditedInr,
            };
          }
          if (order.status !== 'OUT_FOR_DELIVERY') {
            throw new Error('INVALID_STATE_FOR_DELIVERY');
          }
          const dues = await postOrderDuesInTransaction(
            tx,
            orderRef,
            order,
            nowIso
          );
          tx.update(orderRef, {
            status: 'DELIVERED',
            paymentStatus: 'PAID_CONFIRMED',
            deliveredAt: nowIso,
            deliveredBy: decoded.uid,
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: 'DELIVERED', paymentStatus: 'PAID_CONFIRMED', ...dues };
        }

        default:
          throw new Error('UNSUPPORTED_ACTION');
      }
    });

    const preData = preOrderSnap.data();
    if (result.status === 'ACCEPTED' && preData) {
      await recordOrderAcceptedPersonalization({
        orderId: body.orderId,
        customerUid,
        items: Array.isArray(preData.items) ? preData.items : [],
      });
    }
    const shortId =
      (typeof preData?.orderNumber === 'string' && preData.orderNumber.trim()) ||
      body.orderId.slice(-4).toUpperCase();
    const storeTitle = String(preData?.storeName?.en || 'Store');
    const ownerUid = String(preData?.storeOwnerUid || '');

    if (preData) {
      let event:
        | { key: string; title: string; customerMessage: string; sellerMessage: string; category?: 'orders' | 'delivery_updates' }
        | null = null;
      if ('cancellationRequested' in result && result.cancellationRequested) {
        event = {
          key: 'cancellation_requested',
          title: `Cancellation Requested (#${shortId})`,
          customerMessage: `Your request to cancel order #${shortId} is waiting for ${storeTitle}'s approval.`,
          sellerMessage: `The customer requested cancellation of order #${shortId}.`,
        };
      } else if ('cancellationDeclined' in result && result.cancellationDeclined) {
        event = {
          key: 'cancellation_declined',
          title: `Store Declined Cancellation (#${shortId})`,
          customerMessage: `Store declined cancellation request for order #${shortId}. Contact the store if you need help.`,
          sellerMessage: `You declined the customer's cancellation request for order #${shortId}.`,
        };
      } else if ('cancellationDecision' in result && result.cancellationDecision === 'ACCEPTED') {
        event = {
          key: 'cancellation_accepted',
          title: `Order Cancelled (#${shortId})`,
          customerMessage: `${storeTitle} approved your cancellation request for order #${shortId}.`,
          sellerMessage: `Order #${shortId} was cancelled at the customer's request.`,
        };
      } else if ('noShowType' in result) {
        const noShowMessage =
          result.noShowType === 'PICKUP_NO_SHOW'
            ? `${storeTitle} reported that the order was not picked up. Contact the store or HyloDirect support if you believe this is incorrect.`
            : `${storeTitle} reported that delivery could not be completed. Contact the store or HyloDirect support if you believe this is incorrect.`;
        event = {
          key: 'no_show_disputed',
          title: `Order Requires Your Attention (#${shortId})`,
          customerMessage: noShowMessage,
          sellerMessage: `Order #${shortId} was marked as a no-show or delivery dispute.`,
        };
      } else if (result.status === 'ACCEPTED') {
        event = {
          key: 'accepted',
          title: `Order Accepted (#${shortId})`,
          customerMessage: `Hi {{customerName}}, ${storeTitle} accepted order #${shortId}. Pay INR ${preData.grandTotal} via UPI to start packing.`,
          sellerMessage: `You accepted order #${shortId}.`,
        };
      } else if (result.status === 'PREPARING' || result.status === 'READY_FOR_PICKUP') {
        event = {
          key: String(result.status).toLowerCase(),
          title: result.status === 'READY_FOR_PICKUP'
            ? `Order Ready at Counter (#${shortId})`
            : `Packing Order (#${shortId})`,
          customerMessage: `Hi {{customerName}}, ${storeTitle} updated order #${shortId} to ${result.status.replace(/_/g, ' ').toLowerCase()}.`,
          sellerMessage: `Order #${shortId} is now ${result.status.replace(/_/g, ' ').toLowerCase()}.`,
          category: 'delivery_updates',
        };
      } else if (result.status === 'OUT_FOR_DELIVERY') {
        event = {
          key: 'out_for_delivery',
          title: `Out for Delivery (#${shortId})`,
          customerMessage: `Hi {{customerName}}, your order #${shortId} from ${storeTitle} is out for delivery.`,
          sellerMessage: `Order #${shortId} is out for delivery.`,
          category: 'delivery_updates',
        };
      } else if (result.status === 'DELIVERED') {
        event = {
          key: 'delivered',
          title: `Order Delivered (#${shortId})`,
          customerMessage: `Hi {{customerName}}, ${storeTitle} marked order #${shortId} delivered. Please confirm receipt in My Orders.`,
          sellerMessage: `Order #${shortId} was marked delivered.`,
          category: 'delivery_updates',
        };
      } else if (result.status === 'COMPLETED') {
        event = {
          key: 'completed',
          title: `Order Completed (#${shortId})`,
          customerMessage: `Order #${shortId} is complete. Thank you for shopping local!`,
          sellerMessage: `Order #${shortId} is complete.`,
        };
      } else if (result.status === 'REJECTED') {
        const rejectionReason =
          typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : '';
        event = {
          key: 'rejected',
          title: `Order Rejected (#${shortId})`,
          customerMessage: `Hi {{customerName}}, ${storeTitle} could not fulfill order #${shortId}.${rejectionReason ? ` Reason: ${rejectionReason}` : ' No advance payment was charged.'}`,
          sellerMessage: `You rejected order #${shortId}.`,
        };
      } else if (result.status === 'CANCELLED') {
        event = {
          key: 'cancelled',
          title: `Order Cancelled (#${shortId})`,
          customerMessage: `Order #${shortId} was cancelled.`,
          sellerMessage: `Order #${shortId} was cancelled.`,
        };
      } else if (result.status === 'AUTO_CANCELLED') {
        event = {
          key: 'auto_cancelled',
          title: `Order Auto-Cancelled (#${shortId})`,
          customerMessage: String(result.cancellationReason || 'The order was automatically cancelled because it was not advanced in time.'),
          sellerMessage: `Order #HD-${shortId} was automatically cancelled because it was not advanced in time.`,
        };
      }

      if (event) {
        await notifyOrderParticipants({
          orderId: body.orderId,
          customerUid,
          storeOwnerUid: ownerUid,
          title: event.title,
          customerMessage: event.customerMessage,
          sellerMessage: event.sellerMessage,
          category: event.category,
          dedupeKey: `order_transition_${body.orderId}_${event.key}`,
        });
      }
    }

    if (finalizedReferral) {
      await finalizeReferralAttributionSideEffects(finalizedReferral);
    }

    if (['COMPLETED', 'REJECTED', 'CANCELLED', 'AUTO_CANCELLED'].includes(result.status)) {
      const stId = String(preData?.storeId || '');
      const cid = String(preData?.cityId || 'shiggaon');
      await markCityCatalogSummaryDirty(cid);
      revalidateCacheTags([
        cityCatalogTag(cid),
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.STORE_ITEMS,
        CACHE_TAGS.RECOMMENDATIONS,
        ...(result.status === 'COMPLETED' ? [CACHE_TAGS.STORES, CACHE_TAGS.ADMIN_OVERVIEW] : []),
        ...(stId ? [storeTag(stId)] : []),
        CACHE_TAGS_P4.STORE_BUNDLES,
      ]);
    }

    if ((result as { expiredAutoCancelled?: boolean }).expiredAutoCancelled) {
      return NextResponse.json(
        { error: 'ORDER_EXPIRED_AUTO_CANCELLED', status: 'AUTO_CANCELLED' },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true, result });
  } catch (error: unknown) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    const msg = error instanceof Error ? error.message : 'Transition failed';
    const statusMap: Record<string, number> = {
      ORDER_NOT_FOUND: 404,
      FORBIDDEN: 403,
      INVALID_PICKUP_OTP: 400,
      CANNOT_REJECT_AFTER_ACCEPTANCE: 409,
      ORDER_LOCKED_FOR_CANCEL: 409,
      ORDER_EXPIRED_AUTO_CANCELLED: 409,
      CANNOT_REQUEST_CANCELLATION: 409,
      CANCELLATION_ALREADY_REQUESTED: 409,
      CANCELLATION_REJECTED_LOCKED: 409,
      NO_CANCELLATION_REQUEST: 409,
      NO_SHOW_NOTE_REQUIRED: 400,
      CANNOT_MARK_NO_SHOW_WITH_PENDING_CANCELLATION: 409,
      INVALID_STATE_FOR_NO_SHOW: 409,
      INVALID_STATE_FOR_DELIVERY: 409,
      INVALID_STATE_FOR_COMPLETION: 409,
      ORDER_NOT_DELIVERED: 409,
      ORDER_ALREADY_CLOSED: 409,
      NO_SHOW_SETTINGS_UNAVAILABLE: 500,
      ORDER_CUSTOMER_MISSING: 400,
    };
    return NextResponse.json({ error: msg }, { status: statusMap[msg] || 400 });
  }
}