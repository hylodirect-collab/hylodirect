import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  collectCursorBatches,
  getCachedAdminStoresSummary,
  getCachedCategories,
  getCachedCities,
  getCachedMasterItemCount,
} from '@/lib/cache/firestore-cache.server';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import { getPromoPermissions, resolveAdminSubRole } from '@/lib/auth/promo-rbac';
import { deriveStoreApprovalStatus, getPlatformSettings } from '@/lib/platform/settings.server';
import { hasActivePendingChanges } from '@/lib/store/pending-changes';
import { isActionablePendingOrder } from '@/lib/orders/order-queue';

const SALES_STATUSES = new Set([
  'ACCEPTED',
  'PAID',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]);

const getCachedOverviewBase = unstable_cache(
  async (range: string, cityFilter: string, includeOffers: boolean) => {
    const nowMs = Date.now();
    const cutoffMs =
      range === '7d'
        ? nowMs - 7 * 86400000
        : range === '90d'
          ? nowMs - 90 * 86400000
          : range === 'all'
            ? 0
            : nowMs - 30 * 86400000;

    const [
      cities,
      storesSummary,
      masterItemsCount,
      categories,
      plansAgg,
      usersCountAgg,
      customersAgg,
      vendorsAgg,
      flaggedAgg,
      activeStoreItemsAgg,
      pendingStoreItemsAgg,
      pendingSkuAgg,
      pendingBannersAgg,
      pendingBundlesAgg,
      pendingOrdersAgg,
      recentSkuSnaps,
      recentOrdersSnap,
      reviewsCountAgg,
      settings,
      offersSnap,
      pendingSellerPaymentsAgg,
    ] = await Promise.all([
      getCachedCities(),
      getCachedAdminStoresSummary(),
      getCachedMasterItemCount(),
      getCachedCategories(false),
      adminDb.collection('subscription_plans').count().get(),
      adminDb.collection('users').count().get(),
      adminDb.collection('users').where('role', '==', 'customer').count().get(),
      adminDb.collection('users').where('role', '==', 'vendor').count().get(),
      adminDb.collection('users').where('isFlagged', '==', true).count().get(),
      adminDb
        .collection('store_items')
        .where('isAvailable', '==', true)
        .count()
        .get(),
      adminDb
        .collection('store_items')
        .where('status', '==', 'PENDING_APPROVAL')
        .count()
        .get(),
      adminDb
        .collection('seller_sku_submissions')
        .where('status', '==', 'PENDING_REVIEW')
        .count()
        .get(),
      adminDb
        .collection('seller_banners')
        .where('status', '==', 'PENDING_REVIEW')
        .count()
        .get(),
      adminDb
        .collection('store_bundles')
        .where('status', '==', 'PENDING_APPROVAL')
        .count()
        .get(),
      adminDb
        .collection('orders')
        .where('status', '==', 'PENDING_ACCEPTANCE')
        .limit(50)
        .get(),
      adminDb.collection('seller_sku_submissions').limit(20).get(),
      collectCursorBatches(
        cityFilter !== 'all'
          ? adminDb.collection('orders').where('cityId', '==', cityFilter)
          : adminDb.collection('orders'),
        { batchSize: 50, maxDocs: 150 }
      ),
      adminDb.collection('product_reviews').where('status', '==', 'pending').count().get(),
      getPlatformSettings(),
      includeOffers ? adminDb.collection('promotional_offers').limit(50).get() : Promise.resolve(null),
      adminDb.collection('seller_payments').where('status', '==', 'PENDING').count().get(),
    ]);

    const filteredStores = storesSummary.stores.filter((s) => {
      const rec = s as { cityId?: unknown; isDeleted?: unknown };
      if (rec.isDeleted === true) return false;
      return cityFilter === 'all' || String(rec.cityId || '') === cityFilter;
    });
    let pendingStores = 0;
    let pendingStoreChangesCount = 0;
    let approvedStores = 0;
    let rejectedStores = 0;
    let suspendedStores = 0;
    let onboardingStores = 0;
    const pendingNewStoresSummary: Array<{ id: string; nameEn: string; approvalStatus: string; at: string }> = [];
    const pendingChangeStoresSummary: Array<{ id: string; nameEn: string; changeCount: number; at: string }> = [];
    const recentActivities: Array<{ id: string; kind: string; title: string; subtitle: string; at: string }> = [];

    for (const s of filteredStores) {
      const rec = s as Record<string, unknown>;
      const st = deriveStoreApprovalStatus(rec);
      const hasPendingEdits = hasActivePendingChanges(rec);
      const storeNameEn = String((rec.name as { en?: string } | undefined)?.en || s.id);
      if (st === 'SUBMITTED' || st === 'UNDER_REVIEW' || st === 'CHANGES_REQUESTED') pendingStores++;
      else if (st === 'APPROVED') approvedStores++;
      else if (st === 'REJECTED') rejectedStores++;
      else if (st === 'SUSPENDED') suspendedStores++;
      else if (st === 'DRAFT' || st === 'ONBOARDING_IN_PROGRESS' || st === 'READY_FOR_SUBMISSION') {
        onboardingStores++;
      }

      if (st === 'SUBMITTED' || st === 'UNDER_REVIEW') {
        pendingNewStoresSummary.push({
          id: s.id,
          nameEn: storeNameEn,
          approvalStatus: st,
          at: String(rec.submittedAt || rec.updatedAt || rec.createdAt || ''),
        });
      }

      if (hasPendingEdits) {
        pendingStoreChangesCount++;
        const meta = rec.pendingChangesMeta as { changeCount?: number; submittedAt?: string } | undefined;
        pendingChangeStoresSummary.push({
          id: s.id,
          nameEn: storeNameEn,
          changeCount: Number(meta?.changeCount || 1),
          at: String(meta?.submittedAt || rec.updatedAt || ''),
        });
      }

      recentActivities.push({
        id: `store_${s.id}`,
        kind: 'store',
        title: `${storeNameEn} • ${
          hasPendingEdits ? 'Pending Change Request' : st.replace(/_/g, ' ')
        }`,
        subtitle: rec.cityId ? String(rec.cityId).replace(/_/g, ' ') : 'Store update',
        at: String(
          (hasPendingEdits
            ? (rec.pendingChangesMeta as { submittedAt?: string } | undefined)?.submittedAt
            : null) ||
            rec.updatedAt ||
            rec.createdAt ||
            ''
        ),
      });
    }

    for (const sk of recentSkuSnaps.docs.slice(0, 10)) {
      recentActivities.push({
        id: `sku_${sk.id}`,
        kind: 'sku',
        title: `SKU Review: ${String(sk.get('name')?.en || sk.id)}`,
        subtitle: `${String(sk.get('storeName') || '')} • ${String(sk.get('status') || '')}`,
        at: String(sk.get('updatedAt') || sk.get('createdAt') || ''),
      });
    }

    let totalOrdersInRange = 0;
    let totalRevenueInr = 0;
    const dailyMap = new Map<string, { date: string; orders: number; revenue: number }>();

    for (const orderDoc of recentOrdersSnap) {
      const createdAt = String(orderDoc.get('createdAt') || '');
      const ts = Date.parse(createdAt);
      if (cutoffMs > 0 && !Number.isNaN(ts) && ts < cutoffMs) continue;

      totalOrdersInRange++;
      const status = String(orderDoc.get('status') || '');
      const payable = SALES_STATUSES.has(status) ? Number(orderDoc.get('grandTotal') || 0) : 0;
      totalRevenueInr += payable;

      const dayKey = createdAt.slice(0, 10);
      if (dayKey) {
        const entry = dailyMap.get(dayKey) || { date: dayKey, orders: 0, revenue: 0 };
        entry.orders++;
        entry.revenue += payable;
        dailyMap.set(dayKey, entry);
      }
    }

    const chartSeries = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);

    const hasMaster = masterItemsCount > 0;
    const totalCustomers = Number(customersAgg.data().count || 0) || Number(usersCountAgg.data().count || 0);
    const liveVendors = Number(vendorsAgg.data().count || 0);
    const totalOffers = offersSnap?.size ?? 0;
    const offerDocs =
      offersSnap?.docs.filter(
        (d) => d.get('isDeleted') !== true && String(d.get('status') || '') !== 'archived'
      ) ?? [];
    const deriveOfferWindowStatus = (offer: FirebaseFirestore.QueryDocumentSnapshot): string => {
      const raw = String(offer.get('status') || '');
      if (raw !== 'live' && raw !== 'scheduled') return raw;
      const sched = offer.get('schedule') as { startAt?: string; endAt?: string } | undefined;
      const startMs = sched?.startAt ? Date.parse(sched.startAt) : NaN;
      const endMs = sched?.endAt ? Date.parse(sched.endAt) : NaN;
      if (Number.isFinite(endMs) && endMs < nowMs) return 'expired';
      if (Number.isFinite(startMs) && startMs > nowMs) return 'scheduled';
      return 'live';
    };
    const liveOffersList = offerDocs.filter((offer) => deriveOfferWindowStatus(offer) === 'live');
    const liveOffers = liveOffersList.length;
    const scheduledOffers = offerDocs.filter(
      (offer) => deriveOfferWindowStatus(offer) === 'scheduled'
    ).length;
    const pausedOrDraftOffers = offerDocs.filter((offer) => {
      const st = deriveOfferWindowStatus(offer);
      return st === 'paused' || st === 'draft' || st === 'pending_approval';
    }).length;
    const topOfferDoc = [...offerDocs]
      .filter((d) => {
        const st = deriveOfferWindowStatus(d);
        return st === 'live' || st === 'scheduled';
      })
      .sort((a, b) => {
        const aLive = deriveOfferWindowStatus(a) === 'live' ? 1 : 0;
        const bLive = deriveOfferWindowStatus(b) === 'live' ? 1 : 0;
        if (aLive !== bLive) return bLive - aLive;
        return Number(b.get('priority') || 0) - Number(a.get('priority') || 0);
      })[0];
    const topCampaignSummary = topOfferDoc
      ? {
          id: topOfferDoc.id,
          name: String(topOfferDoc.get('campaignName') || topOfferDoc.id),
          title: String(
            (topOfferDoc.get('copy') as { title?: { en?: string } } | undefined)?.title?.en ||
              topOfferDoc.get('campaignName') ||
              topOfferDoc.id
          ),
          status: String(topOfferDoc.get('status') || 'live'),
          priority: Number(topOfferDoc.get('priority') || 0),
          audience: String(topOfferDoc.get('audience') || 'customer'),
        }
      : null;

    return {
      metrics: {
        totalCities: cities.length,
        activeCities: cities.filter((city) => Boolean(city.isActive)).length,
        seededCities: cities.filter(
          (city) => Boolean(city.isSeeded) || (city.id === 'shiggaon' && hasMaster)
        ).length,
        totalStores: filteredStores.length,
        pendingStores,
        pendingStoreChangesCount,
        pendingNewStoresSummary: pendingNewStoresSummary
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 5),
        pendingChangeStoresSummary: pendingChangeStoresSummary
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 5),
        approvedStores,
        rejectedStores,
        suspendedStores,
        onboardingStores,
        vendorAccountsCount: liveVendors,
        totalCustomers,
        totalSOs: cityFilter === 'all' ? liveVendors : filteredStores.length,
        flaggedUsers: Number(flaggedAgg.data().count || 0),
        masterItemsCount,
        activeStoreProducts: Number(activeStoreItemsAgg.data().count || 0),
        productsPendingApproval: Number(pendingStoreItemsAgg.data().count || 0),
        pendingSkuSync: Number(pendingSkuAgg.data().count || 0),
        pendingBannersCount: Number(pendingBannersAgg.data().count || 0),
        pendingBundlesCount: Number(pendingBundlesAgg.data().count || 0),
        pendingOrdersCount: pendingOrdersAgg.docs.filter((doc) => {
          const data = doc.data();
          if (cityFilter !== 'all' && String(data.cityId || '') !== cityFilter) return false;
          return isActionablePendingOrder({ id: doc.id, ...data }, nowMs);
        }).length,
        pendingReviewsCount: Number(reviewsCountAgg.data().count || 0),
        pendingSellerPaymentsCount: Number(pendingSellerPaymentsAgg.data().count || 0),
        categoriesCount: categories.length,
        plansCount: Number(plansAgg.data().count || 0),
        totalOffers,
        liveOffers,
        scheduledOffers,
        pausedOrDraftOffers,
        topCampaignSummary,
        totalOrdersInRange,
        totalRevenueInr: Math.round(totalRevenueInr),
        minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
      },
      chartSeries,
      recentActivities: recentActivities
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 12),
    };
  },
  ['hylo-cached-admin-overview-v1'],
  {
    tags: [
      CACHE_TAGS.ADMIN_OVERVIEW,
      CACHE_TAGS.STORES,
      CACHE_TAGS.CATEGORIES,
      CACHE_TAGS.MASTER_ITEMS,
      CACHE_TAGS.STORE_ITEMS,
    ],
    revalidate: 120,
  }
);

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const range = req.nextUrl.searchParams.get('range') || '30d';
    const cityFilter = req.nextUrl.searchParams.get('cityId') || 'all';
    const caller = await getCallerAdminPermissions(identity);
    const canViewOffers = getPromoPermissions(caller.subRole).canViewOffers;

    const payload = await getCachedOverviewBase(range, cityFilter, canViewOffers);
    // Compute live unexpired pending-acceptance count outside the 120s cache
    // so SLA-expired or recently cancelled orders never linger on the dashboard or badge.
    const livePendingSnap = await adminDb
      .collection('orders')
      .where('status', '==', 'PENDING_ACCEPTANCE')
      .limit(50)
      .get();
    const liveNowMs = Date.now();
    const livePendingOrdersCount = livePendingSnap.docs.filter((doc) => {
      const data = doc.data();
      if (cityFilter !== 'all' && String(data.cityId || '') !== cityFilter) return false;
      return isActionablePendingOrder({ id: doc.id, ...data }, liveNowMs);
    }).length;

    return NextResponse.json({
      ...payload,
      metrics: {
        ...payload.metrics,
        pendingOrdersCount: livePendingOrdersCount,
      },
      callerSubRole: caller.subRole,
      callerPermissions: caller.permissions,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/overview] Failed to load metrics:', error);
    return NextResponse.json({ error: 'Could not load admin overview.' }, { status: 500 });
  }
}
