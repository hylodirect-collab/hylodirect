import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { CACHE_TAGS, cityCatalogTag, revalidateCacheTags, storeTag } from '@/lib/cache/firestore-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { recordCustomerRiskIncident } from '@/lib/orders/customer-risk.server';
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
  | 'COMPLETE';

interface TransitionBody {
  orderId: string;
  action: TransitionAction;
  pickupOtp?: string;
  cancellationReason?: string;
  sellerNote?: string;
  attemptNote?: string;
}

const DUES_AUTO_PAUSE_THRESHOLD = 500;
const PLATFORM_COMMISSION_RATE = 0.03;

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

    // Lookup pending referral for customer before transaction if needed
    const preOrderSnap = await orderRef.get();
    const customerUid = preOrderSnap.exists ? String(preOrderSnap.data()?.customerUid || '') : '';
    const pendingRefsSnap = customerUid
      ? await adminDb
          .collection('referrals')
          .where('refereeUid', '==', customerUid)
          .where('status', '==', 'PENDING_FIRST_ORDER')
          .limit(1)
          .get()
      : null;
    const pendingRefDoc =
      pendingRefsSnap && !pendingRefsSnap.empty ? pendingRefsSnap.docs[0] : null;
    const ruleSnap = await adminDb.collection('referral_rules').doc('default').get();
    const minOrderForReferral = ruleSnap.exists
      ? Number(ruleSnap.data()?.minOrderInr ?? 149)
      : 149;

    const result = await adminDb.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        throw new Error('ORDER_NOT_FOUND');
      }

      const order = orderSnap.data()!;
      const actorRoles = getIdentityRoles(decoded);
      const storeRoleClaims = [
        String(decoded.role || ''),
        ...(Array.isArray(decoded.roles) ? decoded.roles.map(String) : []),
      ];
      const isVendorOwner =
        actorRoles.includes('admin') ||
        (actorRoles.includes('vendor') && decoded.uid === order.storeOwnerUid) ||
        (
          String(decoded.storeId || '') === String(order.storeId || '') &&
          storeRoleClaims.some((role) => role === 'store_manager' || role === 'staff')
        );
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
        order.status === 'PENDING_ACCEPTANCE' &&
        order.acceptDeadlineAt &&
        String(order.acceptDeadlineAt) <= nowIso
      ) {
        const restoreUpdates = await buildStockRestorePlan();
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
          tx.update(orderRef, {
            status: 'ACCEPTED',
            paymentStatus: 'UPI_REQUESTED',
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: 'ACCEPTED', paymentStatus: 'UPI_REQUESTED' };
        }

        case 'REJECT': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE') {
            throw new Error('CANNOT_REJECT_AFTER_ACCEPTANCE');
          }
          const restoreUpdates = await buildStockRestorePlan();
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
            cancellationReason: 'Rejected by store owner',
            isLockedForEdit: true,
            isLockedForCancel: true,
            ...(restoreUpdates.length > 0 ? { stockRestored: true } : {}),
            updatedAt: nowIso,
          });
          return { status: 'REJECTED' };
        }

        case 'CANCEL': {
          if (!isCustomerOwner && !isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE' || order.isLockedForCancel) {
            throw new Error('ORDER_LOCKED_FOR_CANCEL');
          }
          const restoreUpdates = await buildStockRestorePlan();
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
          const restoreUpdates = await buildStockRestorePlan();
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
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: 'OUT_FOR_DELIVERY' };
        }

        case 'COMPLETE': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (
            ['DELIVERED', 'AUTO_CANCELLED', 'REJECTED', 'CANCELLED', 'NO_SHOW_DISPUTED'].includes(order.status)
          ) {
            throw new Error('ORDER_ALREADY_CLOSED');
          }

          if (order.fulfillmentMode === 'SELF_PICKUP' && order.pickupCode) {
            const enteredOtp = String(body.pickupOtp || '').trim();
            if (enteredOtp !== String(order.pickupCode).trim()) {
              throw new Error('INVALID_PICKUP_OTP');
            }
          }

          const storeRef = adminDb.collection('stores').doc(String(order.storeId));
          const storeSnap = await tx.get(storeRef);
          const storeData = storeSnap.exists ? storeSnap.data()! : {};

          const subtotal = Number(order.itemsSubtotal || 0);
          const commissionDue = Math.round(subtotal * PLATFORM_COMMISSION_RATE);
          const platformDeliveryDue =
            order.deliveryFeeOwner === 'PLATFORM' ? Number(order.deliveryFee || 0) : 0;
          const totalAddedDues = commissionDue + platformDeliveryDue;

          const currentDues = Number(storeData.duesBalance || 0);
          const nextDues = currentDues + totalAddedDues;
          const shouldPause = nextDues >= DUES_AUTO_PAUSE_THRESHOLD;

          const ledgerRef = adminDb.collection('ledger_entries').doc();
          tx.set(ledgerRef, {
            id: ledgerRef.id,
            storeId: order.storeId,
            orderId: order.id,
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

          // Atomic Referral Reward Crediting on qualifying first order completion
          let referralCreditedInr = 0;
          if (pendingRefDoc && subtotal >= minOrderForReferral) {
            const refData = pendingRefDoc.data()!;
            const rewardInr = Number(refData.rewardInr || 0);
            const referrerRef = adminDb.collection('users').doc(String(refData.referrerUid));
            const referrerSnap = await tx.get(referrerRef);

            if (referrerSnap.exists && rewardInr > 0) {
              const currWallet = Number(referrerSnap.data()?.walletBalance || 0);
              tx.set(
                referrerRef,
                { walletBalance: currWallet + rewardInr, updatedAt: nowIso },
                { merge: true }
              );
              tx.update(pendingRefDoc.ref, {
                status: 'CREDITED',
                creditedOrderId: order.id,
                creditedAt: nowIso,
              });
              referralCreditedInr = rewardInr;
            }
          }

          tx.update(orderRef, {
            status: 'DELIVERED',
            paymentStatus: 'PAID_CONFIRMED',
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });

          return {
            status: 'DELIVERED',
            paymentStatus: 'PAID_CONFIRMED',
            duesAdded: totalAddedDues,
            duesBalance: nextDues,
            isPausedForDues: shouldPause,
            referralCreditedInr,
          };
        }

        default:
          throw new Error('UNSUPPORTED_ACTION');
      }
    });

    const preData = preOrderSnap.data();
    const shortId = body.orderId.slice(0, 8).toUpperCase();
    const storeTitle = String(preData?.storeName?.en || 'Store');
    const ownerUid = String(preData?.storeOwnerUid || '');

    if (preData) {
      if ('cancellationRequested' in result && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'orders',
          title: `Cancellation Requested (#HD-${shortId})`,
          message: `Your request to cancel order #HD-${shortId} is waiting for ${storeTitle}'s approval.`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if ('cancellationDeclined' in result && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'orders',
          title: `Cancellation Request Declined (#HD-${shortId})`,
          message: `${storeTitle} declined your request to cancel order #HD-${shortId}. Contact the store if you need help.`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if (
        'cancellationDecision' in result &&
        result.cancellationDecision === 'ACCEPTED' &&
        customerUid
      ) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'orders',
          title: `Order Cancelled (#HD-${shortId})`,
          message: `${storeTitle} approved your cancellation request for order #HD-${shortId}.`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if ('noShowType' in result && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'orders',
          title: `Order Requires Your Attention (#HD-${shortId})`,
          message:
            result.noShowType === 'PICKUP_NO_SHOW'
              ? `${storeTitle} reported that the order was not picked up. Contact the store or HyloDirect support if you believe this is incorrect.`
              : `${storeTitle} reported that delivery could not be completed. Contact the store or HyloDirect support if you believe this is incorrect.`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if (result.status === 'ACCEPTED' && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'orders',
          title: `Order Accepted (#HD-${shortId})`,
          message: `Hi {{customerName}}, ${storeTitle} accepted order #HD-${shortId}. Pay INR ${preData.grandTotal} via UPI to start packing.`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if ((result.status === 'PREPARING' || result.status === 'READY_FOR_PICKUP') && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'delivery_updates',
          title: result.status === 'READY_FOR_PICKUP' ? `Order Ready at Counter (#HD-${shortId})` : `Packing Order (#HD-${shortId})`,
          message: `Hi {{customerName}}, ${storeTitle} updated order #HD-${shortId} to ${result.status.replace(/_/g, ' ').toLowerCase()}.`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if (result.status === 'OUT_FOR_DELIVERY' && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'delivery_updates',
          title: `Out for Delivery (#HD-${shortId})`,
          message: `Hi {{customerName}}, your order #HD-${shortId} from ${storeTitle} is out for delivery!`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if (result.status === 'DELIVERED' && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'orders',
          title: `Order Delivered (#HD-${shortId})`,
          message: `Hi {{customerName}}, your order #HD-${shortId} from ${storeTitle} is complete. Thank you for shopping local!`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if (result.status === 'REJECTED' && customerUid) {
        await dispatchPersonalizedNotification({
          uid: customerUid,
          category: 'orders',
          title: `Order Rejected (#HD-${shortId})`,
          message: `Hi {{customerName}}, ${storeTitle} could not fulfill order #HD-${shortId}. No advance payment was charged.`,
          referenceId: body.orderId,
          actionHref: '/en/orders',
          critical: true,
        });
      } else if (result.status === 'CANCELLED' && ownerUid) {
        await dispatchPersonalizedNotification({
          uid: ownerUid,
          category: 'orders',
          title: `Order Cancelled (#HD-${shortId})`,
          message: `Hi {{sellerName}}, customer cancelled order #HD-${shortId} before acceptance.`,
          referenceId: body.orderId,
          actionHref: '/en/vendor/dashboard',
          critical: true,
        });
      }
    }

    if (['REJECTED', 'CANCELLED', 'AUTO_CANCELLED'].includes(result.status)) {
      const stId = String(preData?.storeId || '');
      revalidateCacheTags([
        cityCatalogTag(String(preData?.cityId || 'shiggaon')),
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.STORE_ITEMS,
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
      NO_SHOW_SETTINGS_UNAVAILABLE: 500,
      ORDER_CUSTOMER_MISSING: 400,
    };
    return NextResponse.json({ error: msg }, { status: statusMap[msg] || 400 });
  }
}