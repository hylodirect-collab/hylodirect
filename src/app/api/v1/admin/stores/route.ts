import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity, revokeUserSessions } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  clampPageSize,
  getCachedAdminStoresSummary,
  queryCollectionCursorPage,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { normalizeKarnatakaTown } from '@/lib/towns/karnataka';
import { evaluateTownApprovalTransition, type TownClockState } from '@/lib/towns/launch-promo';
import { TOWNS_COLLECTION } from '@/lib/towns/towns.server';
import {
  bumpPublicConfigVersion,
  deriveStoreApprovalStatus,
  getPlatformSettings,
  pushUserNotification,
} from '@/lib/platform/settings.server';
import {
  markCityCatalogSummaryDirty,
  syncStoreProductStats,
} from '@/lib/cache/catalog-summaries.server';
import {
  applyReferralAttributionWritesInTransaction,
  finalizeReferralAttributionSideEffects,
  getCachedReferralConfig,
  prepareReferralAttributionReadsInTransaction,
} from '@/lib/platform/referrals.server';
import { sanitizeSafeText } from '@/lib/store/theme-guardrails';
import { hasActivePendingChanges } from '@/lib/store/pending-changes';
import { STORE_VERTICALS } from '@/lib/store/verticals';
import type { StoreApprovalStatus } from '@/types/platform';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canApproveStores',
      'Only Store Ops Admin, Approver, or Super Admin can view store approval records.'
    );

    const storeIdParam = req.nextUrl.searchParams.get('storeId')?.trim() || '';
    const itemCursor = req.nextUrl.searchParams.get('itemCursor')?.trim() || null;
    const itemLimit = clampPageSize(req.nextUrl.searchParams.get('limit'), 50, 20, 50);

    if (storeIdParam && !storeIdParam.includes('/')) {
      const [storeSnap, itemsPage, settings] = await Promise.all([
        adminDb.collection('stores').doc(storeIdParam).get(),
        queryCollectionCursorPage<Record<string, unknown> & { id: string }>({
          collectionName: 'store_items',
          baseQuery: adminDb.collection('store_items').where('storeId', '==', storeIdParam),
          pageSize: itemLimit,
          cursor: itemCursor,
        }),
        getPlatformSettings(),
      ]);

      if (!storeSnap.exists) {
        return NextResponse.json({ stores: [], minProductsBeforeSubmission: settings.minProductsBeforeSubmission });
      }
      const data = storeSnap.data()!;
      const ownerUid = String(data.ownerUid || storeSnap.id);
      const ownerSnap = ownerUid && !ownerUid.includes('/') ? await adminDb.collection('users').doc(ownerUid).get() : null;
      const approvalStatus = deriveStoreApprovalStatus(data);
      const activeItems = itemsPage.items.filter((i) => i.isDeleted !== true);
      const stats = activeItems.reduce(
        (acc, it) => {
          acc.total++;
          const st = String(it.status || 'APPROVED');
          if (st === 'PENDING_APPROVAL') acc.pending++;
          else if (st === 'REJECTED' || st === 'CHANGES_REQUESTED') acc.rejected++;
          else if (st === 'APPROVED') acc.approved++;
          if (it.isSellerCreated) acc.customSkus++;
          return acc;
        },
        { total: 0, pending: 0, approved: 0, rejected: 0, customSkus: 0 }
      );

      return NextResponse.json({
        stores: [
          {
            id: storeSnap.id,
            ...data,
            approvalStatus,
            ownerName: String(ownerSnap?.get('displayName') || ownerSnap?.get('name') || data.ownerName || ''),
            ownerEmail: String(data.ownerEmail || ownerSnap?.get('email') || ''),
            productStats: stats,
            storeItems: activeItems,
            nextItemCursor: itemsPage.nextCursor,
            hasMoreItems: itemsPage.hasMore,
          },
        ],
        minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
      });
    }

    const summary = await getCachedAdminStoresSummary();
    const stores = [...summary.stores].sort((a, b) => {
      const rank = (row: (typeof summary.stores)[number]) => {
        const s = row.approvalStatus;
        if (s === 'SUBMITTED') return 0;
        if (s === 'UNDER_REVIEW') return 1;
        if (hasActivePendingChanges(row as Record<string, unknown>)) return 2;
        if (s === 'CHANGES_REQUESTED') return 3;
        return 4;
      };
      return rank(a) - rank(b);
    });

    return NextResponse.json({
      stores,
      minProductsBeforeSubmission: summary.minProductsBeforeSubmission,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/stores GET] error:', error);
    return NextResponse.json({ error: 'Could not load store applications.' }, { status: 500 });
  }
}

type StoreAction =
  | 'UNDER_REVIEW'
  | 'APPROVE'
  | 'REQUEST_CHANGES'
  | 'REJECT'
  | 'SUSPEND'
  | 'REACTIVATE'
  | 'EDIT_STORE';

interface EditStorePayload {
  nameEn?: string;
  nameKn?: string;
  ownerEmail?: string;
  phone?: string;
  storeCategory?: string;
  addressLine?: string;
  pincodes?: string[];
  hasOwnDelivery?: boolean;
  deliveryFee?: number;
  freeDeliveryMinCart?: number;
  minOrderValue?: number;
  pickupPrepMinutes?: number;
  selfPickupEnabled?: boolean;
  upiId?: string;
  registrationType?: 'gst_registered' | 'non_gst';
  gstinMasked?: string;
  legalOrRegisteredName?: string;
  manualOverrideMode?: 'auto' | 'open' | 'closed';
  closedNote?: string;
}

const ACTION_TO_STATUS: Record<Exclude<StoreAction, 'EDIT_STORE'>, StoreApprovalStatus> = {
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVE: 'APPROVED',
  REQUEST_CHANGES: 'CHANGES_REQUESTED',
  REJECT: 'REJECTED',
  SUSPEND: 'SUSPENDED',
  REACTIVATE: 'APPROVED',
};

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canApproveStores',
      'Only Store Ops Admin, Approver, or Super Admin can approve or update stores.'
    );

    const body = (await req.json()) as {
      storeIds?: string[];
      storeId?: string;
      action?: StoreAction;
      feedback?: string;
      internalNote?: string;
      approvePendingProducts?: boolean;
      expectedUpdatedAt?: string;
      expectedStatus?: StoreApprovalStatus;
      editData?: EditStorePayload;
    };

    const action = body.action;
    if (action === 'EDIT_STORE') {
      const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
      if (!storeId || storeId.includes('/')) {
        return NextResponse.json({ error: 'Valid storeId is required.' }, { status: 400 });
      }
      const ed = body.editData || {};
      const nameEn = sanitizeSafeText(ed.nameEn, 80);
      if (!nameEn) {
        return NextResponse.json({ error: 'English store name is required.' }, { status: 400 });
      }
      const nameKn = sanitizeSafeText(ed.nameKn, 80) || nameEn;
      const phone = sanitizeSafeText(ed.phone, 24);
      const ownerEmail = sanitizeSafeText(ed.ownerEmail, 120);
      const upiId = sanitizeSafeText(ed.upiId, 80);
      if (upiId && !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(upiId)) {
        return NextResponse.json({ error: 'Enter a valid UPI ID (e.g. store@okaxis).' }, { status: 400 });
      }

      const rawVertical = typeof ed.storeCategory === 'string' ? ed.storeCategory.trim() : '';
      const validVertical = STORE_VERTICALS.some((v) => v.id === rawVertical && v.id !== 'all')
        ? rawVertical
        : sanitizeSafeText(rawVertical, 48);
      const addressLine = sanitizeSafeText(ed.addressLine, 180);
      const pincodes = Array.isArray(ed.pincodes)
        ? ed.pincodes
            .map((p) => sanitizeSafeText(p, 10))
            .filter((p) => /^\d{6}$/.test(p))
            .slice(0, 10)
        : undefined;

      const deliveryFee = Math.max(0, Math.min(500, Number(ed.deliveryFee ?? 0)));
      const freeDeliveryMinCart = Math.max(0, Math.min(10000, Number(ed.freeDeliveryMinCart ?? 0)));
      const minOrderValue = Math.max(0, Math.min(5000, Number(ed.minOrderValue ?? 0)));
      const pickupPrepMinutes = Math.max(5, Math.min(120, Math.round(Number(ed.pickupPrepMinutes ?? 15))));
      const closedNote = sanitizeSafeText(ed.closedNote, 120);
      const nowIso = new Date().toISOString();

      const storeRef = adminDb.collection('stores').doc(storeId);
      const txResult = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(storeRef);
        if (!snap.exists) return null;
        const current = snap.data()!;
        const cityId = String(current.cityId || 'shiggaon').trim().toLowerCase() || 'shiggaon';
        const overrideMode = ed.manualOverrideMode;
        const nextManualOverride =
          overrideMode === 'open' || overrideMode === 'closed'
            ? {
                mode: overrideMode,
                autoResumeNextOpen: overrideMode === 'closed',
                updatedAt: nowIso,
                reason: closedNote || `Set to ${overrideMode} by Admin`,
              }
            : overrideMode === 'auto'
              ? null
              : current.manualOverride ?? null;

        const currentPlace =
          current.place && typeof current.place === 'object'
            ? (current.place as Record<string, unknown>)
            : {};
        const currentKyc =
          current.kycSummary && typeof current.kycSummary === 'object'
            ? (current.kycSummary as Record<string, unknown>)
            : {};

        const patch: Record<string, unknown> = {
          name: { en: nameEn, kn: nameKn },
          ownerEmail,
          phone,
          upiId,
          storeCategory: validVertical,
          hasOwnDelivery:
            typeof ed.hasOwnDelivery === 'boolean' ? ed.hasOwnDelivery : Boolean(current.hasOwnDelivery),
          deliveryFee: Number.isFinite(deliveryFee) ? deliveryFee : Number(current.deliveryFee ?? 0),
          freeDeliveryMinCart: Number.isFinite(freeDeliveryMinCart)
            ? freeDeliveryMinCart
            : Number(current.freeDeliveryMinCart ?? 0),
          minOrderValue: Number.isFinite(minOrderValue)
            ? minOrderValue
            : Number(current.minOrderValue ?? 0),
          pickupPrepMinutes: Number.isFinite(pickupPrepMinutes)
            ? pickupPrepMinutes
            : Number(current.pickupPrepMinutes ?? 15),
          selfPickupEnabled:
            typeof ed.selfPickupEnabled === 'boolean'
              ? ed.selfPickupEnabled
              : current.selfPickupEnabled !== false,
          place: {
            ...currentPlace,
            addressLine,
          },
          manualOverride: nextManualOverride,
          closedNote,
          ...(overrideMode === 'open'
            ? { isOpen: true }
            : overrideMode === 'closed'
              ? { isOpen: false }
              : {}),
          kycSummary: {
            ...currentKyc,
            ...(ed.registrationType ? { registrationType: ed.registrationType } : {}),
            ...(typeof ed.gstinMasked === 'string'
              ? { gstinMasked: sanitizeSafeText(ed.gstinMasked, 24) }
              : {}),
            ...(typeof ed.legalOrRegisteredName === 'string'
              ? { legalOrRegisteredName: sanitizeSafeText(ed.legalOrRegisteredName, 100) }
              : {}),
          },
          updatedAt: nowIso,
        };
        if (pincodes && pincodes.length > 0) {
          patch.pincodes = pincodes;
        }

        tx.set(storeRef, patch, { merge: true });

        tx.set(adminDb.collection('admin_audit_logs').doc(), {
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          module: 'store_management',
          action: 'EDIT_STORE',
          targetId: storeId,
          updatedFields: Object.keys(patch),
          createdAt: nowIso,
        });
        return { cityId, nameEn };
      });

      if (!txResult) {
        return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
      }

      await bumpPublicConfigVersion('admin_edit_store', identity.email || '');
      revalidateCacheTags([
        CACHE_TAGS.STORES,
        CACHE_TAGS.STORE_ITEMS,
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.ADMIN_OVERVIEW,
        storeTag(storeId),
        cityCatalogTag(txResult.cityId),
      ]);
      try {
        revalidatePath('/en', 'layout');
        revalidatePath('/kn', 'layout');
        revalidatePath(`/en/store/${storeId}`);
        revalidatePath(`/kn/store/${storeId}`);
        revalidatePath(`/api/v1/catalog/${txResult.cityId}`);
        revalidatePath(`/api/v1/stores/${storeId}`);
      } catch {
        // ignore outside request cache context
      }

      return NextResponse.json({
        ok: true,
        storeId,
        action: 'EDIT_STORE',
        nameEn: txResult.nameEn,
      });
    }

    if (!action || !(action in ACTION_TO_STATUS)) {
      return NextResponse.json({ error: 'Provide a valid store review action.' }, { status: 400 });
    }

    const targets = Array.isArray(body.storeIds)
      ? body.storeIds.filter((x): x is string => typeof x === 'string' && Boolean(x) && !x.includes('/'))
      : typeof body.storeId === 'string' && body.storeId && !body.storeId.includes('/')
        ? [body.storeId]
        : [];

    if (targets.length === 0 || targets.length > 50) {
      return NextResponse.json({ error: 'Provide between 1 and 50 stores.' }, { status: 400 });
    }

    const feedback = typeof body.feedback === 'string' ? body.feedback.trim().slice(0, 500) : '';
    const internalNote =
      typeof body.internalNote === 'string' ? body.internalNote.trim().slice(0, 500) : '';

    const [settings, referralConfig, globalConfig] = await Promise.all([
      getPlatformSettings(),
      action === 'APPROVE' ? getCachedReferralConfig() : Promise.resolve(null),
      action === 'APPROVE' ? getGlobalConfig() : Promise.resolve(null),
    ]);
    const targetStatus = ACTION_TO_STATUS[action as Exclude<StoreAction, 'EDIT_STORE'>];
    const nowIso = new Date().toISOString();
    const touchedCities = new Set<string>();
    const expectedUpdatedAt =
      targets.length === 1 && typeof body.expectedUpdatedAt === 'string'
        ? body.expectedUpdatedAt.trim()
        : '';
    const expectedStatus =
      targets.length === 1 && typeof body.expectedStatus === 'string'
        ? body.expectedStatus
        : '';
    let updatedCount = 0;
    let skippedAlreadyTarget = 0;

    for (const storeId of targets) {
      const storeRef = adminDb.collection('stores').doc(storeId);
      const txResult = await adminDb.runTransaction(async (tx) => {
        const storeSnap = await tx.get(storeRef);
        if (!storeSnap.exists) return { found: false as const };
        const store = storeSnap.data()!;
        const currentStatus = deriveStoreApprovalStatus(store);
        const currentUpdatedAt = String(store.updatedAt || '');
        const pendingChanges =
          store.pendingChanges && typeof store.pendingChanges === 'object'
            ? (store.pendingChanges as Record<string, unknown>)
            : null;
        const hasPendingChanges = hasActivePendingChanges(store) && Boolean(pendingChanges);

        if (expectedUpdatedAt && currentUpdatedAt && currentUpdatedAt !== expectedUpdatedAt) {
          throw new ApiAuthenticationError(
            `Store "${String(store.name?.en || storeId)}" was already updated to ${currentStatus.replace(/_/g, ' ')} by ${String(store.reviewedByEmail || 'another admin')}. Refreshing queue.`,
            409,
            'CONFLICT_STORE_ALREADY_UPDATED'
          );
        }
        if (expectedStatus && currentStatus !== expectedStatus) {
          throw new ApiAuthenticationError(
            `Store "${String(store.name?.en || storeId)}" is now ${currentStatus.replace(/_/g, ' ')} (no longer ${expectedStatus.replace(/_/g, ' ')}).`,
            409,
            'CONFLICT_STORE_ALREADY_UPDATED'
          );
        }
        if (!hasPendingChanges && (action === 'REQUEST_CHANGES' || action === 'REJECT') && !feedback) {
          throw new ApiAuthenticationError(
            'Please include feedback explaining what the seller needs to update.',
            400,
            'FEEDBACK_REQUIRED'
          );
        }
        if (currentStatus === targetStatus && !feedback && !internalNote && !hasPendingChanges) {
          return { found: true as const, skipped: true as const };
        }

        const ownerUid = String(store.ownerUid || storeId);
        const oldCityId = String(store.cityId || 'shiggaon');
        const history = Array.isArray(store.approvalHistory) ? store.approvalHistory : [];
        const nextVersion = Number(store.storeVersion || 0) + 1;

        const onboardingRef = adminDb.collection('seller_onboarding').doc(ownerUid);
        const onboardingSnap = await tx.get(onboardingRef);

        const itemDocs =
          (action === 'APPROVE' || action === 'REACTIVATE') && body.approvePendingProducts !== false
            ? await tx.get(
                adminDb
                  .collection('store_items')
                  .where('storeId', '==', storeId)
                  .where('status', 'in', ['PENDING_APPROVAL', 'DRAFT'])
                  .limit(50)
              )
            : null;

        const preparedReferral =
          action === 'APPROVE' && store.isApproved !== true && referralConfig
            ? await prepareReferralAttributionReadsInTransaction(tx, {
                referredUid: ownerUid,
                event: 'STORE_APPROVED',
                config: referralConfig,
              })
            : null;

        // Read towns/{townId} before any writes for atomic town clock + first-N promo slot grant.
        const shouldEvalTownPromo =
          action === 'APPROVE' &&
          Boolean(globalConfig) &&
          store.isApproved !== true;
        const rawTargetCityId =
          pendingChanges && typeof pendingChanges.cityId === 'string' && pendingChanges.cityId.trim()
            ? pendingChanges.cityId.trim()
            : oldCityId;
        const normTown = normalizeKarnatakaTown({
          townId: rawTargetCityId,
          townName: rawTargetCityId,
        });
        const promoTownId = normTown.townId || rawTargetCityId.toLowerCase();
        const townRef = shouldEvalTownPromo
          ? adminDb.collection(TOWNS_COLLECTION).doc(promoTownId)
          : null;
        const townSnap = townRef ? await tx.get(townRef) : null;
        const townTransition =
          shouldEvalTownPromo && globalConfig && townRef
            ? evaluateTownApprovalTransition({
                town: (() => {
                  const td = townSnap && townSnap.exists ? townSnap.data() || {} : {};
                  return {
                    townId: promoTownId,
                    name: typeof td.name === 'string' && td.name ? td.name : normTown.name,
                    district: typeof td.district === 'string' ? td.district : normTown.district,
                    state: 'Karnataka',
                    status: td.status === 'live' ? 'live' : 'open_for_sellers',
                    launchedAt: typeof td.launchedAt === 'string' ? td.launchedAt : null,
                    activeStoreCount: Math.max(0, Math.floor(Number(td.activeStoreCount) || 0)),
                    promoSlotsClaimed: Math.max(0, Math.floor(Number(td.promoSlotsClaimed) || 0)),
                    launchPromoOverride:
                      td.launchPromoOverride && typeof td.launchPromoOverride === 'object'
                        ? (td.launchPromoOverride as TownClockState['launchPromoOverride'])
                        : null,
                  };
                })(),
                storeAlreadyApproved: store.isApproved === true,
                storeAlreadyGranted: Boolean(store.launchPromoGranted),
                promoDefault: globalConfig.launch.townPromoDefault,
                minSellersToStartTownClock: globalConfig.launch.minSellersToStartTownClock,
                nowIso,
              })
            : null;

        let appliedPendingChanges = false;
        let rejectedPendingChanges = false;
        let nextCityId = oldCityId;
        let effectiveStoreName = String(store.name?.en || storeId);

        if (action === 'APPROVE' && hasPendingChanges && pendingChanges) {
          appliedPendingChanges = true;
          const appliedChanges: Record<string, unknown> = { ...pendingChanges };
          if (appliedChanges.name && typeof appliedChanges.name === 'object') {
            const mergedName = {
              ...(store.name && typeof store.name === 'object' ? (store.name as Record<string, unknown>) : {}),
              ...(appliedChanges.name as Record<string, unknown>),
            };
            appliedChanges.name = mergedName;
            if (typeof mergedName.en === 'string' && mergedName.en.trim()) {
              effectiveStoreName = mergedName.en.trim();
            }
          }
          if (appliedChanges.place && typeof appliedChanges.place === 'object') {
            appliedChanges.place = {
              ...(store.place && typeof store.place === 'object' ? (store.place as Record<string, unknown>) : {}),
              ...(appliedChanges.place as Record<string, unknown>),
            };
          }
          if (appliedChanges.bankDetails && typeof appliedChanges.bankDetails === 'object') {
            appliedChanges.bankDetails = {
              ...(store.bankDetails && typeof store.bankDetails === 'object'
                ? (store.bankDetails as Record<string, unknown>)
                : {}),
              ...(appliedChanges.bankDetails as Record<string, unknown>),
            };
          }
          if (typeof appliedChanges.cityId === 'string' && appliedChanges.cityId.trim()) {
            nextCityId = appliedChanges.cityId.trim();
          }
          // Keep store.theme & accentHex in sync if seller updated theme, logoUrl, or bannerUrl
          const existingTheme =
            store.theme && typeof store.theme === 'object'
              ? ({ ...(store.theme as Record<string, unknown>) } as Record<string, unknown>)
              : {};
          const pendingTheme =
            appliedChanges.theme && typeof appliedChanges.theme === 'object'
              ? (appliedChanges.theme as Record<string, unknown>)
              : null;
          if (pendingTheme || 'logoUrl' in appliedChanges || 'bannerUrl' in appliedChanges) {
            const mergedTheme: Record<string, unknown> = {
              ...existingTheme,
              ...(pendingTheme || {}),
              status: 'APPROVED',
              updatedAt: nowIso,
            };
            if ('logoUrl' in appliedChanges && typeof appliedChanges.logoUrl === 'string') {
              mergedTheme.logoUrl = appliedChanges.logoUrl;
            }
            if ('bannerUrl' in appliedChanges && typeof appliedChanges.bannerUrl === 'string') {
              mergedTheme.coverBannerUrl = appliedChanges.bannerUrl;
            }
            appliedChanges.theme = mergedTheme;
            if (typeof mergedTheme.accentHex === 'string' && mergedTheme.accentHex) {
              appliedChanges.accentHex = mergedTheme.accentHex;
            }
          }

          const historyEntry = {
            status: 'APPROVED' as StoreApprovalStatus,
            actorUid: identity.uid,
            actorEmail: identity.email || '',
            note: feedback || `Approved ${Object.keys(pendingChanges).length} pending store change(s)`,
            ...(internalNote ? { internalNote } : {}),
            at: nowIso,
          };

          tx.update(storeRef, {
            ...appliedChanges,
            approvalStatus: 'APPROVED',
            isApproved: true,
            isActive: true,
            isPausedForDues: false,
            pendingChanges: null,
            pendingChangesMeta: null,
            hasPendingChanges: false,
            storeVersion: nextVersion,
            approvedAt: nowIso,
            reviewedAt: nowIso,
            reviewedByEmail: identity.email || '',
            adminFeedback: '',
            ...(internalNote ? { internalReviewNotes: internalNote } : {}),
            approvalHistory: [...history, historyEntry],
            updatedAt: nowIso,
          });
        } else if (hasPendingChanges && (action === 'REQUEST_CHANGES' || action === 'REJECT')) {
          rejectedPendingChanges = true;
          const noteForSeller =
            feedback || internalNote || 'Please review and update your requested store changes before resubmitting.';
          const historyEntry = {
            status: currentStatus === 'APPROVED' ? ('APPROVED' as StoreApprovalStatus) : targetStatus,
            actorUid: identity.uid,
            actorEmail: identity.email || '',
            note: noteForSeller,
            ...(internalNote ? { internalNote } : {}),
            at: nowIso,
          };
          tx.update(storeRef, {
            // Preserve live store fields & APPROVED status so live stores stay online
            ...(currentStatus === 'APPROVED'
              ? { approvalStatus: 'APPROVED', isApproved: true, isActive: true }
              : {}),
            pendingChangesMeta: {
              ...(store.pendingChangesMeta && typeof store.pendingChangesMeta === 'object'
                ? (store.pendingChangesMeta as Record<string, unknown>)
                : {}),
              status: 'changes_requested',
              adminNote: noteForSeller,
              reviewedAt: nowIso,
              reviewedByEmail: identity.email || '',
            },
            adminFeedback: noteForSeller,
            ...(internalNote ? { internalReviewNotes: internalNote } : {}),
            approvalHistory: [...history, historyEntry],
            updatedAt: nowIso,
          });
        } else {
          const historyEntry = {
            status: targetStatus,
            actorUid: identity.uid,
            actorEmail: identity.email || '',
            ...(feedback ? { note: feedback } : {}),
            ...(internalNote ? { internalNote } : {}),
            at: nowIso,
          };
          tx.update(storeRef, {
            approvalStatus: targetStatus,
            isApproved: targetStatus === 'APPROVED',
            isActive: targetStatus !== 'SUSPENDED' && targetStatus !== 'REJECTED',
            isPausedForDues: targetStatus === 'SUSPENDED',
            ...(targetStatus === 'APPROVED'
              ? {
                  approvedAt: nowIso,
                  pendingChanges: null,
                  pendingChangesMeta: null,
                  hasPendingChanges: false,
                  ...(townTransition?.storePromoPatch ? townTransition.storePromoPatch : {}),
                }
              : {}),
            storeVersion: nextVersion,
            reviewedAt: nowIso,
            reviewedByEmail: identity.email || '',
            ...(feedback
              ? { adminFeedback: feedback }
              : action === 'APPROVE' || action === 'REACTIVATE'
                ? { adminFeedback: '' }
                : {}),
            ...(internalNote ? { internalReviewNotes: internalNote } : {}),
            approvalHistory: [...history, historyEntry],
            updatedAt: nowIso,
          });
        }

        if (onboardingSnap.exists && !rejectedPendingChanges) {
          tx.update(onboardingRef, {
            status:
              targetStatus === 'APPROVED'
                ? 'VERIFIED'
                : targetStatus === 'CHANGES_REQUESTED' || targetStatus === 'REJECTED'
                  ? 'ACTION_REQUIRED'
                  : 'SUBMITTED',
            updatedAt: nowIso,
          });
        }

        if (itemDocs) {
          for (const itemDoc of itemDocs.docs) {
            const itemStatus = itemDoc.get('status');
            if (itemStatus === 'PENDING_APPROVAL' || itemStatus === 'DRAFT') {
              tx.update(itemDoc.ref, { status: 'APPROVED', updatedAt: nowIso });
            }
          }
        }

        if (preparedReferral) {
          applyReferralAttributionWritesInTransaction(tx, preparedReferral, {
            nowIso,
            storeId,
          });
        }

        if (townRef && townTransition) {
          const td = townSnap && townSnap.exists ? townSnap.data() || {} : {};
          tx.set(
            townRef,
            {
              name: typeof td.name === 'string' && td.name ? td.name : normTown.name || promoTownId,
              district: typeof td.district === 'string' ? td.district : normTown.district || '',
              state: 'Karnataka',
              ...townTransition.nextTownState,
              ...(townSnap && townSnap.exists ? {} : { interestCount: 0, createdAt: nowIso }),
            },
            { merge: true }
          );
        }

        tx.set(adminDb.collection('admin_audit_logs').doc(), {
          actorUid: identity.uid,
          actorEmail: identity.email || '',
          module: 'store_approvals',
          action: appliedPendingChanges
            ? 'APPROVE_PENDING_CHANGES'
            : rejectedPendingChanges
              ? 'REQUEST_CHANGES_PENDING'
              : action,
          targetId: storeId,
          targetStatus: rejectedPendingChanges && currentStatus === 'APPROVED' ? 'APPROVED' : targetStatus,
          ...(appliedPendingChanges && pendingChanges
            ? { appliedFields: Object.keys(pendingChanges).sort() }
            : {}),
          note: feedback || internalNote,
          createdAt: nowIso,
        });

        return {
          found: true as const,
          skipped: false as const,
          ownerUid,
          cityIds: Array.from(new Set([oldCityId, nextCityId].filter(Boolean))),
          storeName: effectiveStoreName,
          appliedPendingChanges,
          rejectedPendingChanges,
          preparedReferral,
        };
      });

      if (!txResult.found) continue;
      if (txResult.skipped) {
        skippedAlreadyTarget++;
        continue;
      }

      updatedCount++;
      for (const cid of txResult.cityIds) {
        touchedCities.add(cid);
      }

      const notifTitle = txResult.appliedPendingChanges
        ? 'Store changes approved'
        : txResult.rejectedPendingChanges
          ? 'Updates needed for your store changes'
          : targetStatus === 'APPROVED'
            ? settings.notificationTemplates.storeApprovedTitle
            : targetStatus === 'CHANGES_REQUESTED'
              ? settings.notificationTemplates.storeChangesTitle
              : `Store status updated: ${targetStatus.replace(/_/g, ' ')}`;

      const notifMessage = txResult.appliedPendingChanges
        ? 'Your store changes were approved and are now live.'
        : txResult.rejectedPendingChanges
          ? feedback ||
            `Admin requested updates to your pending changes for "${txResult.storeName}". Your live store remains online.`
          : feedback ||
            (targetStatus === 'APPROVED'
              ? `"${txResult.storeName}" is now approved and live for shoppers.`
              : `"${txResult.storeName}" status changed to ${targetStatus.replace(/_/g, ' ')}.`);

      await pushUserNotification({
        uid: txResult.ownerUid,
        title: notifTitle,
        message: notifMessage,
        category: 'store_approval',
        referenceId: storeId,
        actionHref: '/en/vendor/dashboard',
      });

      if (targetStatus === 'SUSPENDED' && !txResult.rejectedPendingChanges && txResult.ownerUid) {
        await revokeUserSessions(txResult.ownerUid);
      }

      if (txResult.preparedReferral) {
        await finalizeReferralAttributionSideEffects(txResult.preparedReferral);
      }
    }

    if (updatedCount > 0) {
      await bumpPublicConfigVersion('admin_store_approval', identity.email || '');
      await Promise.all([
        ...targets.slice(0, 15).map((sid) => syncStoreProductStats(sid)),
        ...Array.from(touchedCities).map((cid) => markCityCatalogSummaryDirty(cid)),
      ]);
    }

    revalidateCacheTags([
      CACHE_TAGS.STORES,
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
      ...targets.map(storeTag),
      ...Array.from(touchedCities).map(cityCatalogTag),
    ]);

    try {
      revalidatePath('/en', 'layout');
      revalidatePath('/kn', 'layout');
      revalidatePath('/en');
      revalidatePath('/kn');
      for (const storeId of targets) {
        revalidatePath(`/en/store/${storeId}`);
        revalidatePath(`/kn/store/${storeId}`);
        revalidatePath(`/api/v1/stores/${storeId}`);
      }
      for (const cityId of touchedCities) {
        revalidatePath(`/api/v1/catalog/${cityId}`);
      }
    } catch {
      // ignore outside request cache context
    }

    return NextResponse.json({
      ok: true,
      updatedCount,
      skippedAlreadyTarget,
      idempotent: updatedCount === 0 && skippedAlreadyTarget > 0,
      targetStatus,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/stores PATCH] error:', error);
    return NextResponse.json({ error: 'Could not update store approval status.' }, { status: 500 });
  }
}
