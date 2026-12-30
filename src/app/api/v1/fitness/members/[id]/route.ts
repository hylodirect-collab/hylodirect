import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  FITNESS_MEMBERS_COLLECTION,
  type FitnessMember,
  type FitnessMemberStatus,
} from '@/lib/fitness/types';
import {
  addMonthsToYmd,
  getTodayIstYmd,
  inferMonthsFromPlanLabel,
  isValidYmdDate,
} from '@/lib/fitness/validation';
import { notifyFitnessMemberEvent } from '@/lib/notifications/membership-alerts.server';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json({ error: 'Invalid member ID.', code: 'INVALID_ID' }, { status: 400 });
    }

    const memberRef = adminDb.collection(FITNESS_MEMBERS_COLLECTION).doc(cleanId);
    const snap = await memberRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Member not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    const current = {
      ...(snap.data() as Omit<FitnessMember, 'id'>),
      id: snap.id,
    } as FitnessMember;

    const isAdmin = getIdentityRoles(identity).includes('admin');
    if (!isAdmin && current.ownerUid !== identity.uid) {
      return NextResponse.json(
        { error: 'You do not have permission to edit this member.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const nowIso = new Date().toISOString();
    const todayYmd = getTodayIstYmd();

    let patch: Record<string, unknown> = { updatedAt: nowIso };

    if (action === 'remind') {
      patch.lastReminderAt = nowIso;
    } else if (action === 'pause') {
      patch.status = 'paused' as FitnessMemberStatus;
    } else if (action === 'resume') {
      patch.status = (current.expiryDate < todayYmd ? 'expired' : 'active') as FitnessMemberStatus;
    } else if (action === 'renew') {
      const planLabel =
        typeof body.planLabel === 'string' && body.planLabel.trim()
          ? body.planLabel.trim().slice(0, 40)
          : current.planLabel;
      const amountPaidInr = Math.round(Number(body.amountPaidInr ?? current.amountPaidInr));
      if (!Number.isFinite(amountPaidInr) || amountPaidInr < 0 || amountPaidInr > 500_000) {
        return NextResponse.json({ error: 'Enter a valid renewal amount.', code: 'INVALID_AMOUNT' }, { status: 400 });
      }
      const baseStart =
        isValidYmdDate(body.startDate)
          ? (body.startDate as string).trim()
          : current.expiryDate >= todayYmd
            ? current.expiryDate
            : todayYmd;
      const nextExpiry = isValidYmdDate(body.expiryDate)
        ? (body.expiryDate as string).trim()
        : addMonthsToYmd(baseStart, inferMonthsFromPlanLabel(planLabel));

      patch = {
        ...patch,
        planLabel,
        amountPaidInr,
        startDate: baseStart,
        expiryDate: nextExpiry,
        status: 'active' as FitnessMemberStatus,
      };
    } else {
      return NextResponse.json({ error: 'Invalid member action.', code: 'INVALID_ACTION' }, { status: 400 });
    }

    await memberRef.update(patch);
    const updatedMember = { ...current, ...patch } as FitnessMember;

    // Fire fail-soft push strictly on meaningful status/expiry transitions (never on 'remind' or no-ops).
    if (action === 'pause' && current.status !== 'paused') {
      await notifyFitnessMemberEvent({ event: 'paused', member: updatedMember });
    } else if (
      action === 'resume' &&
      current.status === 'paused' &&
      updatedMember.status === 'active'
    ) {
      await notifyFitnessMemberEvent({ event: 'resumed', member: updatedMember });
    } else if (
      action === 'renew' &&
      (updatedMember.expiryDate !== current.expiryDate ||
        current.status !== 'active' ||
        updatedMember.planLabel !== current.planLabel)
    ) {
      await notifyFitnessMemberEvent({ event: 'renewed', member: updatedMember });
    }

    return NextResponse.json({
      ok: true,
      member: updatedMember,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/members/[id] PATCH] error:', error);
    return NextResponse.json(
      { error: 'Could not update member.', code: 'MEMBER_UPDATE_ERROR' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const identity = await requireApiIdentity(req);
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!cleanId || cleanId.includes('/')) {
      return NextResponse.json({ error: 'Invalid member ID.', code: 'INVALID_ID' }, { status: 400 });
    }

    const memberRef = adminDb.collection(FITNESS_MEMBERS_COLLECTION).doc(cleanId);
    const snap = await memberRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Member not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
    const current = snap.data() as FitnessMember;
    const isAdmin = getIdentityRoles(identity).includes('admin');
    if (!isAdmin && current.ownerUid !== identity.uid) {
      return NextResponse.json(
        { error: 'You do not have permission to delete this member.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    await memberRef.delete();
    await notifyFitnessMemberEvent({ event: 'cancelled', member: current });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[fitness/members/[id] DELETE] error:', error);
    return NextResponse.json(
      { error: 'Could not delete member.', code: 'MEMBER_DELETE_ERROR' },
      { status: 500 }
    );
  }
}
