import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { logServerEvent } from '@/lib/observability/logger.server';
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

    const rawText = await req.text();
    let body: {
      action?: unknown;
      preset?: unknown;
      extraMasterItems?: unknown;
      extraApprovedStores?: unknown;
      ordersPerApprovedStore?: unknown;
      minProductsBeforeSubmission?: unknown;
      includeAuthUsers?: unknown;
      dryRun?: unknown;
    } = {};
    if (rawText.trim().length > 0) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return NextResponse.json(
          { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
          { status: 400 }
        );
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return NextResponse.json(
          { error: 'Request body must be a JSON object.', code: 'INVALID_REQUEST_BODY' },
          { status: 400 }
        );
      }
      body = parsed as typeof body;
    }

    const action = typeof body.action === 'string' ? body.action : body.action === undefined ? 'seed' : '';
    if (action !== 'seed' && action !== 'wipe' && action !== 'reset') {
      return NextResponse.json(
        { error: 'Invalid action. Use seed, wipe, or reset.', code: 'INVALID_ACTION' },
        { status: 400 }
      );
    }

    const presetValue = body.preset === undefined ? undefined : String(body.preset);
    if (presetValue !== undefined && !['minimal', 'standard', 'large'].includes(presetValue)) {
      return NextResponse.json(
        { error: 'Invalid preset. Use minimal, standard, or large.', code: 'INVALID_PRESET' },
        { status: 400 }
      );
    }
    const preset = presetValue as SeedPreset | undefined;
    const toFiniteOpt = (v: unknown): number | undefined => {
      if (v === undefined || v === null || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const extraMasterItems = toFiniteOpt(body.extraMasterItems);
    const extraApprovedStores = toFiniteOpt(body.extraApprovedStores);
    const ordersPerApprovedStore = toFiniteOpt(body.ordersPerApprovedStore);
    const minProductsBeforeSubmission = toFiniteOpt(body.minProductsBeforeSubmission);

    if (action === 'wipe') {
      const wiped = await wipeComprehensiveTestData({
        includeAuthUsers: Boolean(body.includeAuthUsers),
        dryRun: Boolean(body.dryRun),
      });
      revalidateCacheTags([
        CACHE_TAGS.CATEGORIES,
        CACHE_TAGS.MASTER_ITEMS,
        CACHE_TAGS.STORES,
        CACHE_TAGS.STORE_ITEMS,
        CACHE_TAGS.CITIES,
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.ADMIN_OVERVIEW,
      ]);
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
        preset,
        extraMasterItems,
        extraApprovedStores,
        ordersPerApprovedStore,
        minProductsBeforeSubmission,
        dryRun: Boolean(body.dryRun),
        actorUid: identity.uid,
        actorEmail: identity.email || '',
      });
      revalidateCacheTags([
        CACHE_TAGS.CATEGORIES,
        CACHE_TAGS.MASTER_ITEMS,
        CACHE_TAGS.STORES,
        CACHE_TAGS.STORE_ITEMS,
        CACHE_TAGS.CITIES,
        CACHE_TAGS.CITY_CATALOG,
        CACHE_TAGS.ADMIN_OVERVIEW,
      ]);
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
      preset,
      extraMasterItems,
      extraApprovedStores,
      ordersPerApprovedStore,
      minProductsBeforeSubmission,
      dryRun: Boolean(body.dryRun),
      actorUid: identity.uid,
      actorEmail: identity.email || '',
    });

    revalidateCacheTags([
      CACHE_TAGS.CATEGORIES,
      CACHE_TAGS.MASTER_ITEMS,
      CACHE_TAGS.STORES,
      CACHE_TAGS.STORE_ITEMS,
      CACHE_TAGS.CITIES,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
    ]);
    try {
      revalidatePath('/api/v1/catalog/shiggaon');
    } catch {
      // ignore
    }

    return NextResponse.json({
      ...result,
      summary: `Seeded (${result.preset}, minProducts=${result.minProductsBeforeSubmission}): ${result.counts.admins} Admins, ${result.counts.customers} Customers, ${result.counts.storeOwners} Store Owners (${result.counts.stores} stores), ${result.counts.masterItems} master SKUs, ${result.counts.storeItems} store listings, ${result.counts.skuSubmissions} SKU reviews, ${result.counts.orders} orders & ${result.counts.notifications} notifications.`,
    });
  } catch (err) {
    if (err instanceof SeedingEnvironmentError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    if (err instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    logServerEvent('error', 'admin.seed_test_data.failed', {
      error: err instanceof Error ? err.name : 'seed_error',
    });
    return NextResponse.json(
      { error: 'Test data seeding failed. Verify non-production configuration.' },
      { status: 500 }
    );
  }
}
