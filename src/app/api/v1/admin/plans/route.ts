import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import {
  getCachedSubscriptionPlans,
  normalizePlanList,
  PLANS_CONFIG_COLLECTION,
  PLANS_CONFIG_DOC_ID,
} from '@/lib/platform/plans.server';
import { autoTranslateToKannada } from '@/lib/i18n/autoTranslateKn';
import { bumpPublicConfigVersion } from '@/lib/platform/settings.server';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[admin/plans] error:', error);
  return NextResponse.json({ error: 'Could not load or update subscription plans.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const plans = await getCachedSubscriptionPlans(true);
    return NextResponse.json({ plans }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'You do not have permission to configure subscription plans.'
    );

    const body = (await req.json()) as { plans?: unknown };
    if (!Array.isArray(body.plans) || body.plans.length === 0) {
      return NextResponse.json(
        { error: 'Provide at least one valid subscription plan.' },
        { status: 400 }
      );
    }
    if (body.plans.length > 25) {
      return NextResponse.json(
        { error: 'At most 25 subscription plans are supported.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const rawNormalized = normalizePlanList(body.plans);
    const normalized = await Promise.all(
      rawNormalized.map(async (plan, index) => {
        const nameKn =
          plan.nameKn && plan.nameKn.trim() && plan.nameKn.trim() !== plan.nameEn.trim()
            ? plan.nameKn.trim()
            : await autoTranslateToKannada(plan.nameEn);
        return {
          ...plan,
          nameKn,
          displayOrder: index + 1,
          updatedAt: nowIso,
        };
      })
    );

    await adminDb
      .collection(PLANS_CONFIG_COLLECTION)
      .doc(PLANS_CONFIG_DOC_ID)
      .set(
        {
          plans: normalized,
          updatedAt: nowIso,
          updatedBy: identity.email || identity.uid,
        },
        { merge: true }
      );

    revalidateCacheTags([CACHE_TAGS.PLANS, CACHE_TAGS.SETTINGS, CACHE_TAGS.ADMIN_OVERVIEW, CACHE_TAGS.STORES]);
    await bumpPublicConfigVersion('admin_plans_updated', identity.email || '');

    return NextResponse.json({ ok: true, plans: normalized }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error);
  }
}
