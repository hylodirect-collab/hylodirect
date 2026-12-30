import 'server-only';

import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { markCityCatalogSummaryDirty } from '@/lib/cache/catalog-summaries.server';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import {
  isTrustedCloudinaryScreenshotUrl,
  isValidTwelveDigitUtr,
} from '@/lib/payments/upi';
import { getCachedSubscriptionPlans } from '@/lib/platform/plans.server';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import type { SellerPaymentPurpose, SellerPaymentRecord, SellerPaymentStatus } from '@/types/payment';
import type { AdminSubRole } from '@/types/promotional-offers';

const MAX_SELLER_PAYMENT_SUBMISSIONS_PER_HOUR = 5;

export class SellerPaymentError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly statusCode = 400
  ) {
    super(message);
    this.name = 'SellerPaymentError';
  }
}

export function getConfiguredCloudinaryCloudName(): string {
  const cloudinaryUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (cloudinaryUrl.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(cloudinaryUrl);
      if (parsed.hostname) return parsed.hostname.trim();
    } catch {
      // fall through
    }
  }
  return (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
}

export function timestampToIso(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'object' && 'seconds' in value) {
    const sec = Number((value as { seconds?: unknown }).seconds || 0);
    const ns = Number((value as { nanoseconds?: unknown }).nanoseconds || 0);
    return new Date(sec * 1000 + Math.floor(ns / 1e6)).toISOString();
  }
  return '';
}

export function serializeSellerPaymentDoc(
  id: string,
  raw: FirebaseFirestore.DocumentData
): SellerPaymentRecord {
  const purpose = raw.purpose === 'PLAN' ? 'PLAN' : 'DUES';
  const status: SellerPaymentStatus =
    raw.status === 'APPROVED' || raw.status === 'REJECTED' ? raw.status : 'PENDING';
  return {
    id,
    storeId: String(raw.storeId || ''),
    ...(typeof raw.storeName === 'string' && raw.storeName ? { storeName: raw.storeName } : {}),
    ...(typeof raw.storeCityId === 'string' && raw.storeCityId
      ? { storeCityId: raw.storeCityId }
      : {}),
    purpose,
    ...(typeof raw.planId === 'string' && raw.planId ? { planId: raw.planId } : {}),
    ...(typeof raw.planDurationDays === 'number'
      ? { planDurationDays: raw.planDurationDays }
      : {}),
    amount: Number(raw.amount || 0),
    utr: String(raw.utr || ''),
    ...(typeof raw.screenshotUrl === 'string' && raw.screenshotUrl
      ? { screenshotUrl: raw.screenshotUrl }
      : {}),
    status,
    submittedAt: timestampToIso(raw.submittedAt),
    submittedBy: String(raw.submittedBy || ''),
    ...(raw.reviewedAt ? { reviewedAt: timestampToIso(raw.reviewedAt) } : {}),
    ...(typeof raw.reviewedBy === 'string' && raw.reviewedBy
      ? { reviewedBy: raw.reviewedBy }
      : {}),
    ...(typeof raw.rejectReason === 'string' && raw.rejectReason
      ? { rejectReason: raw.rejectReason }
      : {}),
  };
}

export async function submitSellerPaymentProof(params: {
  actorUid: string;
  isAdmin: boolean;
  storeId: string;
  purpose: unknown;
  amount: unknown;
  utr: unknown;
  screenshotUrl?: unknown;
  planId?: unknown;
}): Promise<SellerPaymentRecord> {
  const storeId = String(params.storeId || '').trim();
  if (!storeId || storeId.includes('/')) {
    throw new SellerPaymentError('Valid storeId is required.', 'INVALID_STORE', 400);
  }

  const purpose: SellerPaymentPurpose | null =
    params.purpose === 'DUES' ? 'DUES' : params.purpose === 'PLAN' ? 'PLAN' : null;
  if (!purpose) {
    throw new SellerPaymentError('Payment purpose must be DUES or PLAN.', 'INVALID_PURPOSE', 400);
  }

  const amount = Math.round(Number(params.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 500000) {
    throw new SellerPaymentError('Enter a valid payment amount greater than 0.', 'INVALID_AMOUNT', 400);
  }

  const cleanUtr = typeof params.utr === 'string' ? params.utr.trim() : '';
  if (!isValidTwelveDigitUtr(cleanUtr)) {
    throw new SellerPaymentError('Enter a valid 12-digit UTR number.', 'INVALID_UTR', 400);
  }

  let cleanScreenshotUrl: string | undefined;
  if (params.screenshotUrl !== undefined && params.screenshotUrl !== null && params.screenshotUrl !== '') {
    const cloudName = getConfiguredCloudinaryCloudName();
    if (!isTrustedCloudinaryScreenshotUrl(params.screenshotUrl, cloudName)) {
      throw new SellerPaymentError(
        'Screenshot must be uploaded via the signed HyloDirect media uploader.',
        'UNSUPPORTED_SCREENSHOT',
        400
      );
    }
    cleanScreenshotUrl = String(params.screenshotUrl).trim();
  }

  const requestedPlanId = typeof params.planId === 'string' ? params.planId.trim() : '';
  let resolvedPlanId: string | undefined;
  let resolvedPlanDurationDays: number | undefined;
  if (purpose === 'PLAN' && requestedPlanId) {
    const plans = await getCachedSubscriptionPlans(true);
    const matchedPlan = plans.find((p) => p.id === requestedPlanId && p.isActive !== false);
    if (!matchedPlan || Number(matchedPlan.priceInr || 0) <= 0) {
      throw new SellerPaymentError('Selected paid subscription plan is unavailable.', 'INVALID_PLAN', 400);
    }
    if (Math.round(amount) !== Math.round(Number(matchedPlan.priceInr))) {
      throw new SellerPaymentError(
        `Amount must match plan price (INR ${matchedPlan.priceInr}).`,
        'INVALID_AMOUNT',
        400
      );
    }
    resolvedPlanId = matchedPlan.id;
    resolvedPlanDurationDays = Math.max(1, Number(matchedPlan.durationDays || 30));
  }

  const storeRef = adminDb.collection('stores').doc(storeId);
  const storeSnap = await storeRef.get();
  if (!storeSnap.exists) {
    throw new SellerPaymentError('Store not found.', 'STORE_NOT_FOUND', 404);
  }

  const storeData = storeSnap.data() || {};
  const ownerUid = String(storeData.ownerUid || storeSnap.id);
  if (!params.isAdmin && ownerUid !== params.actorUid && storeSnap.id !== params.actorUid) {
    throw new SellerPaymentError('Forbidden.', 'FORBIDDEN', 403);
  }

  // Bounded recent read (<= 10 docs) for hourly per-store rate limit
  const oneHourAgoMs = Date.now() - 60 * 60 * 1000;
  const recentStoreSnap = await adminDb
    .collection('seller_payments')
    .where('storeId', '==', storeId)
    .orderBy('submittedAt', 'desc')
    .limit(10)
    .get();

  const recentHourCount = recentStoreSnap.docs.filter((doc) => {
    const iso = timestampToIso(doc.get('submittedAt'));
    const ms = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(ms) && ms >= oneHourAgoMs;
  }).length;
  if (recentHourCount >= MAX_SELLER_PAYMENT_SUBMISSIONS_PER_HOUR) {
    throw new SellerPaymentError(
      'Too many UTR submissions for this store. Please wait before submitting again.',
      'RATE_LIMITED',
      429
    );
  }

  const nowTs = Timestamp.now();
  const nowIso = nowTs.toDate().toISOString();
  const paymentRef = adminDb.collection('seller_payments').doc();
  const utrLockRef = adminDb.collection('seller_payment_utrs').doc(cleanUtr);
  const dupQuery = adminDb
    .collection('seller_payments')
    .where('utr', '==', cleanUtr)
    .where('status', 'in', ['PENDING', 'APPROVED'])
    .limit(1);

  const createdRecord = await adminDb.runTransaction(async (tx) => {
    const [dupSnap, lockSnap] = await Promise.all([tx.get(dupQuery), tx.get(utrLockRef)]);
    const lockStatus = lockSnap.exists ? String(lockSnap.get('status') || '') : '';
    if (!dupSnap.empty || lockStatus === 'PENDING' || lockStatus === 'APPROVED') {
      throw new SellerPaymentError(
        'This UTR has already been submitted or approved.',
        'DUPLICATE_UTR',
        409
      );
    }

    const docPayload: Record<string, unknown> = {
      storeId,
      storeOwnerUid: ownerUid,
      purpose,
      ...(resolvedPlanId ? { planId: resolvedPlanId } : {}),
      ...(resolvedPlanDurationDays ? { planDurationDays: resolvedPlanDurationDays } : {}),
      amount,
      utr: cleanUtr,
      ...(cleanScreenshotUrl ? { screenshotUrl: cleanScreenshotUrl } : {}),
      status: 'PENDING' as SellerPaymentStatus,
      submittedAt: nowTs,
      submittedBy: params.actorUid,
    };

    tx.set(paymentRef, docPayload);
    tx.set(utrLockRef, {
      utr: cleanUtr,
      paymentId: paymentRef.id,
      storeId,
      status: 'PENDING',
      updatedAt: nowIso,
    });

    return serializeSellerPaymentDoc(paymentRef.id, docPayload);
  });

  revalidateCacheTags([CACHE_TAGS.ADMIN_OVERVIEW]);
  return createdRecord;
}

export async function reviewSellerPayment(params: {
  actorUid: string;
  actorEmail: string;
  actorSubRole: AdminSubRole;
  paymentId: string;
  action: 'APPROVE' | 'REJECT';
  rejectReason?: string;
}): Promise<{
  ok: true;
  idempotent: boolean;
  payment: SellerPaymentRecord;
  nextDuesBalance?: number;
  autoUnpaused?: boolean;
  nextPlanExpiresAt?: string;
}> {
  const paymentId = String(params.paymentId || '').trim();
  if (!paymentId || paymentId.includes('/')) {
    throw new SellerPaymentError('Valid paymentId is required.', 'INVALID_PAYMENT_ID', 400);
  }

  const cleanRejectReason =
    typeof params.rejectReason === 'string' ? params.rejectReason.trim().slice(0, 300) : '';
  if (params.action === 'REJECT' && !cleanRejectReason) {
    throw new SellerPaymentError('Reject reason is required.', 'REJECT_REASON_REQUIRED', 400);
  }

  const [settings, allPlans] = await Promise.all([
    getPlatformSettings(),
    getCachedSubscriptionPlans(true),
  ]);
  const maxPendingDuesInr = Math.max(
    1,
    Number(settings.storeSuspensionRules?.maxPendingDuesInr ?? 2500)
  );

  const paymentRef = adminDb.collection('seller_payments').doc(paymentId);

  const txResult = await adminDb.runTransaction(async (tx) => {
    const paymentSnap = await tx.get(paymentRef);
    if (!paymentSnap.exists) {
      throw new SellerPaymentError('Seller payment submission not found.', 'PAYMENT_NOT_FOUND', 404);
    }

    const pData = paymentSnap.data() || {};
    const currentStatus = String(pData.status || 'PENDING') as SellerPaymentStatus;
    if (params.action === 'APPROVE' && currentStatus === 'APPROVED') {
      return {
        idempotent: true,
        payment: serializeSellerPaymentDoc(paymentSnap.id, pData),
        storeId: String(pData.storeId || ''),
        ownerUid: '',
        cityId: 'shiggaon',
        storeTouched: false,
      };
    }
    if (params.action === 'REJECT' && currentStatus === 'REJECTED') {
      return {
        idempotent: true,
        payment: serializeSellerPaymentDoc(paymentSnap.id, pData),
        storeId: String(pData.storeId || ''),
        ownerUid: '',
        cityId: 'shiggaon',
        storeTouched: false,
      };
    }
    if (currentStatus !== 'PENDING') {
      throw new SellerPaymentError(
        `Payment submission was already marked ${currentStatus}.`,
        'PAYMENT_ALREADY_REVIEWED',
        409
      );
    }

    const storeId = String(pData.storeId || '').trim();
    const purpose: SellerPaymentPurpose = pData.purpose === 'PLAN' ? 'PLAN' : 'DUES';
    const amount = Math.max(0, Number(pData.amount || 0));
    const utr = String(pData.utr || '');

    const storeRef = adminDb.collection('stores').doc(storeId);
    const utrLockRef = adminDb.collection('seller_payment_utrs').doc(utr);
    const ledgerRef = adminDb.collection('ledger_entries').doc(`sp_credit_${paymentId}`);

    const [storeSnap, lockSnap, existingLedgerSnap] = await Promise.all([
      tx.get(storeRef),
      tx.get(utrLockRef),
      tx.get(ledgerRef),
    ]);

    if (!storeSnap.exists) {
      throw new SellerPaymentError('Associated store not found.', 'STORE_NOT_FOUND', 404);
    }
    const storeData = storeSnap.data() || {};
    const ownerUid = String(storeData.ownerUid || storeSnap.id);
    const cityId = String(storeData.cityId || 'shiggaon').trim().toLowerCase() || 'shiggaon';

    const reviewedTs = Timestamp.now();
    const nowDate = reviewedTs.toDate();
    const nowMs = nowDate.getTime();
    const nowIso = nowDate.toISOString();

    if (params.action === 'REJECT') {
      tx.update(paymentRef, {
        status: 'REJECTED',
        rejectReason: cleanRejectReason,
        reviewedAt: reviewedTs,
        reviewedBy: params.actorUid,
      });

      if (lockSnap.exists && lockSnap.get('paymentId') === paymentId) {
        tx.update(utrLockRef, {
          status: 'REJECTED',
          updatedAt: nowIso,
        });
      }

      tx.set(adminDb.collection('admin_audit_logs').doc(), {
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        actorSubRole: params.actorSubRole,
        module: 'payments',
        action: 'SELLER_PAYMENT_REJECTED',
        targetId: paymentId,
        storeId,
        purpose,
        amount,
        utr,
        rejectReason: cleanRejectReason,
        createdAt: nowIso,
      });

      return {
        idempotent: false,
        payment: serializeSellerPaymentDoc(paymentSnap.id, {
          ...pData,
          status: 'REJECTED',
          rejectReason: cleanRejectReason,
          reviewedAt: reviewedTs,
          reviewedBy: params.actorUid,
        }),
        storeId,
        ownerUid,
        cityId,
        storeTouched: false,
      };
    }

    // APPROVE flow
    tx.update(paymentRef, {
      status: 'APPROVED',
      reviewedAt: reviewedTs,
      reviewedBy: params.actorUid,
      rejectReason: FieldValue.delete(),
    });
    tx.set(
      utrLockRef,
      {
        utr,
        paymentId,
        storeId,
        status: 'APPROVED',
        updatedAt: nowIso,
      },
      { merge: true }
    );

    let nextDuesBalance: number | undefined;
    let autoUnpaused = false;
    let nextPlanExpiresAt: string | undefined;

    if (purpose === 'DUES') {
      const currentDues = Math.max(0, Number(storeData.duesBalance || 0));
      const duesCredited = Math.min(currentDues, amount);
      const planCreditAdded = Math.max(0, amount - duesCredited);
      const nextDues = Math.max(0, currentDues - duesCredited);
      const nextPlanCredit =
        Math.max(0, Number(storeData.planCreditBalance || 0)) + planCreditAdded;
      const wasPaused = Boolean(storeData.isPausedForDues);
      const nextPaused = nextDues >= maxPendingDuesInr;
      autoUnpaused = wasPaused && !nextPaused;
      nextDuesBalance = nextDues;

      tx.update(storeRef, {
        duesBalance: nextDues,
        planCreditBalance: nextPlanCredit,
        isPausedForDues: nextPaused,
        updatedAt: nowIso,
      });

      if (!existingLedgerSnap.exists) {
        tx.set(ledgerRef, {
          id: ledgerRef.id,
          entryType: 'SELLER_PAYMENT_CREDIT',
          paymentId,
          storeId,
          cityId,
          utr,
          purpose: 'DUES',
          commissionDue: 0,
          platformDeliveryDue: 0,
          totalAddedDues: -amount,
          duesCreditedInr: duesCredited,
          planCreditAddedInr: planCreditAdded,
          duesBalanceAfter: nextDues,
          planCreditBalanceAfter: nextPlanCredit,
          autoUnpaused,
          approvedBy: params.actorUid,
          createdAt: nowIso,
        });
      }
    } else {
      const targetPlanId =
        (typeof pData.planId === 'string' && pData.planId.trim()) ||
        (typeof storeData.snapshotLimits?.planId === 'string' &&
          storeData.snapshotLimits.planId.trim()) ||
        (typeof storeData.subscriptionPlanId === 'string' && storeData.subscriptionPlanId.trim()) ||
        '';
      const matchedPlan =
        allPlans.find((pl) => pl.id === targetPlanId) ||
        allPlans.find((pl) => Number(pl.priceInr || 0) > 0 && pl.isActive !== false) ||
        allPlans[0];
      const durationDays = Math.max(
        1,
        Number(pData.planDurationDays || matchedPlan?.durationDays || 30)
      );
      const existingSnap =
        storeData.snapshotLimits && typeof storeData.snapshotLimits === 'object'
          ? (storeData.snapshotLimits as Record<string, unknown>)
          : {};
      const existingExpiresMs =
        typeof existingSnap.expiresAt === 'string' ? Date.parse(existingSnap.expiresAt) : NaN;
      const baseMs =
        Number.isFinite(existingExpiresMs) && existingExpiresMs > nowMs
          ? existingExpiresMs
          : nowMs;
      const graceDays = Math.max(1, Math.min(30, Number(settings.gracePeriodDays ?? 3)));
      const nextExpiresDate = new Date(baseMs + durationDays * 86_400_000);
      const nextGraceDate = new Date(nextExpiresDate.getTime() + graceDays * 86_400_000);
      nextPlanExpiresAt = nextExpiresDate.toISOString();

      const nextPlanId = matchedPlan?.id || targetPlanId || 'growth';
      const nextSnapshot = {
        ...existingSnap,
        planId: nextPlanId,
        planNameEn: matchedPlan?.nameEn || String(existingSnap.planNameEn || 'Growth'),
        maxItems: Number(matchedPlan?.maxItems || existingSnap.maxItems || 150),
        searchBoostWeight: Number(
          matchedPlan?.searchBoostWeight || existingSnap.searchBoostWeight || 2
        ),
        startsAt:
          typeof existingSnap.startsAt === 'string' && existingSnap.startsAt
            ? existingSnap.startsAt
            : nowIso,
        expiresAt: nextPlanExpiresAt,
        graceUntil: nextGraceDate.toISOString(),
      };

      tx.update(storeRef, {
        subscriptionPlanId: nextPlanId,
        snapshotLimits: nextSnapshot,
        searchBoostWeight: nextSnapshot.searchBoostWeight,
        updatedAt: nowIso,
      });

      if (!existingLedgerSnap.exists) {
        tx.set(ledgerRef, {
          id: ledgerRef.id,
          entryType: 'SELLER_PLAN_PAYMENT',
          paymentId,
          storeId,
          cityId,
          utr,
          purpose: 'PLAN',
          planId: nextPlanId,
          planDurationDays: durationDays,
          expiresAtAfter: nextPlanExpiresAt,
          commissionDue: 0,
          platformDeliveryDue: 0,
          totalAddedDues: 0,
          amountPaidInr: amount,
          approvedBy: params.actorUid,
          createdAt: nowIso,
        });
      }
    }

    tx.set(adminDb.collection('admin_audit_logs').doc(), {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      actorSubRole: params.actorSubRole,
      module: 'payments',
      action: 'SELLER_PAYMENT_APPROVED',
      targetId: paymentId,
      storeId,
      purpose,
      amount,
      utr,
      ...(nextDuesBalance !== undefined ? { nextDuesBalance, autoUnpaused } : {}),
      ...(nextPlanExpiresAt ? { nextPlanExpiresAt } : {}),
      createdAt: nowIso,
    });

    return {
      idempotent: false,
      payment: serializeSellerPaymentDoc(paymentSnap.id, {
        ...pData,
        status: 'APPROVED',
        reviewedAt: reviewedTs,
        reviewedBy: params.actorUid,
      }),
      storeId,
      ownerUid,
      cityId,
      storeTouched: true,
      nextDuesBalance,
      autoUnpaused,
      nextPlanExpiresAt,
    };
  });

  if (!txResult.idempotent && txResult.ownerUid) {
    const p = txResult.payment;
    if (params.action === 'APPROVE') {
      const msg =
        p.purpose === 'DUES'
          ? `Your ₹${p.amount} dues payment (UTR ${p.utr}) was approved. Current dues balance: ₹${txResult.nextDuesBalance ?? 0}.${txResult.autoUnpaused ? ' Your storefront is now active again.' : ''}`
          : `Your ₹${p.amount} plan payment (UTR ${p.utr}) was approved. Subscription extended until ${txResult.nextPlanExpiresAt ? new Date(txResult.nextPlanExpiresAt).toLocaleDateString('en-IN') : 'updated date'}.`;
      await dispatchPersonalizedNotification({
        uid: txResult.ownerUid,
        category: 'payment_settlement',
        title: 'Payment Approved',
        message: msg,
        critical: true,
        referenceId: paymentId,
        actionHref: '/en/vendor/dashboard?tab=plan',
        dedupeKey: `seller_payment_approved_${paymentId}`,
      }).catch(() => undefined);
    } else {
      await dispatchPersonalizedNotification({
        uid: txResult.ownerUid,
        category: 'payment_settlement',
        title: 'Payment Submission Rejected',
        message: `Your ₹${p.amount} payment (UTR ${p.utr}) was rejected: ${cleanRejectReason}. Please re-check your UTR and resubmit.`,
        critical: true,
        referenceId: paymentId,
        actionHref: '/en/vendor/dashboard?tab=plan',
        dedupeKey: `seller_payment_rejected_${paymentId}`,
      }).catch(() => undefined);
    }
  }

  if (!txResult.idempotent) {
    const tags: string[] = [CACHE_TAGS.ADMIN_OVERVIEW];
    if (txResult.storeTouched && txResult.storeId) {
      tags.push(
        storeTag(txResult.storeId),
        cityCatalogTag(txResult.cityId),
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.STORES,
        CACHE_TAGS.PLANS
      );
      await markCityCatalogSummaryDirty(txResult.cityId).catch(() => undefined);
    }
    revalidateCacheTags(tags);
  }

  return {
    ok: true,
    idempotent: txResult.idempotent,
    payment: txResult.payment,
    ...(txResult.nextDuesBalance !== undefined
      ? { nextDuesBalance: txResult.nextDuesBalance, autoUnpaused: txResult.autoUnpaused }
      : {}),
    ...(txResult.nextPlanExpiresAt ? { nextPlanExpiresAt: txResult.nextPlanExpiresAt } : {}),
  };
}
