import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import {
  CACHE_TAGS,
  getCachedCities,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { invalidateMemoryCachePrefix } from '@/lib/cache/ttl-memory-cache.server';
import { CACHE_TAGS_P4 } from '@/lib/cache/phase4-cache.server';
import { notifyOrderParticipants } from '@/lib/notifications/dispatcher.server';
import {
  countOrderItems,
  DEFAULT_CITY_TIMEZONE,
  estimateOrderEta,
  extractValidCoords,
} from '@/lib/logistics/eta';
import {
  evaluateAndAutoCancelStaleOrders,
  postOrderDuesInTransaction,
} from '@/lib/orders/order-lifecycle.server';
import {
  applyLoyaltyStampAwardWritesInTx,
  prepareLoyaltyStampAwardInTx,
} from '@/lib/loyalty/stamp-cards.server';
import {
  applyReferralOffsetRollbackInTransaction,
  applyReferralOffsetSettlementInTransaction,
  prepareReferralOffsetRollbackInTransaction,
  prepareReferralOffsetSettlementInTransaction,
} from '@/lib/orders/referral-offset.server';
import {
  buildStoreUpiDeepLink,
  getConfiguredCloudinaryCloudName,
  isValidUtrLast4,
  sanitizeTrustedCloudinaryUrl,
} from '@/lib/payments/upi';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { getFulfillmentSettings } from '@/lib/platform/fulfillment-settings.server';
import type { CityConfig } from '@/types/admin';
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
import type { OrderPaymentMethod, PaymentVerificationStatus } from '@/types/order';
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
  | 'COMPLETE'
  | 'MARK_PAID'
  | 'VERIFY_PAYMENT'
  | 'UPDATE_PAYMENT_VERIFICATION';

interface TransitionBody {
  orderId: string;
  action?: TransitionAction;
  paymentVerification?: PaymentVerificationStatus;
  utrLast4?: string;
  paymentMethod?: OrderPaymentMethod;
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

    let effectiveAction: TransitionAction | undefined = body.action;
    if (!body.orderId || (!effectiveAction && !body.paymentVerification)) {
      return NextResponse.json({ error: 'orderId and action are required.' }, { status: 400 });
    }
    if (!effectiveAction || effectiveAction === 'UPDATE_PAYMENT_VERIFICATION') {
      if (body.paymentVerification === 'MARKED_PAID') {
        effectiveAction = 'MARK_PAID';
      } else if (body.paymentVerification === 'VERIFIED') {
        effectiveAction = 'VERIFY_PAYMENT';
      } else {
        return NextResponse.json({ error: 'Valid paymentVerification is required.' }, { status: 400 });
      }
    } else if (effectiveAction === 'MARK_PAID' && body.paymentVerification === 'VERIFIED') {
      // Never allow customer role to smuggle VERIFIED through MARK_PAID
      effectiveAction = 'VERIFY_PAYMENT';
    }

    const orderRef = adminDb.collection('orders').doc(body.orderId);
    const platformSettings = await getPlatformSettings();
    let noShowSettings: CustomerOrderRestrictions | null = null;
    if (
      effectiveAction === 'MARK_CUSTOMER_UNREACHABLE' ||
      effectiveAction === 'MARK_PICKUP_NO_SHOW'
    ) {
      if (!platformSettings.customerOrderRestrictions) {
        throw new Error('NO_SHOW_SETTINGS_UNAVAILABLE');
      }
      noShowSettings = platformSettings.customerOrderRestrictions;
    }
    const orderTimeouts = platformSettings.orderInactivityTimeouts;
    const maxPendingDuesInr = Number(
      platformSettings.storeSuspensionRules?.maxPendingDuesInr ?? 2500
    );

    const preActorRoles = getIdentityRoles(decoded);
    const adminCanVerifyPayment =
      effectiveAction === 'VERIFY_PAYMENT' && preActorRoles.includes('admin')
        ? (await getCallerAdminPermissions(decoded)).permissions.canApproveStores
        : false;

    // Lookup pending referral for customer before transaction if needed
    const preOrderSnap = await orderRef.get();
    const preOrder = preOrderSnap.data();
    if (preOrder) {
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
      if (updated?.status === 'COMPLETED' && effectiveAction === 'CONFIRM_RECEIVED') {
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
      (['REJECT', 'CANCEL', 'ACCEPT_CANCELLATION'].includes(effectiveAction) ||
        preOrderSnap.data()?.status === 'PENDING_ACCEPTANCE');
    const preResolvedOfferId = mayRestoreCoupon
      ? await findOfferByCouponCode(String(preOrderSnap.data()?.couponCode || ''))
          .then((o) => o?.id || null)
          .catch(() => null)
      : null;
    const mayCompleteReferral =
      effectiveAction === 'CONFIRM_RECEIVED' || effectiveAction === 'COMPLETE';
    const referralConfig = mayCompleteReferral ? await getCachedReferralConfig() : null;
    const [acceptCities, acceptFulfillmentSettings] =
      effectiveAction === 'ACCEPT'
        ? await Promise.all([
            getCachedCities().catch((): CityConfig[] => []),
            getFulfillmentSettings().catch(() => null),
          ])
        : ([[] as CityConfig[], null] as const);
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
        const [
          preparedCouponRollback,
          restoreUpdates,
          preparedStoreAcceptance,
          preparedReferralRollback,
        ] = await Promise.all([
          prepareCouponRollbackReadsInTransaction(tx, order, preResolvedOfferId),
          buildStockRestorePlan(),
          prepareStoreAcceptanceReadInTransaction(
            tx,
            String(order.storeId || ''),
            Boolean(order.rankingAcceptanceTrackedAt)
          ),
          prepareReferralOffsetRollbackInTransaction(tx, orderRef, order),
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
        const referralRollback = applyReferralOffsetRollbackInTransaction(
          tx,
          preparedReferralRollback,
          maxPendingDuesInr,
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
          ...referralRollback.orderPatch,
          updatedAt: nowIso,
        });
        return { status: 'AUTO_CANCELLED', expiredAutoCancelled: true };
      }

      switch (effectiveAction) {
        case 'ACCEPT': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          const cloudName = getConfiguredCloudinaryCloudName();
          const orderNumber =
            typeof order.orderNumber === 'string' && order.orderNumber.trim()
              ? order.orderNumber.trim()
              : undefined;
          if (order.status === 'ACCEPTED') {
            const upiDeepLink = buildStoreUpiDeepLink({
              upiId: String(order.storeUpiId || ''),
              storeName: String(order.storeName?.en || 'HyloDirect Store'),
              payableAmount: Number(order.grandTotal || 0),
              orderId: orderRef.id,
              orderNumber,
            });
            const qrUrl = sanitizeTrustedCloudinaryUrl(order.storeUpiQrImageUrl, cloudName);
            return {
              status: 'ACCEPTED',
              paymentStatus: String(order.paymentStatus || 'UPI_REQUESTED'),
              paymentVerification: String(order.paymentVerification || 'UNPAID'),
              payableAmount: Number(order.grandTotal || 0),
              referralCreditUsed: Number(order.referralCreditUsed || 0),
              referralOffsetApplied: Boolean(order.referralOffsetApplied),
              ...(typeof order.etaMinMinutes === 'number'
                ? { etaMinMinutes: order.etaMinMinutes }
                : {}),
              ...(typeof order.etaMaxMinutes === 'number'
                ? { etaMaxMinutes: order.etaMaxMinutes }
                : {}),
              ...(typeof order.estimatedReadyAt === 'string'
                ? { estimatedReadyAt: order.estimatedReadyAt }
                : {}),
              ...(typeof order.estimatedDeliveryAt === 'string'
                ? { estimatedDeliveryAt: order.estimatedDeliveryAt }
                : {}),
              ...(typeof order.estimatedDistanceKm === 'number'
                ? { estimatedDistanceKm: order.estimatedDistanceKm }
                : {}),
              ...(typeof order.etaSource === 'string'
                ? { etaSource: order.etaSource }
                : {}),
              ...(typeof order.cityTimezone === 'string'
                ? { cityTimezone: order.cityTimezone }
                : {}),
              ...(qrUrl ? { upiQrImageUrl: qrUrl } : {}),
              ...(upiDeepLink ? { upiDeepLink } : {}),
              alreadyAccepted: true,
            };
          }
          if (order.status !== 'PENDING_ACCEPTANCE') {
            throw new Error('INVALID_STATE_FOR_ACCEPT');
          }
          const needsEtaSnapshot =
            !order.etaSource && !order.estimatedReadyAt && !order.estimatedDeliveryAt;
          const storeIdStr = String(order.storeId || '');
          const [preparedStoreAcceptance, preparedReferralSettlement, fallbackStoreSnap] =
            await Promise.all([
              prepareStoreAcceptanceReadInTransaction(
                tx,
                storeIdStr,
                Boolean(order.rankingAcceptanceTrackedAt)
              ),
              prepareReferralOffsetSettlementInTransaction(tx, orderRef, order),
              Boolean(order.rankingAcceptanceTrackedAt) && needsEtaSnapshot && storeIdStr
                ? tx.get(adminDb.collection('stores').doc(storeIdStr))
                : Promise.resolve(null),
            ]);
          const storeData =
            preparedStoreAcceptance?.storeData ||
            (fallbackStoreSnap?.exists
              ? (fallbackStoreSnap.data() as Record<string, unknown>)
              : undefined);
          const acceptanceUpdated = applyStoreAcceptanceWriteInTransaction(
            tx,
            preparedStoreAcceptance,
            'ACCEPTED',
            nowIso
          );
          const referralSettlement = applyReferralOffsetSettlementInTransaction(
            tx,
            preparedReferralSettlement,
            orderRef,
            nowIso
          );
          const upiDeepLink = buildStoreUpiDeepLink({
            upiId: String(order.storeUpiId || ''),
            storeName: String(order.storeName?.en || 'HyloDirect Store'),
            payableAmount: Number(order.grandTotal || 0),
            orderId: orderRef.id,
            orderNumber,
          });
          const storeQrUrl =
            sanitizeTrustedCloudinaryUrl(order.storeUpiQrImageUrl, cloudName) ||
            sanitizeTrustedCloudinaryUrl(
              preparedStoreAcceptance?.storeData?.upiQrImageUrl,
              cloudName
            );
          const nextPaymentVerification =
            (order.paymentVerification as PaymentVerificationStatus | undefined) || 'UNPAID';

          const orderCityId = String(order.cityId || '');
          const matchedCity = acceptCities.find((c) => c.id === orderCityId);
          const storeSchedule = storeData?.schedule as { timezone?: unknown } | undefined;
          const resolvedCityTimezone =
            (typeof order.cityTimezone === 'string' && order.cityTimezone.trim()) ||
            (typeof matchedCity?.timezone === 'string' && matchedCity.timezone.trim()) ||
            (typeof storeSchedule?.timezone === 'string' && storeSchedule.timezone.trim()) ||
            DEFAULT_CITY_TIMEZONE;

          const etaEstimate = needsEtaSnapshot
            ? estimateOrderEta({
                fulfillmentType: String(order.fulfillmentMode || 'DELIVERY'),
                storeCoords: extractValidCoords(
                  (storeData?.place as { location?: unknown } | undefined)?.location
                ),
                addressCoords: extractValidCoords(order.deliveryLocation),
                prepMinutes:
                  typeof storeData?.pickupPrepMinutes === 'number'
                    ? storeData.pickupPrepMinutes
                    : typeof order.pickupPrepMinutes === 'number'
                      ? order.pickupPrepMinutes
                      : undefined,
                itemCount: countOrderItems(
                  Array.isArray(order.items) ? (order.items as Array<{ qty?: number }>) : []
                ),
                acceptedAt: nowIso,
                defaultPickupMins: acceptFulfillmentSettings?.defaultPickupPrepMinutes,
              })
            : null;

          const etaPatch = etaEstimate
            ? {
                etaMinMinutes: etaEstimate.etaMinMinutes,
                etaMaxMinutes: etaEstimate.etaMaxMinutes,
                ...(etaEstimate.estimatedReadyAtIso
                  ? { estimatedReadyAt: etaEstimate.estimatedReadyAtIso }
                  : {}),
                ...(etaEstimate.estimatedDeliveryAtIso
                  ? { estimatedDeliveryAt: etaEstimate.estimatedDeliveryAtIso }
                  : {}),
                ...(typeof etaEstimate.distanceKm === 'number'
                  ? { estimatedDistanceKm: etaEstimate.distanceKm }
                  : {}),
                etaSource: etaEstimate.etaSource,
                cityTimezone: resolvedCityTimezone,
              }
            : {};

          tx.update(orderRef, {
            status: 'ACCEPTED',
            paymentStatus: 'UPI_REQUESTED',
            ...(order.paymentVerification ? {} : { paymentVerification: 'UNPAID' }),
            upiDeepLink: upiDeepLink || null,
            ...(storeQrUrl ? { storeUpiQrImageUrl: storeQrUrl } : {}),
            ...referralSettlement.orderPatch,
            ...etaPatch,
            acceptedAt: nowIso,
            isLockedForEdit: true,
            isLockedForCancel: true,
            ...(acceptanceUpdated ? { rankingAcceptanceTrackedAt: nowIso } : {}),
            updatedAt: nowIso,
          });
          return {
            status: 'ACCEPTED',
            paymentStatus: 'UPI_REQUESTED',
            paymentVerification: nextPaymentVerification,
            payableAmount: Number(order.grandTotal || 0),
            referralCreditUsed: Number(order.referralCreditUsed || 0),
            referralOffsetApplied: referralSettlement.applied || Boolean(order.referralOffsetApplied),
            ...(etaEstimate
              ? {
                  etaMinMinutes: etaEstimate.etaMinMinutes,
                  etaMaxMinutes: etaEstimate.etaMaxMinutes,
                  ...(etaEstimate.estimatedReadyAtIso
                    ? { estimatedReadyAt: etaEstimate.estimatedReadyAtIso }
                    : {}),
                  ...(etaEstimate.estimatedDeliveryAtIso
                    ? { estimatedDeliveryAt: etaEstimate.estimatedDeliveryAtIso }
                    : {}),
                  ...(typeof etaEstimate.distanceKm === 'number'
                    ? { estimatedDistanceKm: etaEstimate.distanceKm }
                    : {}),
                  etaSource: etaEstimate.etaSource,
                  cityTimezone: resolvedCityTimezone,
                }
              : {}),
            ...(storeQrUrl ? { upiQrImageUrl: storeQrUrl } : {}),
            ...(upiDeepLink ? { upiDeepLink } : {}),
          };
        }

        case 'MARK_PAID': {
          if (!isCustomerOwner) throw new Error('FORBIDDEN');
          if (body.paymentVerification === 'VERIFIED') throw new Error('FORBIDDEN');
          if (
            !['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(
              String(order.status || '')
            )
          ) {
            throw new Error('INVALID_STATE_FOR_PAYMENT_MARK');
          }
          if (order.paymentVerification === 'VERIFIED') {
            throw new Error('PAYMENT_ALREADY_VERIFIED');
          }

          let cleanUtr: string | undefined;
          if (
            body.utrLast4 !== undefined &&
            body.utrLast4 !== null &&
            String(body.utrLast4).trim() !== ''
          ) {
            const rawUtr = String(body.utrLast4).trim();
            if (!isValidUtrLast4(rawUtr)) {
              throw new Error('INVALID_UTR');
            }
            cleanUtr = rawUtr;
          }

          const storeSnap = await tx.get(
            adminDb.collection('stores').doc(String(order.storeId || ''))
          );
          const requestedMethod: OrderPaymentMethod =
            body.paymentMethod === 'CASH'
              ? 'CASH'
              : body.paymentMethod === 'UPI'
                ? 'UPI'
                : order.paymentMethod === 'CASH'
                  ? 'CASH'
                  : 'UPI';
          if (requestedMethod === 'CASH') {
            const allowCash = storeSnap.exists
              ? storeSnap.get('allowCashOnPickup') === true
              : order.allowCashOnPickup === true;
            if (order.fulfillmentMode !== 'SELF_PICKUP' || !allowCash) {
              throw new Error('CASH_ON_PICKUP_NOT_ALLOWED');
            }
          }

          const markedAt = Timestamp.now();
          tx.update(orderRef, {
            paymentVerification: 'MARKED_PAID',
            paymentMethod: requestedMethod,
            ...(cleanUtr !== undefined ? { utrLast4: cleanUtr } : {}),
            paymentMarkedAt: markedAt,
            updatedAt: nowIso,
          });
          return {
            status: String(order.status),
            paymentVerification: 'MARKED_PAID',
            paymentMethod: requestedMethod,
            ...(cleanUtr !== undefined
              ? { utrLast4: cleanUtr }
              : order.utrLast4
                ? { utrLast4: String(order.utrLast4) }
                : {}),
          };
        }

        case 'VERIFY_PAYMENT': {
          const storeSnap = await tx.get(
            adminDb.collection('stores').doc(String(order.storeId || ''))
          );
          const authoritativeOwnerUid = String(
            (storeSnap.exists ? storeSnap.get('ownerUid') : '') || order.storeOwnerUid || ''
          );
          const isStoreOwner =
            Boolean(authoritativeOwnerUid) && authoritativeOwnerUid === decoded.uid;
          const isAuthorizedAdmin = actorRoles.includes('admin') && adminCanVerifyPayment;
          if (!isStoreOwner && !isAuthorizedAdmin) {
            throw new Error('FORBIDDEN');
          }
          if (
            ![
              'ACCEPTED',
              'PREPARING',
              'READY_FOR_PICKUP',
              'OUT_FOR_DELIVERY',
              'DELIVERED',
              'COMPLETED',
            ].includes(String(order.status || ''))
          ) {
            throw new Error('INVALID_STATE_FOR_PAYMENT_VERIFICATION');
          }
          if (order.paymentVerification === 'VERIFIED') {
            return {
              status: String(order.status),
              paymentVerification: 'VERIFIED',
              paymentMethod: (order.paymentMethod as OrderPaymentMethod | undefined) || 'UPI',
              alreadyVerified: true,
            };
          }

          const requestedMethod: OrderPaymentMethod =
            body.paymentMethod === 'CASH'
              ? 'CASH'
              : body.paymentMethod === 'UPI'
                ? 'UPI'
                : order.paymentMethod === 'CASH'
                  ? 'CASH'
                  : 'UPI';
          if (requestedMethod === 'CASH') {
            const allowCash = storeSnap.exists
              ? storeSnap.get('allowCashOnPickup') === true
              : order.allowCashOnPickup === true;
            if (order.fulfillmentMode !== 'SELF_PICKUP' || !allowCash) {
              throw new Error('CASH_ON_PICKUP_NOT_ALLOWED');
            }
          }

          const verifiedAt = Timestamp.now();
          tx.update(orderRef, {
            paymentVerification: 'VERIFIED',
            paymentMethod: requestedMethod,
            paymentVerifiedAt: verifiedAt,
            paymentVerifiedBy: decoded.uid,
            updatedAt: nowIso,
          });
          return {
            status: String(order.status),
            paymentVerification: 'VERIFIED',
            paymentMethod: requestedMethod,
          };
        }

        case 'REJECT': {
          if (!isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE') {
            throw new Error('CANNOT_REJECT_AFTER_ACCEPTANCE');
          }
          const [
            preparedCouponRollback,
            restoreUpdates,
            preparedStoreAcceptance,
            preparedReferralRollback,
          ] = await Promise.all([
            prepareCouponRollbackReadsInTransaction(tx, order, preResolvedOfferId),
            buildStockRestorePlan(),
            prepareStoreAcceptanceReadInTransaction(
              tx,
              String(order.storeId || ''),
              Boolean(order.rankingAcceptanceTrackedAt)
            ),
            prepareReferralOffsetRollbackInTransaction(tx, orderRef, order),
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
          const referralRollback = applyReferralOffsetRollbackInTransaction(
            tx,
            preparedReferralRollback,
            maxPendingDuesInr,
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
            ...referralRollback.orderPatch,
            updatedAt: nowIso,
          });
          return { status: 'REJECTED' };
        }

        case 'CANCEL': {
          if (!isCustomerOwner && !isVendorOwner) throw new Error('FORBIDDEN');
          if (order.status !== 'PENDING_ACCEPTANCE' || order.isLockedForCancel) {
            throw new Error('ORDER_LOCKED_FOR_CANCEL');
          }
          const [preparedCouponRollback, restoreUpdates, preparedReferralRollback] =
            await Promise.all([
              prepareCouponRollbackReadsInTransaction(tx, order, preResolvedOfferId),
              buildStockRestorePlan(),
              prepareReferralOffsetRollbackInTransaction(tx, orderRef, order),
            ]);
          const couponRolledBack = applyCouponRollbackWritesInTransaction(
            tx,
            preparedCouponRollback,
            nowIso
          );
          const referralRollback = applyReferralOffsetRollbackInTransaction(
            tx,
            preparedReferralRollback,
            maxPendingDuesInr,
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
            ...referralRollback.orderPatch,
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
          const [preparedCouponRollback, restoreUpdates, preparedReferralRollback] =
            await Promise.all([
              prepareCouponRollbackReadsInTransaction(tx, order, preResolvedOfferId),
              buildStockRestorePlan(),
              prepareReferralOffsetRollbackInTransaction(tx, orderRef, order),
            ]);
          const couponRolledBack = applyCouponRollbackWritesInTransaction(
            tx,
            preparedCouponRollback,
            nowIso
          );
          const referralRollback = applyReferralOffsetRollbackInTransaction(
            tx,
            preparedReferralRollback,
            maxPendingDuesInr,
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
            ...referralRollback.orderPatch,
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
          const loyaltyPrepared = await prepareLoyaltyStampAwardInTx(tx, {
            storeId: String(order.storeId || ''),
            buyerUid: String(order.customerUid || ''),
            orderSubtotal: Number(order.itemsSubtotal || 0),
            alreadyAwarded: order.loyaltyStampAwarded === true,
            buyerName: String(order.customerName || ''),
            buyerPhone: String(order.customerPhone || ''),
          });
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
          applyLoyaltyStampAwardWritesInTx(tx, loyaltyPrepared, orderRef, nowIso);
          return { status: 'DELIVERED', paymentStatus: 'PAID_CONFIRMED', ...dues };
        }

        case 'CONFIRM_RECEIVED': {
          if (!isCustomerOwner) throw new Error('FORBIDDEN');
          if (order.status === 'COMPLETED') {
            return { status: 'COMPLETED', alreadyCompleted: true };
          }
          if (order.status !== 'DELIVERED') throw new Error('ORDER_NOT_DELIVERED');
          const spentReferralCredit =
            Math.max(0, Number(order.referralCreditUsed || 0)) > 0 ||
            order.referralOffsetApplied === true;
          const preparedReferral =
            referralConfig && !spentReferralCredit
              ? await prepareReferralAttributionReadsInTransaction(tx, {
                  referredUid: String(order.customerUid || ''),
                  orderSubtotalInr: Number(order.itemsSubtotal || 0),
                  event: 'ORDER_COMPLETED',
                  config: referralConfig,
                })
              : null;
          const loyaltyPrepared = await prepareLoyaltyStampAwardInTx(tx, {
            storeId: String(order.storeId || ''),
            buyerUid: String(order.customerUid || ''),
            orderSubtotal: Number(order.itemsSubtotal || 0),
            alreadyAwarded: order.loyaltyStampAwarded === true,
            buyerName: String(order.customerName || ''),
            buyerPhone: String(order.customerPhone || ''),
          });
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
          applyLoyaltyStampAwardWritesInTx(tx, loyaltyPrepared, orderRef, nowIso);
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
            const spentReferralCredit =
              Math.max(0, Number(order.referralCreditUsed || 0)) > 0 ||
              order.referralOffsetApplied === true;
            const preparedReferral =
              referralConfig && !spentReferralCredit
                ? await prepareReferralAttributionReadsInTransaction(tx, {
                    referredUid: String(order.customerUid || ''),
                    orderSubtotalInr: Number(order.itemsSubtotal || 0),
                    event: 'ORDER_COMPLETED',
                    config: referralConfig,
                  })
                : null;
            const loyaltyPreparedSelfPickup = await prepareLoyaltyStampAwardInTx(tx, {
              storeId: String(order.storeId || ''),
              buyerUid: String(order.customerUid || ''),
              orderSubtotal: Number(order.itemsSubtotal || 0),
              alreadyAwarded: order.loyaltyStampAwarded === true,
              buyerName: String(order.customerName || ''),
              buyerPhone: String(order.customerPhone || ''),
            });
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
            applyLoyaltyStampAwardWritesInTx(tx, loyaltyPreparedSelfPickup, orderRef, nowIso);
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
          const loyaltyPreparedPickup = await prepareLoyaltyStampAwardInTx(tx, {
            storeId: String(order.storeId || ''),
            buyerUid: String(order.customerUid || ''),
            orderSubtotal: Number(order.itemsSubtotal || 0),
            alreadyAwarded: order.loyaltyStampAwarded === true,
            buyerName: String(order.customerName || ''),
            buyerPhone: String(order.customerPhone || ''),
          });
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
          applyLoyaltyStampAwardWritesInTx(tx, loyaltyPreparedPickup, orderRef, nowIso);
          return { status: 'DELIVERED', paymentStatus: 'PAID_CONFIRMED', ...dues };
        }

        default:
          throw new Error('UNSUPPORTED_ACTION');
      }
    });

    const preData = preOrderSnap.data();
    if (result.status === 'ACCEPTED' && !result.alreadyAccepted && preData) {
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
      if (effectiveAction === 'MARK_PAID') {
        const utrText =
          typeof result.utrLast4 === 'string' && result.utrLast4
            ? ` (UTR ending ${result.utrLast4})`
            : '';
        event = {
          key: 'payment_marked_paid',
          title: `Payment Marked Paid (#${shortId})`,
          customerMessage: `You marked order #${shortId} as paid${utrText}. Waiting for ${storeTitle} to confirm.`,
          sellerMessage: `Customer marked order #${shortId} as paid${utrText}. Please verify receipt.`,
        };
      } else if (effectiveAction === 'VERIFY_PAYMENT') {
        if (!result.alreadyVerified) {
          event = {
            key: 'payment_verified',
            title: `Payment Confirmed (#${shortId})`,
            customerMessage: `${storeTitle} confirmed receiving payment for order #${shortId}.`,
            sellerMessage: `You verified payment for order #${shortId}.`,
          };
        }
      } else if ('cancellationRequested' in result && result.cancellationRequested) {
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
      } else if (result.status === 'ACCEPTED' && !result.alreadyAccepted) {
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
      } else if (result.status === 'COMPLETED' && !result.alreadyCompleted) {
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

    const shouldRevalidateState =
      ['COMPLETED', 'REJECTED', 'CANCELLED', 'AUTO_CANCELLED'].includes(result.status) ||
      (result.status === 'ACCEPTED' && !result.alreadyAccepted) ||
      (effectiveAction === 'VERIFY_PAYMENT' && !result.alreadyVerified);

    if (shouldRevalidateState) {
      const stId = String(preData?.storeId || '');
      const custUid = String(preData?.customerUid || '');
      if (custUid) invalidateMemoryCachePrefix(`user-rec-orders:${custUid}:`);
      // Scope invalidation to affected store & admin overview; avoid busting town-wide
      // city_catalog / stores / engagement caches on every order transition.
      revalidateCacheTags([
        CACHE_TAGS.ADMIN_OVERVIEW,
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
      INVALID_UTR: 400,
      CASH_ON_PICKUP_NOT_ALLOWED: 400,
      PAYMENT_VERIFICATION_REQUIRED: 400,
      REFERRAL_CREDIT_UNAVAILABLE: 409,
      PAYMENT_ALREADY_VERIFIED: 409,
      INVALID_STATE_FOR_PAYMENT_MARK: 409,
      INVALID_STATE_FOR_PAYMENT_VERIFICATION: 409,
      INVALID_STATE_FOR_ACCEPT: 409,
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
    return NextResponse.json({ error: msg, code: msg }, { status: statusMap[msg] || 400 });
  }
}