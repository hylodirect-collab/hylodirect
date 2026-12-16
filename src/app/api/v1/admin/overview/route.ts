import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { getPromoPermissions, resolveAdminSubRole } from '@/lib/auth/promo-rbac';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const [cities, stores, users, masterItems, categories, plans, profile] = await Promise.all([
      adminDb.collection('cities').get(),
      adminDb.collection('stores').get(),
      adminDb.collection('users').get(),
      adminDb.collection('master_items').get(),
      adminDb.collection('categories').get(),
      adminDb.collection('subscription_plans').get(),
      adminDb.collection('users').doc(identity.uid).get(),
    ]);

    const subRole = resolveAdminSubRole(
      'admin',
      typeof profile.get('adminRole') === 'string' ? profile.get('adminRole') : null
    );
    const canViewOffers = getPromoPermissions(subRole).canViewOffers;
    const offers = canViewOffers ? await adminDb.collection('promotional_offers').get() : null;

    const hasMaster = !masterItems.empty;
    const totalCustomers = users.docs.filter(
      (user) => (user.get('role') || 'customer') === 'customer'
    ).length;
    const liveVendors = users.docs.filter((user) => user.get('role') === 'vendor').length;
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
        totalStores: stores.size,
        pendingStores: stores.docs.filter((store) => !store.get('isApproved')).length,
        totalCustomers,
        totalSOs: Math.max(liveVendors, stores.size),
        flaggedUsers: users.docs.filter((user) => Boolean(user.get('isFlagged'))).length,
        masterItemsCount: masterItems.size,
        categoriesCount: categories.size,
        plansCount: plans.size,
        totalOffers,
        liveOffers,
      },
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
