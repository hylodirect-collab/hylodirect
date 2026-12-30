import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import {
  clearRankingConfigCache,
  DEFAULT_PLAN_BOOST_CONFIG,
  RANKING_CONFIG_COLLECTION,
  RANKING_CONFIG_GLOBAL_DOC,
  sanitizePlanBoostConfig,
} from '@/lib/ranking/config';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const snap = await adminDb
      .collection(RANKING_CONFIG_COLLECTION)
      .doc(RANKING_CONFIG_GLOBAL_DOC)
      .get();
    const raw = snap.exists ? snap.data() || {} : {};
    const planBoost = sanitizePlanBoostConfig(raw.planBoost);
    return NextResponse.json(
      { ok: true, planBoost, updatedAt: raw.updatedAt || null },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/ranking-config GET] error:', error);
    return NextResponse.json({ error: 'Could not load ranking config.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(identity, 'canManageSettings', 'Updating ranking config');

    const body = (await req.json().catch(() => null)) as {
      enabled?: unknown;
      growthBoost?: unknown;
      powerBoost?: unknown;
    } | null;

    if (!body || typeof body.enabled !== 'boolean') {
      return NextResponse.json(
        { error: 'Provide a valid enabled boolean for plan ranking boost.' },
        { status: 400 }
      );
    }

    const growthBoost = Number(body.growthBoost ?? DEFAULT_PLAN_BOOST_CONFIG.growthBoost);
    const powerBoost = Number(body.powerBoost ?? DEFAULT_PLAN_BOOST_CONFIG.powerBoost);

    if (!Number.isFinite(growthBoost) || growthBoost < 0 || growthBoost > 10) {
      return NextResponse.json(
        { error: 'Growth plan boost must be between 0 and 10.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(powerBoost) || powerBoost < 0 || powerBoost > 15) {
      return NextResponse.json(
        { error: 'Power plan boost must be between 0 and 15.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const planBoost = {
      enabled: body.enabled,
      growthBoost: Math.round(growthBoost * 10) / 10,
      powerBoost: Math.round(powerBoost * 10) / 10,
    };

    const ref = adminDb
      .collection(RANKING_CONFIG_COLLECTION)
      .doc(RANKING_CONFIG_GLOBAL_DOC);

    await ref.set(
      {
        planBoost,
        updatedAt: nowIso,
        updatedByUid: identity.uid,
        updatedByEmail: identity.email || '',
      },
      { merge: true }
    );

    clearRankingConfigCache();
    revalidateCacheTags([CACHE_TAGS.RANKING_CONFIG, CACHE_TAGS.STORES]);

    return NextResponse.json(
      { ok: true, planBoost, updatedAt: nowIso },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/ranking-config PUT] error:', error);
    return NextResponse.json({ error: 'Could not save ranking config.' }, { status: 500 });
  }
}
