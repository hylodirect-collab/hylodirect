import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  DEFAULT_FEATURE_RULES,
  FEATURE_KEYS,
  isSellerPlan,
  isValidQuotaValue,
  PLAN_CONFIG_COLLECTION,
  PLAN_FEATURES_DOC_ID,
  SELLER_PLANS,
  type FeatureRule,
  type PlanFeaturesMap,
} from '@/lib/plans/entitlements';
import {
  getCachedPlanFeaturesConfig,
  revalidatePlanFeaturesCache,
} from '@/lib/plans/entitlements.server';

function validateFeatureRulePayload(
  key: string,
  raw: unknown
): { rule?: FeatureRule; error?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: `Feature "${key}" must be an object.` };
  }
  const src = raw as Record<string, unknown>;
  const def = DEFAULT_FEATURE_RULES[key as keyof PlanFeaturesMap];

  if (typeof src.enabled !== 'boolean') {
    return { error: `Feature "${key}".enabled must be a boolean.` };
  }
  if (!isSellerPlan(src.minPlan)) {
    return { error: `Feature "${key}".minPlan must be STARTER, GROWTH, or POWER.` };
  }

  const labelEn =
    typeof src.labelEn === 'string' && src.labelEn.trim()
      ? src.labelEn.trim().slice(0, 80)
      : def.labelEn;
  const labelKn =
    typeof src.labelKn === 'string' && src.labelKn.trim()
      ? src.labelKn.trim().slice(0, 80)
      : def.labelKn;

  let quotas: FeatureRule['quotas'];
  if (src.quotas !== undefined && src.quotas !== null) {
    if (typeof src.quotas !== 'object' || Array.isArray(src.quotas)) {
      return { error: `Feature "${key}".quotas must be an object.` };
    }
    const qSrc = src.quotas as Record<string, unknown>;
    const next: Partial<Record<(typeof SELLER_PLANS)[number], number>> = {};
    for (const plan of SELLER_PLANS) {
      const val = qSrc[plan];
      if (val === undefined || val === null || val === '') continue;
      if (typeof val !== 'number' || !isValidQuotaValue(val)) {
        return {
          error: `Feature "${key}".quotas.${plan} must be a whole number >= 0 or -1 for unlimited.`,
        };
      }
      next[plan] = val;
    }
    if (Object.keys(next).length > 0) quotas = next;
  }

  return {
    rule: {
      enabled: src.enabled,
      minPlan: src.minPlan,
      ...(quotas ? { quotas } : {}),
      labelEn,
      labelKn,
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'You do not have permission to view plan feature settings.'
    );

    const config = await getCachedPlanFeaturesConfig();
    return NextResponse.json(config, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/plan-features GET] error:', error);
    return NextResponse.json({ error: 'Failed to load plan feature matrix.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'You do not have permission to update plan feature settings.'
    );

    const body = (await req.json().catch(() => null)) as { features?: unknown } | null;
    if (!body || !body.features || typeof body.features !== 'object' || Array.isArray(body.features)) {
      return NextResponse.json(
        { error: 'Request body must include a valid "features" object.' },
        { status: 400 }
      );
    }

    const rawFeatures = body.features as Record<string, unknown>;
    const nextFeatures = {} as PlanFeaturesMap;

    for (const key of FEATURE_KEYS) {
      const candidate = rawFeatures[key];
      if (candidate === undefined) {
        nextFeatures[key] = DEFAULT_FEATURE_RULES[key];
        continue;
      }
      const { rule, error } = validateFeatureRulePayload(key, candidate);
      if (error || !rule) {
        return NextResponse.json({ error: error || `Invalid rule for "${key}".` }, { status: 400 });
      }
      nextFeatures[key] = rule;
    }

    const nowIso = new Date().toISOString();
    const docPayload = {
      features: nextFeatures,
      updatedAt: nowIso,
      updatedByUid: identity.uid,
    };

    await adminDb
      .collection(PLAN_CONFIG_COLLECTION)
      .doc(PLAN_FEATURES_DOC_ID)
      .set(docPayload);

    revalidatePlanFeaturesCache();

    return NextResponse.json({ ok: true, ...docPayload });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/plan-features PUT] error:', error);
    return NextResponse.json({ error: 'Failed to save plan feature matrix.' }, { status: 500 });
  }
}
