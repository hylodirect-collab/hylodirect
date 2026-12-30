'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ChevronDown,
  ChevronUp,
  History,
  Lock,
  LogOut,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import {
  ADMIN_PERMISSION_KEYS,
  ADMIN_ROLE_TEMPLATE_OPTIONS,
  getAdminModulePermissions,
  normalizeAssignedTownIds,
  resolveAdminPermissions,
  type AdminModulePermissions,
  type AdminStatus,
} from '@/lib/auth/promo-rbac';
import type { AdminSubRole } from '@/types/promotional-offers';

interface ManagedAdminRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  adminRole: AdminSubRole;
  permissionOverrides: Partial<AdminModulePermissions>;
  resolvedPermissions: AdminModulePermissions;
  assignedTownIds: string[] | 'all';
  adminStatus: AdminStatus;
  permVersion: number;
  updatedAt: string;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  action: string;
  actorEmail?: string;
  actorUid?: string;
  targetEmail?: string;
  targetUid?: string;
  note?: string;
  revokedSessions?: boolean;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  createdAt: string;
}

interface Props {
  onDataChanged?: () => void;
}

function formatShortTimestamp(iso: string): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '—';
  return new Date(parsed).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatTownScope(scope: string[] | 'all', allLabel: string, countFn: (count: number) => string): string {
  if (scope === 'all' || scope.length === 0) return allLabel;
  return countFn(scope.length);
}

export function AdminPermissionsManager({ onDataChanged }: Props) {
  const t = useTranslations('adminPermissions');

  const [admins, setAdmins] = useState<ManagedAdminRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [actorUid, setActorUid] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AdminSubRole>('all');
  const [auditOpen, setAuditOpen] = useState(false);

  // Edit modal state
  const [selected, setSelected] = useState<ManagedAdminRow | null>(null);
  const [draftRole, setDraftRole] = useState<AdminSubRole>('analyst');
  const [draftOverrides, setDraftOverrides] = useState<Partial<AdminModulePermissions>>({});
  const [draftAllTowns, setDraftAllTowns] = useState(true);
  const [draftTownsText, setDraftTownsText] = useState('');
  const [draftStatus, setDraftStatus] = useState<AdminStatus>('active');
  const [draftNote, setDraftNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/users/permissions?audit=1');
      const data = (await res.json()) as {
        admins?: ManagedAdminRow[];
        auditLogs?: AuditLogRow[];
        actorUid?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || t('loadError'));
      }
      setAdmins(Array.isArray(data.admins) ? data.admins : []);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
      setActorUid(typeof data.actorUid === 'string' ? data.actorUid : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      await loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const roleLabel = useCallback(
    (role: AdminSubRole): string => {
      switch (role) {
        case 'super_admin':
          return t('roleSuperAdmin');
        case 'settings_admin':
          return t('roleSettingsAdmin');
        case 'store_ops_admin':
          return t('roleStoreOpsAdmin');
        case 'catalog_admin':
          return t('roleCatalogAdmin');
        case 'moderation_admin':
          return t('roleModerationAdmin');
        case 'marketing_admin':
          return t('roleMarketingAdmin');
        case 'approver':
          return t('roleApprover');
        case 'content_editor':
          return t('roleContentEditor');
        case 'analyst':
        default:
          return t('roleAnalyst');
      }
    },
    [t]
  );

  const permissionLabel = useCallback(
    (key: keyof AdminModulePermissions): string => {
      switch (key) {
        case 'canApproveStores':
          return t('permApproveStores');
        case 'canReviewPayments':
          return t('permReviewPayments');
        case 'canManageSettings':
          return t('permManageSettings');
        case 'canManageMasterCatalog':
          return t('permManageMasterCatalog');
        case 'canModerateProducts':
          return t('permModerateProducts');
        case 'canModerateTownHub':
          return t('permModerateTownHub');
        case 'canManageFitness':
          return t('permManageFitness');
        case 'canManageTickets':
          return t('permManageTickets');
        case 'canManageUsers':
          return t('permManageUsers');
        default:
          return key;
      }
    },
    [t]
  );

  const activeSuperAdminCount = useMemo(
    () => admins.filter((a) => a.adminRole === 'super_admin' && a.adminStatus === 'active').length,
    [admins]
  );

  const filteredAdmins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return admins.filter((row) => {
      if (roleFilter !== 'all' && row.adminRole !== roleFilter) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.phone.toLowerCase().includes(q)
      );
    });
  }, [admins, roleFilter, searchQuery]);

  const openEditor = (row: ManagedAdminRow) => {
    setSelected(row);
    setDraftRole(row.adminRole);
    setDraftOverrides({ ...(row.permissionOverrides || {}) });
    const all = row.assignedTownIds === 'all' || row.assignedTownIds.length === 0;
    setDraftAllTowns(all);
    setDraftTownsText(all ? '' : (row.assignedTownIds as string[]).join(', '));
    setDraftStatus(row.adminStatus);
    setDraftNote('');
    setModalError(null);
  };

  const closeEditor = () => {
    if (saving || revoking) return;
    setSelected(null);
    setModalError(null);
  };

  const draftBasePermissions = useMemo(
    () => getAdminModulePermissions(draftRole),
    [draftRole]
  );

  const draftResolvedPermissions = useMemo(
    () => resolveAdminPermissions(draftRole, draftOverrides),
    [draftRole, draftOverrides]
  );

  const draftTownScope = useMemo<string[] | 'all'>(() => {
    if (draftAllTowns) return 'all';
    const parsed = draftTownsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return normalizeAssignedTownIds(parsed);
  }, [draftAllTowns, draftTownsText]);

  const diffItems = useMemo(() => {
    if (!selected) return [] as Array<{ label: string; from: string; to: string }>;
    const changes: Array<{ label: string; from: string; to: string }> = [];

    if (selected.adminRole !== draftRole) {
      changes.push({
        label: t('diffRole'),
        from: roleLabel(selected.adminRole),
        to: roleLabel(draftRole),
      });
    }

    if (selected.adminStatus !== draftStatus) {
      changes.push({
        label: t('diffStatus'),
        from: selected.adminStatus === 'active' ? t('statusActive') : t('statusSuspended'),
        to: draftStatus === 'active' ? t('statusActive') : t('statusSuspended'),
      });
    }

    const prevTownStr = formatTownScope(
      selected.assignedTownIds,
      t('allTowns'),
      (count) => t('townCount', { count })
    );
    const nextTownStr = formatTownScope(
      draftTownScope,
      t('allTowns'),
      (count) => t('townCount', { count })
    );
    if (prevTownStr !== nextTownStr) {
      changes.push({ label: t('diffScope'), from: prevTownStr, to: nextTownStr });
    }

    for (const key of ADMIN_PERMISSION_KEYS) {
      const prevVal = Boolean(selected.resolvedPermissions[key]);
      const nextVal = Boolean(draftResolvedPermissions[key]);
      if (prevVal !== nextVal) {
        changes.push({
          label: permissionLabel(key),
          from: prevVal ? t('stateOn') : t('stateOff'),
          to: nextVal ? t('stateOn') : t('stateOff'),
        });
      }
    }
    return changes;
  }, [draftResolvedPermissions, draftRole, draftStatus, draftTownScope, permissionLabel, roleLabel, selected, t]);

  const isTargetSelf = Boolean(selected && actorUid && selected.id === actorUid);
  const isTargetLastSuper = Boolean(
    selected &&
      selected.adminRole === 'super_admin' &&
      selected.adminStatus === 'active' &&
      activeSuperAdminCount <= 1
  );

  const toggleOverride = (key: keyof AdminModulePermissions) => {
    if (key === 'canManageUsers') return;
    const baseVal = draftBasePermissions[key];
    const currentVal = draftResolvedPermissions[key];
    const nextVal = !currentVal;
    setDraftOverrides((prev) => {
      const next = { ...prev };
      if (nextVal === baseVal) {
        delete next[key];
      } else {
        next[key] = nextVal;
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!selected || diffItems.length === 0) return;
    setSaving(true);
    setModalError(null);
    try {
      const res = await apiFetch('/api/v1/admin/users/permissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUid: selected.id,
          adminRole: draftRole,
          permissionOverrides: draftOverrides,
          assignedTownIds: draftTownScope,
          adminStatus: draftStatus,
          note: draftNote.trim(),
        }),
      });
      const data = (await res.json()) as {
        admin?: ManagedAdminRow;
        revokedSessions?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || t('saveError'));
      }
      setBanner(data.revokedSessions ? t('savedAndRevoked') : t('saved'));
      setSelected(null);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!selected) return;
    setRevoking(true);
    setModalError(null);
    try {
      const res = await apiFetch('/api/v1/admin/users/permissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUid: selected.id,
          action: 'revoke_sessions',
          note: draftNote.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || t('revokeError'));
      }
      setBanner(t('revoked'));
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : t('revokeError'));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-extrabold leading-[1.4] text-brand dark:text-blue-300">
              <ShieldCheck className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
              <span>{t('title')}</span>
            </h2>
            <p className="mt-0.5 text-xs font-medium leading-[1.4] text-muted">
              {t('subtitle')}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-full bg-info-surface px-2.5 py-1 text-xs font-extrabold tabular-nums text-brand dark:text-info">
            {t('adminCount', { count: admins.length })}
          </span>
        </div>

        {banner && (
          <div
            role="status"
            className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-success/25 bg-success-surface px-3 py-2 text-xs font-bold leading-[1.4] text-success"
          >
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label={t('dismiss')}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg hover:bg-surface/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/25 bg-danger-surface px-3 py-2 text-xs font-bold leading-[1.4] text-danger"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-danger/30 bg-surface px-3 text-xs font-extrabold text-danger hover:bg-danger-surface"
            >
              {t('retry')}
            </button>
          </div>
        )}

        <div className="mt-3 space-y-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle pl-9 pr-3 text-sm font-medium text-ink placeholder:text-muted focus:border-brand focus:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`min-h-[44px] shrink-0 rounded-full border px-3 text-xs font-extrabold leading-[1.4] ${
                roleFilter === 'all'
                  ? 'border-brand bg-brand text-white'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
              }`}
            >
              {t('filterAll')}
            </button>
            {ADMIN_ROLE_TEMPLATE_OPTIONS.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`min-h-[44px] shrink-0 rounded-full border px-3 text-xs font-extrabold leading-[1.4] ${
                  roleFilter === role
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
                }`}
              >
                {roleLabel(role)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {loading ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-xl border border-line bg-surface-subtle motion-reduce:animate-none"
              />
            ))
          ) : filteredAdmins.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-surface-subtle px-4 py-6 text-center text-xs font-semibold leading-[1.4] text-muted">
              {t('emptyList')}
            </div>
          ) : (
            filteredAdmins.map((row) => {
              const overrideCount = Object.keys(row.permissionOverrides || {}).length;
              const isSelf = actorUid && row.id === actorUid;
              return (
                <article
                  key={row.id}
                  className="rounded-xl border border-line bg-surface p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-extrabold leading-[1.4] text-ink">
                          {row.name || row.email || row.id}
                        </p>
                        {isSelf && (
                          <span className="rounded-full bg-accent-surface px-2 py-0.5 text-xs font-extrabold text-accent-ink">
                            {t('youBadge')}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 break-all text-xs font-medium text-muted">
                        {row.email || '—'}
                        {row.phone ? ` · ${row.phone}` : ''}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                        row.adminStatus === 'active'
                          ? 'bg-success-surface text-success'
                          : 'bg-danger-surface text-danger'
                      }`}
                    >
                      {row.adminStatus === 'active' ? t('statusActive') : t('statusSuspended')}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-extrabold text-brand dark:text-info">
                      <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{roleLabel(row.adminRole)}</span>
                    </span>
                    <span className="inline-flex items-center rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-bold tabular-nums text-ink-secondary">
                      {formatTownScope(
                        row.assignedTownIds,
                        t('allTowns'),
                        (count) => t('townCount', { count })
                      )}
                    </span>
                    {overrideCount > 0 && (
                      <span className="inline-flex items-center rounded-full bg-accent-surface px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-accent-ink">
                        {t('customCount', { count: overrideCount })}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                    <span className="text-xs font-medium tabular-nums text-muted">
                      {t('updatedLabel', { time: formatShortTimestamp(row.updatedAt || row.createdAt) })}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditor(row)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-brand bg-brand px-3.5 text-xs font-extrabold leading-[1.4] text-white hover:bg-brand-hover"
                    >
                      {t('editPermissions')}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>

      {/* Collapsible recent audit log */}
      <div className="rounded-2xl border border-line bg-surface">
        <button
          type="button"
          onClick={() => setAuditOpen((prev) => !prev)}
          aria-expanded={auditOpen}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-extrabold leading-[1.4] text-ink">
            <History className="h-4 w-4 shrink-0 text-brand dark:text-info" aria-hidden="true" />
            <span>{t('auditHeading')}</span>
            <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-bold tabular-nums text-muted">
              {auditLogs.length}
            </span>
          </span>
          {auditOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          )}
        </button>

        {auditOpen && (
          <div className="border-t border-line p-4">
            {auditLogs.length === 0 ? (
              <p className="text-xs font-medium leading-[1.4] text-muted">{t('auditEmpty')}</p>
            ) : (
              <ul className="space-y-2">
                {auditLogs.map((log) => (
                  <li
                    key={log.id}
                    className="rounded-xl border border-line bg-surface-subtle p-3 text-xs leading-[1.4]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-extrabold text-ink">
                        {log.action === 'ADMIN_SESSIONS_REVOKED'
                          ? t('auditRevoked')
                          : t('auditUpdated')}
                      </span>
                      <span className="font-medium tabular-nums text-muted">
                        {formatShortTimestamp(log.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 break-all font-medium text-ink-secondary">
                      {log.actorEmail || log.actorUid || '—'} → {log.targetEmail || log.targetUid || '—'}
                    </p>
                    {log.before && log.after && (
                      <p className="mt-1 font-semibold text-muted">
                        {String(log.before.adminRole || '')} ({String(log.before.adminStatus || '')}) →{' '}
                        {String(log.after.adminRole || '')} ({String(log.after.adminStatus || '')})
                      </p>
                    )}
                    {log.note && (
                      <p className="mt-1 italic text-ink-secondary">{log.note}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Edit Permissions Dialog */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={closeEditor}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-admin-permissions-title"
            className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-line bg-surface sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5">
              <div className="min-w-0">
                <h3
                  id="edit-admin-permissions-title"
                  className="truncate text-base font-extrabold leading-[1.4] text-ink"
                >
                  {selected.name || selected.email}
                </h3>
                <p className="break-all text-xs font-medium text-muted">{selected.email}</p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label={t('close')}
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-surface-subtle text-ink hover:bg-line"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-danger/25 bg-danger-surface px-3 py-2.5 text-xs font-bold leading-[1.4] text-danger"
                >
                  {modalError}
                </div>
              )}

              {(isTargetSelf || isTargetLastSuper) && (
                <div className="flex items-start gap-2 rounded-xl border border-accent/40 bg-accent-surface px-3 py-2.5 text-xs font-bold leading-[1.4] text-accent-ink">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isTargetSelf ? t('selfGuardNote') : t('lastSuperGuardNote')}</span>
                </div>
              )}

              {/* Role template */}
              <div>
                <label
                  htmlFor="admin-role-template"
                  className="block text-xs font-extrabold leading-[1.4] text-ink"
                >
                  {t('roleTemplateLabel')}
                </label>
                <select
                  id="admin-role-template"
                  value={draftRole}
                  disabled={isTargetSelf || isTargetLastSuper}
                  onChange={(e) => {
                    setDraftRole(e.target.value as AdminSubRole);
                    setDraftOverrides({});
                  }}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm font-semibold text-ink focus:border-brand focus:outline-none disabled:opacity-60"
                >
                  {ADMIN_ROLE_TEMPLATE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
                  {selected.adminRole === 'approver' && (
                    <option value="approver">{roleLabel('approver')}</option>
                  )}
                  {selected.adminRole === 'content_editor' && (
                    <option value="content_editor">{roleLabel('content_editor')}</option>
                  )}
                </select>
              </div>

              {/* Module permission toggles */}
              <div>
                <p className="text-xs font-extrabold leading-[1.4] text-ink">
                  {t('moduleAccessLabel')}
                </p>
                <div className="mt-2 space-y-2">
                  {ADMIN_PERMISSION_KEYS.map((key) => {
                    const isLocked = key === 'canManageUsers';
                    const isCustom =
                      !isLocked && Object.prototype.hasOwnProperty.call(draftOverrides, key);
                    const checked = Boolean(draftResolvedPermissions[key]);
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-subtle px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold leading-[1.4] text-ink">
                              {permissionLabel(key)}
                            </span>
                            {isLocked ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-info-surface px-2 py-0.5 text-xs font-extrabold text-brand dark:text-info">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                <span>{t('pillLocked')}</span>
                              </span>
                            ) : isCustom ? (
                              <span className="rounded-full bg-accent-surface px-2 py-0.5 text-xs font-extrabold text-accent-ink">
                                {t('pillCustom')}
                              </span>
                            ) : (
                              <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-bold text-muted">
                                {t('pillInherited')}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          aria-label={permissionLabel(key)}
                          disabled={isLocked}
                          onClick={() => toggleOverride(key)}
                          className={`inline-flex min-h-[44px] min-w-[68px] shrink-0 items-center justify-center rounded-xl border px-3 text-xs font-extrabold leading-[1.4] disabled:cursor-not-allowed disabled:opacity-60 ${
                            checked
                              ? 'border-success bg-success-surface text-success'
                              : 'border-line-strong bg-surface text-muted'
                          }`}
                        >
                          {checked ? t('stateOn') : t('stateOff')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Town Scope */}
              <div>
                <p className="text-xs font-extrabold leading-[1.4] text-ink">
                  {t('townScopeLabel')}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftAllTowns(true)}
                    className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-extrabold leading-[1.4] ${
                      draftAllTowns
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-surface text-ink-secondary'
                    }`}
                  >
                    {t('allTowns')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftAllTowns(false)}
                    className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-extrabold leading-[1.4] ${
                      !draftAllTowns
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-surface text-ink-secondary'
                    }`}
                  >
                    {t('selectedTowns')}
                  </button>
                </div>
                {!draftAllTowns && (
                  <input
                    type="text"
                    value={draftTownsText}
                    onChange={(e) => setDraftTownsText(e.target.value)}
                    placeholder={t('townSlugsPlaceholder')}
                    aria-label={t('townSlugsPlaceholder')}
                    className="mt-2 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm font-medium text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                  />
                )}
              </div>

              {/* Before -> After diff preview */}
              {diffItems.length > 0 && (
                <div className="rounded-xl border border-accent/40 bg-accent-surface p-3">
                  <p className="text-xs font-extrabold leading-[1.4] text-accent-ink">
                    {t('diffPreviewHeading')}
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs font-semibold leading-[1.4] text-accent-ink">
                    {diffItems.map((item) => (
                      <li key={item.label} className="break-words">
                        {item.label}: {item.from} → {item.to}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Audit Note */}
              <div>
                <label
                  htmlFor="admin-perm-audit-note"
                  className="block text-xs font-extrabold leading-[1.4] text-ink"
                >
                  {t('auditNoteLabel')}
                </label>
                <input
                  id="admin-perm-audit-note"
                  type="text"
                  maxLength={240}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder={t('auditNotePlaceholder')}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm font-medium text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                />
              </div>

              {/* Account actions */}
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  disabled={isTargetSelf || isTargetLastSuper}
                  onClick={() =>
                    setDraftStatus((prev) => (prev === 'active' ? 'suspended' : 'active'))
                  }
                  className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 text-xs font-extrabold leading-[1.4] disabled:cursor-not-allowed disabled:opacity-50 ${
                    draftStatus === 'active'
                      ? 'border-danger/30 bg-danger-surface text-danger'
                      : 'border-success/30 bg-success-surface text-success'
                  }`}
                >
                  {draftStatus === 'active' ? t('suspendButton') : t('reactivateButton')}
                </button>
                <button
                  type="button"
                  disabled={revoking || saving}
                  onClick={() => void handleRevokeSessions()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface-subtle px-3 text-xs font-extrabold leading-[1.4] text-ink hover:bg-line disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{revoking ? t('revoking') : t('revokeSessions')}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-subtle px-4 py-3">
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving || revoking}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-xs font-extrabold leading-[1.4] text-ink hover:bg-surface-subtle"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={saving || diffItems.length === 0}
                onClick={() => void handleSave()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-brand bg-brand px-4 text-xs font-extrabold leading-[1.4] text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? t('saving') : t('savePermissions')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
