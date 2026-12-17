import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import {
  assertNonProductionEnvironment,
  runComprehensiveSeed,
  SeedingEnvironmentError,
  wipeComprehensiveTestData,
  type SeedPreset,
} from '@/lib/seeding/comprehensive-seeder';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    assertNonProductionEnvironment();

    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canSeedTestData',
      'Only Super Admin can run test data seeding or wipe in non-production environments.'
    );

    const body = (await req.json().catch(() => ({}))) as {
      action?: 'seed' | 'wipe' | 'reset';
      preset?: SeedPreset;
      extraMasterItems?: number;
      extraApprovedStores?: number;
      ordersPerApprovedStore?: number;
      minProductsBeforeSubmission?: number;
      includeAuthUsers?: boolean;
      dryRun?: boolean;
    };

    const action = body.action || 'seed';

    if (action === 'wipe') {
      const wiped = await wipeComprehensiveTestData({
        includeAuthUsers: Boolean(body.includeAuthUsers),
        dryRun: Boolean(body.dryRun),
      });
      try {
        revalidatePath('/api/v1/catalog/shiggaon');
      } catch {
        // ignore outside request cache context
      }
      return NextResponse.json({
        ...wiped,
        deletedCount: wiped.totalDeletedDocs,
        message: `Removed ${wiped.totalDeletedDocs} test documents across ${Object.keys(wiped.deletedDocsByCollection).length} collections.`,
      });
    }

    if (action === 'reset') {
      const wiped = await wipeComprehensiveTestData({
        includeAuthUsers: Boolean(body.includeAuthUsers),
        dryRun: Boolean(body.dryRun),
      });
      const seeded = await runComprehensiveSeed({
        preset: body.preset,
        extraMasterItems: body.extraMasterItems,
        extraApprovedStores: body.extraApprovedStores,
        ordersPerApprovedStore: body.ordersPerApprovedStore,
        minProductsBeforeSubmission: body.minProductsBeforeSubmission,
        dryRun: Boolean(body.dryRun),
        actorUid: identity.uid,
        actorEmail: identity.email || '',
      });
      try {
        revalidatePath('/api/v1/catalog/shiggaon');
      } catch {
        // ignore
      }
      return NextResponse.json({
        ...seeded,
        wipedCount: wiped.totalDeletedDocs,
        summary: `Reset & re-seeded (${seeded.preset}): ${seeded.counts.storeOwners} Store Owners, ${seeded.counts.stores} stores, ${seeded.counts.masterItems} master items, ${seeded.counts.storeItems} store listings, ${seeded.counts.skuSubmissions} SKU queue items, ${seeded.counts.orders} orders, ${seeded.counts.notifications} notifications, ${seeded.counts.admins} Admin sub-roles.`,
      });
    }

    const result = await runComprehensiveSeed({
      preset: body.preset,
      extraMasterItems: body.extraMasterItems,
      extraApprovedStores: body.extraApprovedStores,
      ordersPerApprovedStore: body.ordersPerApprovedStore,
      minProductsBeforeSubmission: body.minProductsBeforeSubmission,
      dryRun: Boolean(body.dryRun),
      actorUid: identity.uid,
      actorEmail: identity.email || '',
    });

    try {
      revalidatePath('/api/v1/catalog/shiggaon');
    } catch {
      // ignore
    }

    return NextResponse.json({
      ...result,
      summary: `Seeded (${result.preset}, minProducts=${result.minProductsBeforeSubmission}): ${result.counts.admins} Admins, ${result.counts.customers} Customers, ${result.counts.storeOwners} Store Owners (${result.counts.stores} stores), ${result.counts.masterItems} master SKUs, ${result.counts.storeItems} store listings, ${result.counts.skuSubmissions} SKU reviews, ${result.counts.orders} orders & ${result.counts.notifications} notifications. Password: Test@1234`,
    });
  } catch (err) {
    if (err instanceof SeedingEnvironmentError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    if (err instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error('[seed-test-data] failed:', err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Test data seeding failed.',
      },
      { status: 500 }
    );
  }
}
