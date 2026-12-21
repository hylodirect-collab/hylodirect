'use client';

import { TableSkeleton } from '@/components/common/HyloSkeletons';
import { StickyBar } from '@/components/common/StickyActionSystem';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
  Download,
  MoreVertical,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { deleteAdminData, updateAdminData } from '@/lib/api/admin-client';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { AdminRecoveryPanel } from '@/components/admin/AdminRecoveryPanel';
import { ADMIN_ROLE_LABELS } from '@/lib/auth/promo-rbac';
import { normalizeUserRoles, pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import type { AdminSubRole } from '@/types/promotional-offers';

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
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [canManageUsers, setCanManageUsers] = useState(true);
  const [storeOwnersCount, setStoreOwnersCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'vendor' | 'admin' | 'subadmin' | 'flagged'>('all');
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoles, setEditRoles] = useState<UserRole[]>(['customer']);
  const [editAdminRole, setEditAdminRole] = useState<AdminSubRole>('moderation_admin');
  const [flaggingUserId, setFlaggingUserId] = useState<string | null>(null);
  const [flagReasonInput, setFlagReasonInput] = useState('');
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [openMenuUserId, setOpenMenuUserId] = useState<string | null>(null);

  // Provisioning new Customer / Store Owner / Sub-Admin
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [provisionType, setProvisionType] = useState<'customer' | 'vendor' | 'subadmin'>('customer');
  const [provName, setProvName] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provPhone, setProvPhone] = useState('');
  const [provCityId, setProvCityId] = useState('shiggaon');
  const [provStatus, setProvStatus] = useState<'active' | 'flagged'>('active');
  const [provSubRole, setProvSubRole] = useState<AdminSubRole>('moderation_admin');
  const [provStoreName, setProvStoreName] = useState('');
  const [provStoreVertical, setProvStoreVertical] = useState('Grocery & Kirana');
  const [provStoreAddress, setProvStoreAddress] = useState('');
  const [provStoreUpi, setProvStoreUpi] = useState('');
  const [provAutoApproveStore, setProvAutoApproveStore] = useState(true);
  const [provisioning, setProvisioning] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchQuery.trim().toLowerCase()), 260);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const loadData = useCallback(
    async (cursor?: string | null) => {
      if (cursor) setLoadingMore(true);
      else setLoading(true);
      try {
        const qs = new URLSearchParams({ limit: '15', role: roleFilter });
        if (cursor) qs.set('cursor', cursor);
        const res = await apiFetch(`/api/v1/admin/users?${qs.toString()}`);
        const data = (await res.json()) as {
          items?: ManagedUser[];
          nextCursor?: string | null;
          hasMore?: boolean;
          callerPermissions?: { canManageUsers?: boolean };
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not load user accounts.');

        const fetched = data.items || [];
        setUsers((prev) => (cursor ? [...prev, ...fetched] : fetched));
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
        if (data.callerPermissions) {
          setCanManageUsers(Boolean(data.callerPermissions.canManageUsers));
        }
        setStoreOwnersCount((prevCount) => {
          const base = cursor ? prevCount : 0;
          const vendors = fetched.filter((u) =>
            normalizeUserRoles({ role: u.role, roles: u.roles, adminRole: u.adminRole }).includes('vendor')
          ).length;
          return cursor ? base + vendors : vendors;
        });
        setError(null);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Could not load user accounts.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [roleFilter]
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
    const q = debouncedQuery;
    return users.filter((u) => {
      const roles = getUserRoles(u);
      if (roleFilter === 'flagged' && !u.isFlagged) return false;
      if (roleFilter === 'customer' && !roles.includes('customer')) return false;
      if (roleFilter === 'vendor' && !roles.includes('vendor')) return false;
      if (roleFilter === 'admin' && !roles.includes('admin')) return false;
      if (roleFilter === 'subadmin' && (!roles.includes('admin') || !u.adminRole || u.adminRole === 'super_admin')) {
        return false;
      }
      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, debouncedQuery]);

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
    setEditAdminRole((u.adminRole as AdminSubRole) || 'moderation_admin');
  };

  const handleProvisionAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setToast(null);
    setProvisioning(true);
    try {
      const res = await apiFetch('/api/v1/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType: provisionType,
          name: provName.trim(),
          email: provEmail.trim(),
          phone: provPhone.trim(),
          cityId: provCityId.trim() || 'shiggaon',
          initialStatus: provStatus,
          ...(provisionType === 'subadmin' ? { adminRole: provSubRole } : {}),
          ...(provisionType === 'vendor'
            ? {
                storeNameEn: provStoreName.trim(),
                storeCategory: provStoreVertical,
                addressLine: provStoreAddress.trim(),
                upiId: provStoreUpi.trim(),
                autoApproveStore: provAutoApproveStore,
              }
            : {}),
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.error || 'Could not create account.');
      setToast(data.message || 'Account created & audited.');
      setProvName('');
      setProvEmail('');
      setProvPhone('');
      setProvStoreName('');
      setProvStoreAddress('');
      setProvStoreUpi('');
      setProvisionOpen(false);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Provisioning failed.');
    } finally {
      setProvisioning(false);
    }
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
        ...(editRoles.includes('admin') ? { adminRole: editAdminRole } : {}),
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
    <div className="space-y-3.5" onClick={() => openMenuUserId && setOpenMenuUserId(null)}>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Compact Header Toolbar + Summary */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-slate-950 sm:text-base">
              Users &amp; Sub-Admins
            </h2>
            <p className="truncate text-xs text-slate-500">
              {liveCustomersCount} Customers · {storeOwnersCount} SOs · {adminUsersCount} Admins · {flaggedCount} Flagged
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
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
              aria-label="Export Users CSV"
              title="Export CSV"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
            </button>
            {canManageUsers && (
              <button
                type="button"
                onClick={() => setProvisionOpen((o) => !o)}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] shadow-2xs hover:bg-[#14295F]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{provisionOpen ? 'Close' : '+ Add'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {provisionOpen && canManageUsers && (
        <form
          onSubmit={handleProvisionAccount}
          className="space-y-3.5 rounded-2xl border border-[#1E3A8A]/25 bg-white p-4 shadow-sm"
        >
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: 'customer', label: 'Customer' },
                { id: 'vendor', label: 'Store Owner' },
                { id: 'subadmin', label: 'Sub-Admin' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setProvisionType(t.id)}
                className={`min-h-[40px] rounded-lg text-xs font-extrabold transition ${
                  provisionType === t.id
                    ? 'bg-[#1E3A8A] text-[#F59E0B] shadow-2xs'
                    : 'text-slate-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              value={provName}
              onChange={(e) => setProvName(e.target.value)}
              placeholder="Full Name *"
              className="min-h-[42px] rounded-xl border border-slate-200 px-3 text-xs text-slate-900"
            />
            <input
              required
              type="email"
              value={provEmail}
              onChange={(e) => setProvEmail(e.target.value)}
              placeholder="Email Address *"
              className="min-h-[42px] rounded-xl border border-slate-200 px-3 text-xs text-slate-900"
            />
            <input
              value={provPhone}
              onChange={(e) => setProvPhone(e.target.value)}
              placeholder="10-digit Mobile (+91 optional)"
              className="min-h-[42px] rounded-xl border border-slate-200 px-3 text-xs text-slate-900"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={provCityId}
                onChange={(e) => setProvCityId(e.target.value)}
                placeholder="Town (shiggaon)"
                className="min-h-[42px] rounded-xl border border-slate-200 px-3 text-xs text-slate-900"
              />
              <BrandedSelectField
                value={provStatus}
                onChange={(status) => setProvStatus(status as 'active' | 'flagged')}
                aria-label="Initial status"
                title="Initial status"
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'flagged', label: 'Flagged' },
                ]}
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800"
              />
            </div>
          </div>

          {provisionType === 'subadmin' && (
            <div className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/50 p-3">
              <label className="block text-xs font-extrabold text-[#1E3A8A]">
                Scoped Sub-Admin Permission Role
              </label>
              <BrandedSelectField
                value={provSubRole}
                onChange={(role) => setProvSubRole(role as AdminSubRole)}
                title="Scoped Sub-Admin Permission Role"
                searchable
                options={[
                  { value: 'moderation_admin', label: 'Moderation Only (Products, Banners, Combos)' },
                  { value: 'store_ops_admin', label: 'Store Onboarding & Order Ops' },
                  { value: 'catalog_admin', label: 'Catalogue Manager (Master SKUs & Categories)' },
                  { value: 'approver', label: 'Approver (Stores + Products + Offers)' },
                  { value: 'settings_admin', label: 'Platform Settings Admin' },
                  { value: 'marketing_admin', label: 'Marketing Admin (Offers Drafts)' },
                  { value: 'analyst', label: 'Analyst (Read-Only Oversight)' },
                ]}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900"
              />
              <p className="text-xs text-slate-600">
                Sub-Admins cannot alter Super Admin accounts or access permissions outside their scope.
              </p>
            </div>
          )}

          {provisionType === 'vendor' && (
            <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
              <p className="text-xs font-extrabold text-amber-900">Linked Store Profile</p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  value={provStoreName}
                  onChange={(e) => setProvStoreName(e.target.value)}
                  placeholder="Store / Hotel Name (e.g. Sri Annapoorna Tiffins)"
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
                <BrandedSelectField
                  value={provStoreVertical}
                  onChange={setProvStoreVertical}
                  title="Store category"
                  options={[
                    { value: 'Grocery & Kirana', label: 'Kirana & Groceries' },
                    { value: 'Hotels & Tiffins', label: 'Hotels & Tiffins' },
                    { value: 'Dairy & Bakery', label: 'Dairy & Bakery' },
                    { value: 'Farm Fresh Produce', label: 'Farm Fresh Produce' },
                    { value: 'Pharmacy & Wellness', label: 'Pharmacy & Health' },
                    { value: 'Hardware & Electricals', label: 'Hardware & Electricals' },
                    { value: 'Stationery & Books', label: 'Stationery & Books' },
                    { value: 'Home & Kitchen', label: 'Home & General' },
                  ]}
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800"
                />
                <input
                  value={provStoreAddress}
                  onChange={(e) => setProvStoreAddress(e.target.value)}
                  placeholder="Shop Address in Town"
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
                <input
                  value={provStoreUpi}
                  onChange={(e) => setProvStoreUpi(e.target.value)}
                  placeholder="Store UPI ID (e.g. shop@ybl)"
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={provAutoApproveStore}
                  onChange={(e) => setProvAutoApproveStore(e.target.checked)}
                  className="h-4 w-4 accent-[#1E3A8A]"
                />
                <span>Approve store immediately (ready for catalogue setup)</span>
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setProvisionOpen(false)}
              className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={provisioning}
              className="min-h-[40px] rounded-xl bg-[#10B981] px-4 text-xs font-extrabold text-white disabled:opacity-50"
            >
              {provisioning ? 'Provisioning...' : 'Create Account'}
            </button>
          </div>
        </form>
      )}

      {/* Compact Search + Dropdown Filters */}
      <StickyBar position="inline-top" ariaLabel="User directory search and filters">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => updateSearchQuery(e.target.value)}
              placeholder="Search name, phone, email, or UID..."
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pr-9 pl-9 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear user search"
                onClick={() => updateSearchQuery('')}
                className="absolute top-1/2 right-1 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:shrink-0 sm:items-center">
            <BrandedSelectField
              value={roleFilter}
              aria-label="Filter accounts by role"
              onChange={(role) => updateRoleFilter(role as typeof roleFilter)}
              title="Filter accounts by role"
              options={[
                { value: 'all', label: `All Roles (${users.length})` },
                { value: 'customer', label: `Customers (${liveCustomersCount})` },
                { value: 'vendor', label: `Store Owners (${storeOwnersCount})` },
                { value: 'admin', label: `Admins (${adminUsersCount})` },
                {
                  value: 'subadmin',
                  label: `Sub-Admins (${users.filter((u) => getUserRoles(u).includes('admin') && u.adminRole && u.adminRole !== 'super_admin').length})`,
                },
                { value: 'flagged', label: `Flagged (${flaggedCount})` },
              ]}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800"
            />

            <BrandedSelectField
              value={String(pageSize)}
              aria-label="Accounts per page"
              onChange={(size) => updatePageSize(Number(size) as PageSize)}
              title="Accounts per page"
              options={[
                { value: '10', label: 'Show: 10' },
                { value: '20', label: 'Show: 20' },
                { value: '30', label: 'Show: 30' },
              ]}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800"
            />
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
                          className="min-w-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="Phone number"
                          className="min-w-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                        <span className="text-xs font-bold text-slate-600">Assigned roles:</span>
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
                        {editRoles.includes('admin') && (
                          <BrandedSelectField
                            value={editAdminRole}
                            onChange={(role) => setEditAdminRole(role as AdminSubRole)}
                            aria-label="Admin sub-role"
                            title="Admin sub-role"
                            searchable
                            options={(Object.keys(ADMIN_ROLE_LABELS) as AdminSubRole[]).map((key) => ({
                              value: key,
                              label: ADMIN_ROLE_LABELS[key],
                            }))}
                            className="ml-auto rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-[#1E3A8A]"
                          />
                        )}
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
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="break-words text-sm font-extrabold text-slate-950">
                              {u.name || u.email || u.phone || u.id}
                            </p>
                            {userRoles.map((r) => (
                              <span
                                key={r}
                                className={`rounded-full px-2 py-0.5 text-xs font-bold ${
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
                                  ? 'Store Owner'
                                  : r === 'admin'
                                    ? u.adminRole && ADMIN_ROLE_LABELS[u.adminRole as AdminSubRole]
                                      ? ADMIN_ROLE_LABELS[u.adminRole as AdminSubRole]
                                      : 'Admin'
                                    : r === 'runner'
                                      ? 'Runner'
                                      : 'Customer'}
                              </span>
                            ))}
                            {u.isFlagged ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">
                                <ShieldAlert className="h-3 w-3" />
                                Flagged
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                                Active
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                            {u.phone && <span className="font-semibold text-slate-800">{u.phone}</span>}
                            {u.email && <span className="break-all">{u.email}</span>}
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(u.id);
                                setToast(`Copied UID: ${u.id}`);
                              }}
                              title="Tap to copy full UID"
                              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-bold text-slate-600 hover:bg-slate-200"
                            >
                              UID: {u.id.slice(0, 8)}…
                            </button>
                          </div>
                          {u.isFlagged && u.flagReason && (
                            <p className="text-xs font-medium text-rose-700">
                              {u.flagReason}
                            </p>
                          )}
                        </div>

                        <div
                          className="relative flex shrink-0 items-center gap-1.5 self-end sm:self-start"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setOpenMenuUserId(null);
                              startEditingUser(u);
                            }}
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#1E3A8A] hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`More actions for ${u.name || u.email || u.id}`}
                            aria-expanded={openMenuUserId === u.id}
                            onClick={() =>
                              setOpenMenuUserId(openMenuUserId === u.id ? null : u.id)
                            }
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {openMenuUserId === u.id && (
                            <div className="absolute top-11 right-0 z-30 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setOpenMenuUserId(null);
                                  openFlagPrompt(u);
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50"
                              >
                                <Flag className="h-3.5 w-3.5 text-amber-600" />
                                <span>{u.isFlagged ? 'Unflag Account' : 'Flag Account'}</span>
                              </button>
                              {u.role !== 'admin' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setOpenMenuUserId(null);
                                    setFlaggingUserId(null);
                                    setDeletingUserId(isDeleting ? null : u.id);
                                  }}
                                  className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-left text-xs font-bold text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete Account</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {isFlagging && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
                          <input
                            value={flagReasonInput}
                            onChange={(e) => setFlagReasonInput(e.target.value)}
                            placeholder="Reason for flagging user..."
                            className="min-w-[180px] flex-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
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
                          {editRoles.includes('admin') && (
                          <BrandedSelectField
                            value={editAdminRole}
                            onChange={(role) => setEditAdminRole(role as AdminSubRole)}
                            aria-label="Admin sub-role"
                            title="Admin sub-role"
                            searchable
                            options={(Object.keys(ADMIN_ROLE_LABELS) as AdminSubRole[]).map((key) => ({
                              value: key,
                              label: ADMIN_ROLE_LABELS[key],
                            }))}
                            className="ml-auto rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-[#1E3A8A]"
                          />
                        )}
                      </div>
                      )}

                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <ConfirmModal
            open={Boolean(deletingUserId)}
            onClose={() => setDeletingUserId(null)}
            onConfirm={() => {
              const target = users.find((x) => x.id === deletingUserId);
              if (target) return confirmDeleteUser(target);
            }}
            busy={Boolean(deletingUserId && busyUserId === deletingUserId)}
            severity="irreversible"
            requireTwoStep
            requiredTypedText="DELETE"
            title={`Delete user account "${
              users.find((x) => x.id === deletingUserId)?.name ||
              users.find((x) => x.id === deletingUserId)?.email ||
              deletingUserId ||
              ''
            }"?`}
            entityName={users.find((x) => x.id === deletingUserId)?.email}
            description="Removing this user revokes active sessions permanently. Past orders and audit logs remain preserved."
            confirmLabel="Delete User Account"
          />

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
          {hasMore && nextCursor && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadData(nextCursor)}
              className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white text-xs font-extrabold text-[#1E3A8A] shadow-2xs hover:bg-slate-50 disabled:opacity-50"
            >
              {loadingMore ? 'Loading more users...' : 'Load More Users'}
            </button>
          )}
        </>
      )}

      {canManageUsers && <AdminRecoveryPanel />}
    </div>
  );
}
