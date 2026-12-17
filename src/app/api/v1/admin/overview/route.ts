import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { getPromoPermissions, resolveAdminSubRole } from '@/lib/auth/promo-rbac';
import { deriveStoreApprovalStatus, getPlatformSettings } from '@/lib/platform/settings.server';

const SALES_STATUSES = new Set([
  'ACCEPTED',
  'PAID',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]);

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const range = req.nextUrl.searchParams.get('range') || '30d';
    const cityFilter = req.nextUrl.searchParams.get('cityId') || 'all';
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
      stores,
      users,
      masterItems,
      categories,
      plans,
      profile,
      storeItemsSnap,
      skuSubmissionsSnap,
      ordersSnap,
      reviewsSnap,
      settings,
    ] = await Promise.all([
      adminDb.collection('cities').get(),
      adminDb.collection('stores').get(),
      adminDb.collection('users').get(),
      adminDb.collection('master_items').get(),
      adminDb.collection('categories').get(),
      adminDb.collection('subscription_plans').get(),
      adminDb.collection('users').doc(identity.uid).get(),
      adminDb.collection('store_items').get(),
      adminDb.collection('seller_sku_submissions').get(),
      adminDb.collection('orders').limit(500).get(),
      adminDb.collection('product_reviews').where('status', '==', 'pending').get(),
      getPlatformSettings(),
    ]);

    const subRole = resolveAdminSubRole(
      'admin',
      typeof profile.get('adminRole') === 'string' ? profile.get('adminRole') : null
    );
    const canViewOffers = getPromoPermissions(subRole).canViewOffers;
    const offers = canViewOffers ? await adminDb.collection('promotional_offers').get() : null;

    const filteredStores = stores.docs.filter(
      (s) => cityFilter === 'all' || String(s.get('cityId') || '') === cityFilter
    );
    let pendingStores = 0;
    let approvedStores = 0;
    let rejectedStores = 0;
    let suspendedStores = 0;
    const recentActivities: Array<{ id: string; kind: string; title: string; subtitle: string; at: string }> = [];

    for (const s of filteredStores) {
      const st = deriveStoreApprovalStatus(s.data());
      if (st === 'SUBMITTED' || st === 'UNDER_REVIEW' || st === 'CHANGES_REQUESTED') pendingStores++;
      else if (st === 'APPROVED') approvedStores++;
      else if (st === 'REJECTED') rejectedStores++;
      else if (st === 'SUSPENDED') suspendedStores++;

      recentActivities.push({
        id: `store_${s.id}`,
        kind: 'store',
        title: `${String(s.get('name')?.en || s.id)} • ${st.replace(/_/g, ' ')}`,
        subtitle: String(s.get('ownerEmail') || s.get('cityId') || ''),
        at: String(s.get('updatedAt') || s.get('createdAt') || ''),
      });
    }

    const filteredStoreItems = storeItemsSnap.docs.filter(
      (d) => cityFilter === 'all' || String(d.get('cityId') || '') === cityFilter
    );
    const activeStoreProducts = filteredStoreItems.filter(
      (d) => d.get('isAvailable') !== false && (!d.get('status') || d.get('status') === 'APPROVED')
    ).length;
    const productsPendingApproval = filteredStoreItems.filter(
      (d) => d.get('status') === 'PENDING_APPROVAL'
    ).length;

    const pendingSkuSync = skuSubmissionsSnap.docs.filter(
      (d) => d.get('status') === 'PENDING_REVIEW'
    ).length;

    for (const sk of skuSubmissionsSnap.docs.slice(0, 10)) {
      recentActivities.push({
        id: `sku_${sk.id}`,
        kind: 'sku',
        title: `SKU Review: ${String(sk.get('name')?.en || sk.id)}`,
        subtitle: `${String(sk.get('storeName') || '')} • ${String(sk.get('status') || '')}`,
        at: String(sk.get('updatedAt') || sk.get('createdAt') || ''),
      });
    }

    // Real orders & GMV trend across requested date range
    let totalOrdersInRange = 0;
    let totalRevenueInr = 0;
    const dailyMap = new Map<string, { date: string; orders: number; revenue: number }>();

    for (const orderDoc of ordersSnap.docs) {
      if (cityFilter !== 'all' && String(orderDoc.get('cityId') || '') !== cityFilter) continue;
      const createdAt = String(orderDoc.get('createdAt') || '');
      const ts = Date.parse(createdAt);
      if (cutoffMs > 0 && (!Number.isNaN(ts) && ts < cutoffMs)) continue;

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

    const hasMaster = !masterItems.empty;
    const totalCustomers = users.docs.filter((user) => {
      const roles = user.get('roles');
      return Array.isArray(roles) ? roles.includes('customer') : (user.get('role') || 'customer') === 'customer';
    }).length;
    const liveVendors = users.docs.filter((user) => {
      const roles = user.get('roles');
      return Array.isArray(roles) ? roles.includes('vendor') : user.get('role') === 'vendor';
    }).length;
    const totalOffers = offers?.size ?? 0;
    const liveOffers = offers
      ? offers.docs.filter((offer) => offer.get('status') === 'live').length
      : 0;

    return NextResponse.json({
      metrics: {
        totalCities: cities.size,
        activeCities: cities.docs.filter((city) => Boolean(city.get('isActive'))).length,
        seededCities: cities.docs.filter(
          (city) => Boolean(city.get('isSeeded')) || (city.id === 'shiggaon' && hasMaster)
        ).length,
        totalStores: filteredStores.length,
        pendingStores,
        approvedStores,
        rejectedStores,
        suspendedStores,
        totalCustomers,
        totalSOs: Math.max(liveVendors, filteredStores.length),
        flaggedUsers: users.docs.filter((user) => Boolean(user.get('isFlagged'))).length,
        masterItemsCount: masterItems.size,
        activeStoreProducts,
        productsPendingApproval,
        pendingSkuSync,
        pendingReviewsCount: reviewsSnap.size,
        categoriesCount: categories.size,
        plansCount: plans.size,
        totalOffers,
        liveOffers,
        totalOrdersInRange,
        totalRevenueInr: Math.round(totalRevenueInr),
        minProductsBeforeSubmission: settings.minProductsBeforeSubmission,
      },
      chartSeries,
      recentActivities: recentActivities
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 12),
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
