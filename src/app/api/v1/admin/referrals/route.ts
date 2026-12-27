import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions, requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  getCachedReferralConfig,
  saveReferralConfig,
} from '@/lib/platform/referrals.server';
import { bumpPublicConfigVersion } from '@/lib/platform/settings.server';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    if (!permissions.canManageSettings && !permissions.canManageUsers && !permissions.canApproveStores) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) does not have permission to view referrals.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const [config, totalAgg, creditedAgg, blockedAgg, recentSnap] = await Promise.all([
      getCachedReferralConfig(),
      adminDb.collection('referrals').count().get(),
      adminDb.collection('referrals').where('status', '==', 'CREDITED').count().get(),
      adminDb
        .collection('referrals')
        .where('status', '==', 'SELF_REFERRAL_BLOCKED')
        .count()
        .get(),
      adminDb.collection('referrals').orderBy('createdAt', 'desc').limit(15).get(),
    ]);

    return NextResponse.json(
      {
        config,
        stats: {
          totalCount: Number(totalAgg.data().count || 0),
          creditedCount: Number(creditedAgg.data().count || 0),
          blockedCount: Number(blockedAgg.data().count || 0),
        },
        recentReferrals: recentSnap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/referrals GET] error:', error);
    return NextResponse.json({ error: 'Could not load referral settings.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'You do not have permission to update referral rules.'
    );

    const body = (await req.json()) as {
      customerRewardInr?: number;
      storeRewardInr?: number;
      sellerPlanExtensionDays?: number;
      minOrderInr?: number;
      maxRewardsPerReferrer?: number;
      isActive?: boolean;
    };

    const config = await saveReferralConfig(body, identity.email || identity.uid);
    await bumpPublicConfigVersion('admin_referrals_updated', identity.email || '');

    return NextResponse.json(
      { ok: true, config },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/referrals PUT] error:', error);
    return NextResponse.json({ error: 'Could not update referral settings.' }, { status: 500 });
  }
}
