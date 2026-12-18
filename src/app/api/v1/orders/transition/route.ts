import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';

type TransitionAction =
  | 'ACCEPT'
  | 'REJECT'
  | 'CANCEL'
  | 'MARK_READY'
  | 'OUT_FOR_DELIVERY'
  | 'COMPLETE';

interface TransitionBody {
  orderId: string;
  action: TransitionAction;
  pickupOtp?: string;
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
      const isVendorOwner =
        (actorRoles.includes('vendor') && decoded.uid === order.storeOwnerUid) ||
        actorRoles.includes('admin');
      const isCustomerOwner = actorRoles.includes('customer') && decoded.uid === order.customerUid;

      if (!isVendorOwner && !isCustomerOwner) {
        throw new Error('FORBIDDEN');
      }

      const nowIso = new Date().toISOString();

      if (
        order.status === 'PENDING_ACCEPTANCE' &&
        order.acceptDeadlineAt &&
        String(order.acceptDeadlineAt) <= nowIso
      ) {
        tx.update(orderRef, {
          status: 'AUTO_CANCELLED',
          paymentStatus: 'AUTO_CANCELLED',
          isLockedForEdit: true,
          isLockedForCancel: true,
          updatedAt: nowIso,
        });
        throw new Error('ORDER_EXPIRED_AUTO_CANCELLED');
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
          tx.update(orderRef, {
            status: 'REJECTED',
            paymentStatus: 'AUTO_CANCELLED',
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: 'REJECTED' };
        }

        case 'CANCEL': {
          if (!isCustomerOwner && !isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE' || order.isLockedForCancel) {
            throw new Error('ORDER_LOCKED_FOR_CANCEL');
          }
          tx.update(orderRef, {
            status: 'CANCELLED',
            paymentStatus: 'AUTO_CANCELLED',
            isLockedForEdit: true,
            isLockedForCancel: true,
            updatedAt: nowIso,
          });
          return { status: 'CANCELLED' };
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
            ['DELIVERED', 'AUTO_CANCELLED', 'REJECTED', 'CANCELLED'].includes(order.status)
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
      if (result.status === 'ACCEPTED' && customerUid) {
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
    };
    return NextResponse.json({ error: msg }, { status: statusMap[msg] || 400 });
  }
}