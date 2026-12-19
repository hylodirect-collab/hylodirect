import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  evictUserSessionsFromCache,
  requireAdminRole,
  requireApiIdentity,
} from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import {
  ADMIN_RECOVERY_DOC_PATH,
  getAdminRecoveryConfig,
} from '@/lib/auth/admin-recovery.server';
import { ADMIN_ROLE_LABELS } from '@/lib/auth/promo-rbac';
import { normalizeUserRoles, pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import type { AdminSubRole } from '@/types/promotional-offers';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[admin/recovery] error:', error);
  return NextResponse.json({ error: 'Could not load or update admin recovery.' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageUsers',
      'Only Super Admin can view or configure Admin recovery settings.'
    );

    const [config, logsSnap] = await Promise.all([
      getAdminRecoveryConfig(),
      adminDb
        .collection('admin_role_audit_logs')
        .orderBy('createdAt', 'desc')
        .limit(20)
        .get()
        .catch(() => ({ docs: [] })),
    ]);

    const auditLogs = logsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
      .filter((entry) => {
        const act = String((entry as Record<string, unknown>).action || '');
        return act.includes('RECOVERY') || act.includes('SUPER_ADMIN');
      });

    return NextResponse.json({
      config,
      envStatus: {
        hasEnvRecoveryEmail: Boolean((process.env.ADMIN_RECOVERY_EMAIL || '').trim()),
        hasBootstrapAdminUid: Boolean((process.env.BOOTSTRAP_ADMIN_UID || '').trim()),
      },
      auditLogs,
    });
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
      'canManageUsers',
      'Only Super Admin can update Admin recovery settings.'
    );

    const body = (await req.json()) as {
      secondaryRecoveryEmail?: string;
      secondaryRecoveryPhone?: string;
      allowBreakGlassRecovery?: boolean;
      confirmVerifiedOwnership?: boolean;
    };

    const email = typeof body.secondaryRecoveryEmail === 'string'
      ? body.secondaryRecoveryEmail.trim().toLowerCase()
      : '';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Enter a valid secondary recovery email.' }, { status: 400 });
    }
    if (email && identity.email && email === identity.email.toLowerCase()) {
      return NextResponse.json(
        { error: 'Secondary recovery email should differ from your primary admin email.' },
        { status: 400 }
      );
    }

    const phone = typeof body.secondaryRecoveryPhone === 'string'
      ? body.secondaryRecoveryPhone.trim().slice(0, 20)
      : '';
    const allowBreakGlass = typeof body.allowBreakGlassRecovery === 'boolean'
      ? body.allowBreakGlassRecovery
      : true;

    let secondaryEmailVerified = false;
    if (email) {
      try {
        const fbUser = await adminAuth.getUserByEmail(email);
        secondaryEmailVerified = Boolean(fbUser.emailVerified || body.confirmVerifiedOwnership);
      } catch {
        secondaryEmailVerified = Boolean(body.confirmVerifiedOwnership);
      }
    }

    const prev = await getAdminRecoveryConfig();
    const nowIso = new Date().toISOString();

    const nextConfig = {
      secondaryRecoveryEmail: email,
      secondaryEmailVerified,
      secondaryRecoveryPhone: phone,
      allowBreakGlassRecovery: allowBreakGlass,
      updatedAt: nowIso,
      updatedByUid: identity.uid,
      updatedByEmail: identity.email || '',
    };

    await adminDb
      .collection('platform_settings')
      .doc(ADMIN_RECOVERY_DOC_PATH)
      .set(nextConfig, { merge: true });

    await adminDb.collection('admin_role_audit_logs').doc().set({
      action: 'ADMIN_RECOVERY_CONFIG_UPDATED',
      targetUid: identity.uid,
      targetEmail: email || '(cleared)',
      previousEmail: prev.secondaryRecoveryEmail || '(none)',
      secondaryEmailVerified,
      allowBreakGlassRecovery: allowBreakGlass,
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      createdAt: nowIso,
    });

    return NextResponse.json({
      config: { ...prev, ...nextConfig },
      message: email
        ? secondaryEmailVerified
          ? 'Secondary verified recovery email saved.'
          : 'Recovery email saved. Verify its Firebase Auth account or confirm ownership before relying on break-glass recovery.'
        : 'Secondary recovery email cleared.',
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageUsers',
      'Only Super Admin can transfer or invite a backup Super Admin.'
    );

    const body = (await req.json()) as {
      action?: string;
      targetEmail?: string;
      demoteSelfToSubRole?: AdminSubRole | '';
    };

    if (body.action !== 'TRANSFER_SUPER_ADMIN') {
      return NextResponse.json({ error: 'Unsupported recovery action.' }, { status: 400 });
    }

    const targetEmail = typeof body.targetEmail === 'string' ? body.targetEmail.trim().toLowerCase() : '';
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      return NextResponse.json({ error: 'Provide a valid target email address.' }, { status: 400 });
    }
    if (identity.email && targetEmail === identity.email.toLowerCase()) {
      return NextResponse.json({ error: 'Target email is already your active account.' }, { status: 400 });
    }

    let targetAuth;
    try {
      targetAuth = await adminAuth.getUserByEmail(targetEmail);
    } catch {
      return NextResponse.json(
        {
          error:
            'No Firebase Auth account exists for that email yet. Ask the recipient to sign in once (or create their user first in Users & Sub-Admins).',
        },
        { status: 404 }
      );
    }

    if (!targetAuth.emailVerified) {
      return NextResponse.json(
        { error: 'Target account email must be verified before granting Super Admin access.' },
        { status: 400 }
      );
    }

    const targetRef = adminDb.collection('users').doc(targetAuth.uid);
    const [targetSnap, targetStoreSnap] = await Promise.all([
      targetRef.get(),
      adminDb.collection('stores').doc(targetAuth.uid).get(),
    ]);
    const targetData = targetSnap.exists ? targetSnap.data()! : {};
    const mergedRoles = sortRoles([
      ...normalizeUserRoles({
        role: targetData.role,
        roles: targetData.roles,
        claimRole: targetAuth.customClaims?.role,
        claimRoles: targetAuth.customClaims?.roles,
        adminRole: 'super_admin',
        hasStore: targetStoreSnap.exists,
      }),
      'admin',
    ]);
    const primaryRole = pickPrimaryRole(mergedRoles);
    const nowIso = new Date().toISOString();

    await adminAuth.setCustomUserClaims(targetAuth.uid, {
      ...(targetAuth.customClaims || {}),
      role: primaryRole,
      roles: mergedRoles,
      adminRole: 'super_admin',
      approvalStatus: 'APPROVED',
    });

    await targetRef.set(
      {
        uid: targetAuth.uid,
        email: targetEmail,
        displayName: targetAuth.displayName || String(targetData.displayName || targetEmail),
        role: primaryRole,
        roles: mergedRoles,
        adminRole: 'super_admin',
        approvalStatus: 'APPROVED',
        updatedAt: nowIso,
      },
      { merge: true }
    );
    evictUserSessionsFromCache(targetAuth.uid);

    const demoteTo = body.demoteSelfToSubRole;
    if (demoteTo && demoteTo in ADMIN_ROLE_LABELS && demoteTo !== 'super_admin') {
      const selfAuth = await adminAuth.getUser(identity.uid);
      await adminAuth.setCustomUserClaims(identity.uid, {
        ...(selfAuth.customClaims || {}),
        adminRole: demoteTo,
      });
      await adminDb.collection('users').doc(identity.uid).set(
        { adminRole: demoteTo, updatedAt: nowIso },
        { merge: true }
      );
      evictUserSessionsFromCache(identity.uid);
    }

    await adminDb.collection('admin_role_audit_logs').doc().set({
      action: 'SUPER_ADMIN_TRANSFER',
      targetUid: targetAuth.uid,
      targetEmail,
      demoteSelfToSubRole: demoteTo || null,
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      createdAt: nowIso,
    });

    return NextResponse.json({
      ok: true,
      targetUid: targetAuth.uid,
      targetEmail,
      message: `Granted Super Admin access to ${targetEmail}${demoteTo ? ` and switched your role to ${demoteTo}` : ''}.`,
    });
  } catch (error) {
    return failure(error);
  }
}
