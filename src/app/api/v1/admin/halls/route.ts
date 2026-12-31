import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  FUNCTION_HALLS_COLLECTION,
  HALL_PUBLIC_LIST_LIMIT,
  type FunctionHall,
  type HallPlanId,
  type HallStatus,
} from '@/lib/halls/types';
import { isValidTownId } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

/**
 * Admin moderation queue for Function Halls.
 * Strictly gated by `requireAdminModulePermission(..., 'canModerateTownHub')`.
 */
export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateTownHub',
      'You do not have permission to moderate Function Halls.'
    );

    const townId = (req.nextUrl.searchParams.get('townId') || '').trim().toLowerCase();
    const baseQuery = isValidTownId(townId)
      ? adminDb.collection(FUNCTION_HALLS_COLLECTION).where('townId', '==', townId)
      : adminDb.collection(FUNCTION_HALLS_COLLECTION);

    const snap = await baseQuery.limit(HALL_PUBLIC_LIST_LIMIT).get();
    const items: FunctionHall[] = snap.docs
      .map((doc) => ({ ...(doc.data() as FunctionHall), hallId: doc.id }))
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (b.status === 'pending' && a.status !== 'pending') return 1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });

    return NextResponse.json({ ok: true, items }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/halls GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load halls.', code: 'ADMIN_HALLS_READ_ERROR' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canModerateTownHub',
      'You do not have permission to moderate Function Halls.'
    );

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const hallId = typeof body?.hallId === 'string' ? body.hallId.trim() : '';
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    if (!hallId || hallId.includes('/')) {
      return NextResponse.json({ error: 'Valid hallId is required.', code: 'INVALID_ID' }, { status: 400 });
    }

    const hallRef = adminDb.collection(FUNCTION_HALLS_COLLECTION).doc(hallId);
    const snap = await hallRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Hall not found.', code: 'NOT_FOUND' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const patch: Partial<FunctionHall> = { updatedAt: nowIso };

    if (action === 'approve') {
      patch.status = 'approved' as HallStatus;
      patch.isVerified = true;
    } else if (action === 'suspend') {
      patch.status = 'suspended' as HallStatus;
    } else if (action === 'activate') {
      patch.status = 'approved' as HallStatus;
    } else if (action === 'toggle_verified') {
      patch.isVerified = !Boolean(snap.get('isVerified'));
    } else if (action === 'set_plan') {
      const planRaw = typeof body?.planId === 'string' ? body.planId.trim().toLowerCase() : '';
      if (planRaw !== 'starter' && planRaw !== 'growth' && planRaw !== 'power') {
        return NextResponse.json({ error: 'Invalid planId.', code: 'INVALID_PLAN' }, { status: 400 });
      }
      patch.planId = planRaw as HallPlanId;
    } else {
      return NextResponse.json({ error: 'Unsupported action.', code: 'INVALID_ACTION' }, { status: 400 });
    }

    await hallRef.update(patch);
    return NextResponse.json({
      ok: true,
      hall: { ...(snap.data() as FunctionHall), ...patch, hallId },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/halls PATCH] error:', error);
    return NextResponse.json(
      { error: 'Could not moderate hall.', code: 'ADMIN_HALL_PATCH_ERROR' },
      { status: 500 }
    );
  }
}
