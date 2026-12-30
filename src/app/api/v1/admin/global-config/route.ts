import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { requireAdminModulePermission } from '@/lib/auth/admin-permissions.server';
import { CACHE_TAGS, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import {
  GLOBAL_CONFIG_CACHE_TAG,
  MAX_GLOBAL_CONFIG_SNAPSHOTS,
  readGlobalConfigUncached,
} from '@/lib/config/globalConfig.server';
import {
  diffGlobalConfig,
  GLOBAL_CONFIG_DEFAULTS,
  globalConfigSchema,
  type GlobalConfig,
  type GlobalConfigSnapshot,
} from '@/lib/config/globalConfigSchema';
import { adminDb } from '@/lib/firebase/admin';
import { bumpPublicConfigVersion } from '@/lib/platform/settings.server';
import {
  RANKING_CONFIG_COLLECTION,
  RANKING_CONFIG_GLOBAL_DOC,
} from '@/lib/ranking/config';
import { sanitizeSafeText } from '@/lib/store/theme-guardrails';

export const dynamic = 'force-dynamic';

function formatFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>
): Array<{ path: string; message: string }> {
  return issues.slice(0, 25).map((issue) => ({
    path: issue.path.map((p) => String(p)).join('.') || 'root',
    message: issue.message,
  }));
}

function errorResponse(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[admin/global-config] error:', error);
  return NextResponse.json(
    { error: 'Could not process global config request.' },
    { status: 500 }
  );
}

async function persistGlobalConfigAtomically(params: {
  nextConfig: GlobalConfig;
  currentRecord: Awaited<ReturnType<typeof readGlobalConfigUncached>>;
  actorUid: string;
  actorEmail: string;
  action: 'UPDATE' | 'ROLLBACK' | 'RESET_DEFAULTS';
  note?: string;
}) {
  const { nextConfig, currentRecord, actorUid, actorEmail, action, note } = params;
  const nowIso = new Date().toISOString();
  const nextVersion = currentRecord.version + 1;

  const previousSnapshot: GlobalConfigSnapshot = {
    version: currentRecord.version,
    config: currentRecord.config,
    savedAt: currentRecord.updatedAt || nowIso,
    savedByEmail: currentRecord.updatedByEmail || actorEmail,
    ...(note ? { note: sanitizeSafeText(note, 160) } : {}),
  };

  const nextSnapshots: GlobalConfigSnapshot[] = [
    previousSnapshot,
    ...currentRecord.snapshots.filter((s) => s.version !== previousSnapshot.version),
  ].slice(0, MAX_GLOBAL_CONFIG_SNAPSHOTS);

  const diffs = diffGlobalConfig(currentRecord.config, nextConfig);

  const batch = adminDb.batch();
  // Keep existing flat fields mirrored so zero legacy API/UI readers break.
  batch.set(
    adminDb.collection('platform_settings').doc('global'),
    {
      globalConfigJson: nextConfig,
      globalConfigVersion: nextVersion,
      globalConfigUpdatedAt: nowIso,
      globalConfigUpdatedByUid: actorUid,
      globalConfigUpdatedByEmail: actorEmail,
      globalConfigSnapshots: nextSnapshots,
      commissionRate: nextConfig.businessRules.commissionRate,
      gracePeriodDays: nextConfig.businessRules.gracePeriodDays,
      updatedAt: nowIso,
      updatedByUid: actorUid,
      updatedByEmail: actorEmail,
    },
    { merge: true }
  );

  // Sync ranking_config/global.planBoost.enabled without altering existing numeric weights.
  batch.set(
    adminDb.collection(RANKING_CONFIG_COLLECTION).doc(RANKING_CONFIG_GLOBAL_DOC),
    {
      planBoost: {
        enabled: nextConfig.businessRules.paidPlanBoostEnabled,
      },
      updatedAt: nowIso,
    },
    { merge: true }
  );

  batch.set(adminDb.collection('platform_settings_audit_logs').doc(), {
    actorUid,
    actorEmail,
    action: `GLOBAL_CONFIG_${action}`,
    previousVersion: currentRecord.version,
    nextVersion,
    changedFieldsCount: diffs.length,
    changedPaths: diffs.slice(0, 30).map((d) => d.path),
    ...(note ? { note: sanitizeSafeText(note, 200) } : {}),
    createdAt: nowIso,
  });

  await batch.commit();

  revalidateCacheTags([
    GLOBAL_CONFIG_CACHE_TAG,
    CACHE_TAGS.GLOBAL_CONFIG,
    CACHE_TAGS.SETTINGS,
    CACHE_TAGS.RANKING_CONFIG,
    CACHE_TAGS.PLANS,
    CACHE_TAGS.STORES,
  ]);
  await bumpPublicConfigVersion(`global_config_${action.toLowerCase()}`, actorEmail);

  return {
    config: nextConfig,
    version: nextVersion,
    updatedAt: nowIso,
    updatedBy: actorEmail || actorUid,
    snapshots: nextSnapshots,
    diffs,
  };
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'Only Settings Admin or Super Admin can access global configuration.'
    );

    const record = await readGlobalConfigUncached();

    return NextResponse.json(
      {
        config: record.config,
        defaults: GLOBAL_CONFIG_DEFAULTS,
        version: record.version,
        updatedAt: record.updatedAt,
        updatedBy: record.updatedByEmail || record.updatedByUid || '',
        snapshots: record.snapshots,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'Only Settings Admin or Super Admin can update global configuration.'
    );

    const body = (await req.json().catch(() => null)) as
      | { config?: unknown; note?: unknown }
      | Record<string, unknown>
      | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
        { status: 400 }
      );
    }

    const candidate =
      'config' in body && body.config && typeof body.config === 'object'
        ? body.config
        : body;
    const parsed = globalConfigSchema.safeParse(candidate);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Global config validation failed.',
          code: 'VALIDATION_FAILED',
          fieldErrors: formatFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const currentRecord = await readGlobalConfigUncached();
    const note =
      'note' in body && typeof body.note === 'string' ? body.note : undefined;
    const result = await persistGlobalConfigAtomically({
      nextConfig: parsed.data,
      currentRecord,
      actorUid: identity.uid,
      actorEmail: identity.email || '',
      action: 'UPDATE',
      note,
    });

    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    await requireAdminModulePermission(
      identity,
      'canManageSettings',
      'Only Settings Admin or Super Admin can rollback or reset global configuration.'
    );

    const body = (await req.json().catch(() => ({}))) as {
      action?: unknown;
      targetVersion?: unknown;
      note?: unknown;
    };

    const currentRecord = await readGlobalConfigUncached();
    const note = typeof body.note === 'string' ? body.note : undefined;

    if (body.action === 'reset_defaults') {
      const result = await persistGlobalConfigAtomically({
        nextConfig: structuredClone(GLOBAL_CONFIG_DEFAULTS),
        currentRecord,
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        action: 'RESET_DEFAULTS',
        note: note || 'Reset to checked-in defaults',
      });
      return NextResponse.json(result);
    }

    if (body.action === 'rollback') {
      const targetVersion = Number(body.targetVersion);
      if (!Number.isInteger(targetVersion) || targetVersion < 1) {
        return NextResponse.json(
          { error: 'Valid targetVersion is required for rollback.', code: 'INVALID_VERSION' },
          { status: 400 }
        );
      }
      const snapshot = currentRecord.snapshots.find((s) => s.version === targetVersion);
      if (!snapshot) {
        return NextResponse.json(
          { error: `Snapshot v${targetVersion} was not found.`, code: 'SNAPSHOT_NOT_FOUND' },
          { status: 404 }
        );
      }
      const parsed = globalConfigSchema.safeParse(snapshot.config);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error: 'Selected snapshot failed schema validation.',
            code: 'INVALID_SNAPSHOT',
            fieldErrors: formatFieldErrors(parsed.error.issues),
          },
          { status: 400 }
        );
      }
      const result = await persistGlobalConfigAtomically({
        nextConfig: parsed.data,
        currentRecord,
        actorUid: identity.uid,
        actorEmail: identity.email || '',
        action: 'ROLLBACK',
        note: note || `Rollback to v${targetVersion}`,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json(
      { error: 'Unsupported action. Use "rollback" or "reset_defaults".', code: 'INVALID_ACTION' },
      { status: 400 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
