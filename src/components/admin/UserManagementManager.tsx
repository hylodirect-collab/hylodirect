'use client';

import { TableSkeleton } from '@/components/common/HyloSkeletons';
import { StickyBar } from '@/components/common/StickyActionSystem';

import { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Store,
  Flag,
  ShieldAlert,
  CheckCircle2,
  Pencil,
  Check,
  X,
  Search,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { deleteAdminData, listAdminData, updateAdminData } from '@/lib/api/admin-client';
import { normalizeUserRoles, pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';

type UserRole = 'customer' | 'vendor' | 'runner' | 'admin';
type PageSize = 10 | 20 | 30;

interface ManagedUser {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: UserRole;
  roles?: UserRole[];
  adminRole?: string;
  cityId?: string;
  isFlagged?: boolean;
  flagReason?: string;
}

interface Props {
  onDataChanged?: () => void;
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  if (current > 3) pages.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let i = start; i <= end; i++) pages.push(i);
  if (current < total - 2) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function UserManagementManager({ onDataChanged }: Props) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [storeOwnersCount, setStoreOwnersCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'vendor' | 'admin' | 'flagged'>('all');
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoles, setEditRoles] = useState<UserRole[]>(['customer']);
  const [flaggingUserId, setFlaggingUserId] = useState<string | null>(null);
  const [flagReasonInput, setFlagReasonInput] = useState('');
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [userList, stores] = await Promise.all([
        listAdminData<ManagedUser>('users'),
        listAdminData<{ id: string }>('stores'),
      ]);

      setUsers(userList);

      const storesCount = stores.length;
      const vendorUsers = userList.filter((u) =>
        normalizeUserRoles({ role: u.role, roles: u.roles, adminRole: u.adminRole }).includes('vendor')
      ).length;
      setStoreOwnersCount(Math.max(vendorUsers, storesCount));
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load user accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, []);

  const getUserRoles = (u: ManagedUser) =>
    normalizeUserRoles({ role: u.role, roles: u.roles, adminRole: u.adminRole });

  const liveCustomersCount = useMemo(
    () => users.filter((u) => getUserRoles(u).includes('customer')).length,
    [users]
  );
  const adminUsersCount = useMemo(
    () => users.filter((u) => getUserRoles(u).includes('admin')).length,
    [users]
  );
  const flaggedCount = useMemo(() => users.filter((u) => Boolean(u.isFlagged)).length, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const roles = getUserRoles(u);
      if (roleFilter === 'flagged' && !u.isFlagged) return false;
      if (roleFilter === 'customer' && !roles.includes('customer')) return false;
      if (roleFilter === 'vendor' && !roles.includes('vendor')) return false;
      if (roleFilter === 'admin' && !roles.includes('admin')) return false;
      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedUsers = filteredUsers.slice(startIndex, startIndex + pageSize);

  const updateSearchQuery = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };
  const updateRoleFilter = (value: typeof roleFilter) => {
    setRoleFilter(value);
    setCurrentPage(1);
  };
  const updatePageSize = (value: PageSize) => {
    setPageSize(value);
    setCurrentPage(1);
  };

  const startEditingUser = (u: ManagedUser) => {
    setFlaggingUserId(null);
    setDeletingUserId(null);
    setEditingUserId(u.id);
    setEditName(u.name || '');
    setEditPhone(u.phone || '');
    setEditRoles(getUserRoles(u));
  };

  const toggleEditRole = (role: UserRole) => {
    setEditRoles((prev) => {
      if (prev.includes(role)) {
        return prev.length > 1 ? prev.filter((r) => r !== role) : prev;
      }
      return sortRoles([...prev, role]);
    });
  };

  const saveUserEdit = async (userId: string) => {
    if (editRoles.length === 0) return;
    setBusyUserId(userId);
    try {
      await updateAdminData('users', userId, {
        name: editName.trim(),
        phone: editPhone.trim(),
        role: pickPrimaryRole(editRoles),
        roles: sortRoles(editRoles),
        updatedAt: new Date().toISOString(),
      });
      setEditingUserId(null);
      setToast('User permissions & profile updated (active sessions revoked).');
      await loadData();
      onDataChanged?.();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update user profile.');
    } finally {
      setBusyUserId(null);
    }
  };

  const openFlagPrompt = (u: ManagedUser) => {
    setDeletingUserId(null);
    if (u.isFlagged) {
      setBusyUserId(u.id);
      updateAdminData('users', u.id, {
        isFlagged: false,
        flagReason: '',
        updatedAt: new Date().toISOString(),
      })
        .then(async () => {
          setToast(`Cleared flag on ${u.name || u.email || u.id}.`);
          await loadData();
          onDataChanged?.();
        })
        .catch((updateError: unknown) =>
          setError(updateError instanceof Error ? updateError.message : 'Could not clear the user flag.')
        )
        .finally(() => setBusyUserId(null));
      return;
    }
    setFlaggingUserId(u.id);
    setFlagReasonInput(u.flagReason || 'Suspicious order / verification pending');
  };

  const confirmFlagUser = async (u: ManagedUser) => {
    setBusyUserId(u.id);
    try {
      await updateAdminData('users', u.id, {
        isFlagged: true,
        flagReason: flagReasonInput.trim() || 'Flagged by Admin',
        updatedAt: new Date().toISOString(),
      });
      setFlaggingUserId(null);
      setFlagReasonInput('');
      setToast(`Flagged ${u.name || u.email || u.id} for review.`);
      await loadData();
      onDataChanged?.();
    } catch (flagError) {
      setError(flagError instanceof Error ? flagError.message : 'Could not flag this user.');
    } finally {
      setBusyUserId(null);
    }
  };

  const confirmDeleteUser = async (u: ManagedUser) => {
    if (u.role === 'admin') return;
    setBusyUserId(u.id);
    try {
      await deleteAdminData('users', u.id);
      setDeletingUserId(null);
      setToast(`Removed user profile "${u.name || u.email || u.id}".`);
      await loadData();
      onDataChanged?.();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not remove user profile.');
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Read-Only Registered Accounts Summary */}
      <div>
        <h2 className="mb-2 text-xs font-bold tracking-wide text-slate-700 uppercase">
          Registered Accounts Summary
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex items-center gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-3 shadow-2xs">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#1E3A8A] shadow-2xs">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-[11px] font-medium text-slate-600">
                Customers
              </span>
              <span className="block text-base font-extrabold text-slate-900 tabular-nums">
                {liveCustomersCount} <span className="text-xs font-bold text-[#1E3A8A]">Live</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-3 shadow-2xs">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#F59E0B] shadow-2xs">
              <Store className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-[11px] font-medium text-slate-600">
                Store Owners (SO)
              </span>
              <span className="block text-base font-extrabold text-slate-900 tabular-nums">
                {storeOwnersCount} <span className="text-xs font-bold text-amber-700">Live</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Search, Role Filters & Export */}
      <StickyBar position="inline-top" ariaLabel="User directory search and filters" className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => updateSearchQuery(e.target.value)}
              placeholder="Search by name, phone, email, or UID..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-10 text-xs text-slate-900 shadow-2xs focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={filteredUsers.length === 0}
            onClick={() => {
              const rows = [
                ['uid', 'name', 'email', 'phone', 'roles', 'flagged'],
                ...filteredUsers.map((u) => [
                  u.id,
                  u.name || '',
                  u.email || '',
                  u.phone || '',
                  getUserRoles(u).join('|'),
                  u.isFlagged ? 'true' : 'false',
                ]),
              ];
              const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'hylodirect-users.csv';
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
          >
            Export CSV
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateRoleFilter('all')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                roleFilter === 'all'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All ({users.length})
            </button>
            <button
              type="button"
              onClick={() => updateRoleFilter('customer')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                roleFilter === 'customer'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Customers ({liveCustomersCount})
            </button>
            <button
              type="button"
              onClick={() => updateRoleFilter('vendor')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                roleFilter === 'vendor'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              SOs ({users.filter((u) => getUserRoles(u).includes('vendor')).length})
            </button>
            <button
              type="button"
              onClick={() => updateRoleFilter('admin')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                roleFilter === 'admin'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Admins ({adminUsersCount})
            </button>
            <button
              type="button"
              onClick={() => updateRoleFilter('flagged')}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                roleFilter === 'flagged'
                  ? 'bg-rose-600 text-white'
                  : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              <Flag className="h-3 w-3" />
              Flagged ({flaggedCount})
            </button>
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] shadow-2xs">
            <span className="px-1.5 font-semibold text-slate-500">Show:</span>
            {([10, 20, 30] as PageSize[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => updatePageSize(size)}
                className={`rounded-lg px-2 py-1 font-bold tabular-nums transition ${
                  pageSize === size
                    ? 'bg-blue-50 text-[#1E3A8A] ring-1 ring-[#1E3A8A]/30'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      </StickyBar>

      {/* User Directory Cards */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No users match your filter.
        </div>
      ) : (
        <>
          <div className="space-y-2.5">
            {paginatedUsers.map((u) => {
              const isEditing = editingUserId === u.id;
              const isFlagging = flaggingUserId === u.id;
              const isDeleting = deletingUserId === u.id;
              const isBusy = busyUserId === u.id;
              const userRoles = getUserRoles(u);

              return (
                <div
                  key={u.id}
                  className={`rounded-2xl border bg-white p-3.5 shadow-2xs transition ${
                    u.isFlagged ? 'border-rose-300 bg-rose-50/15' : 'border-slate-200'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Full name"
                          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="Phone number"
                          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                        <span className="text-[11px] font-bold text-slate-600">Assigned roles:</span>
                        {(
                          [
                            ['customer', 'Customer'],
                            ['vendor', 'Store Owner'],
                            ['admin', 'Admin'],
                            ['runner', 'Runner'],
                          ] as Array<[UserRole, string]>
                        ).map(([roleKey, roleTitle]) => (
                          <label
                            key={roleKey}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                          >
                            <input
                              type="checkbox"
                              checked={editRoles.includes(roleKey)}
                              onChange={() => toggleEditRole(roleKey)}
                              className="h-3.5 w-3.5 accent-[#1E3A8A]"
                            />
                            <span>{roleTitle}</span>
                          </label>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => saveUserEdit(u.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingUserId(null)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {u.name || u.email || u.phone || u.id}
                            </p>
                            {userRoles.map((r) => (
                              <span
                                key={r}
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  r === 'admin'
                                    ? 'bg-[#1E3A8A] text-[#F59E0B]'
                                    : r === 'vendor'
                                      ? 'bg-amber-100 text-amber-900'
                                      : r === 'runner'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-blue-50 text-[#1E3A8A]'
                                }`}
                              >
                                {r === 'vendor'
                                  ? 'Store Owner (SO)'
                                  : r === 'admin'
                                    ? 'Admin'
                                    : r === 'runner'
                                      ? 'Runner'
                                      : 'Customer'}
                              </span>
                            ))}
                            {u.isFlagged ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">
                                <ShieldAlert className="h-3 w-3" />
                                Flagged
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                                Active
                              </span>
                            )}
                          </div>
                          <p className="mt-1 truncate text-xs text-slate-500">
                            {[u.phone, u.email, `UID: ${u.id.slice(0, 12)}`].filter(Boolean).join(' • ')}
                          </p>
                          {u.isFlagged && u.flagReason && (
                            <p className="mt-1 text-[11px] font-medium text-rose-700">
                              {u.flagReason}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startEditingUser(u)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Pencil className="h-3 w-3 text-slate-500" />
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openFlagPrompt(u)}
                            className={
                              u.isFlagged
                                ? 'inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50'
                                : 'inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-50'
                            }
                          >
                            <Flag className="h-3 w-3" />
                            {u.isFlagged ? 'Unflag' : 'Flag'}
                          </button>

                          {u.role !== 'admin' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setFlaggingUserId(null);
                                setDeletingUserId(isDeleting ? null : u.id);
                              }}
                              aria-label={`Delete user ${u.name || u.email || u.id}`}
                              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span className="hidden sm:inline">Delete</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isFlagging && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
                          <input
                            value={flagReasonInput}
                            onChange={(e) => setFlagReasonInput(e.target.value)}
                            placeholder="Reason for flagging user..."
                            className="min-w-[180px] flex-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => confirmFlagUser(u)}
                            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            Confirm Flag
                          </button>
                          <button
                            type="button"
                            onClick={() => setFlaggingUserId(null)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {isDeleting && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                          <p className="text-xs font-medium text-slate-700">
                            Delete this user profile? Past orders remain preserved for audit.
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDeletingUserId(null)}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => confirmDeleteUser(u)}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              {isBusy ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Numbered Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-2xs">
            <span className="font-medium text-slate-600 tabular-nums">
              Showing {startIndex + 1}–{Math.min(startIndex + pageSize, filteredUsers.length)} of{' '}
              {filteredUsers.length}
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>

              {getPageNumbers(safePage, totalPages).map((item, i) =>
                item === 'ellipsis' ? (
                  <span key={`e-${i}`} className="px-1 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCurrentPage(item)}
                    className={`min-w-[26px] rounded-lg px-2 py-1 text-xs font-bold tabular-nums transition ${
                      item === safePage
                        ? 'border border-[#1E3A8A] bg-blue-50 text-[#1E3A8A]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 font-semibold text-[#1E3A8A] hover:bg-blue-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
