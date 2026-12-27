'use client';

import { TableSkeleton } from '@/components/common/HyloSkeletons';
import { StickyBar } from '@/components/common/StickyActionSystem';
import { AdminListPaginator, type AdminPageSize } from '@/components/admin/AdminListPaginator';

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

export function UserManagementManager({ onDataChanged }: Props) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [canManageUsers, setCanManageUsers] = useState(true);
  const [summaryCounts, setSummaryCounts] = useState<{
    total: number;
    customers: number;
    vendors: number;
    admins: number;
    flagged: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'vendor' | 'admin' | 'subadmin' | 'flagged'>('all');
  const [pageSize, setPageSize] = useState<AdminPageSize>(10);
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
  const [overflowUser, setOverflowUser] = useState<ManagedUser | null>(null);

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
        const qs = new URLSearchParams({ limit: '20', role: roleFilter });
        if (cursor) qs.set('cursor', cursor);
        const res = await apiFetch(`/api/v1/admin/users?${qs.toString()}`);
        const data = (await res.json()) as {
          items?: ManagedUser[];
          nextCursor?: string | null;
          hasMore?: boolean;
          summaryCounts?: {
            total: number;
            customers: number;
            vendors: number;
            admins: number;
            flagged: number;
          };
          callerPermissions?: { canManageUsers?: boolean };
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not load user accounts.');

        const fetched = data.items || [];
        setUsers((prev) => {
          const map = new Map<string, ManagedUser>();
          for (const item of cursor ? prev : []) {
            map.set(item.id, item);
          }
          for (const item of fetched) {
            map.set(item.id, item);
          }
          return Array.from(map.values());
        });
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
        if (data.summaryCounts) setSummaryCounts(data.summaryCounts);
        if (data.callerPermissions) {
          setCanManageUsers(Boolean(data.callerPermissions.canManageUsers));
        }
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
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const getUserRoles = (u: ManagedUser) =>
    normalizeUserRoles({ role: u.role, roles: u.roles, adminRole: u.adminRole });

  const liveCustomersCount = useMemo(
    () => summaryCounts?.customers ?? users.filter((u) => getUserRoles(u).includes('customer')).length,
    [summaryCounts, users]
  );
  const storeOwnersCount = useMemo(
    () => summaryCounts?.vendors ?? users.filter((u) => getUserRoles(u).includes('vendor')).length,
    [summaryCounts, users]
  );
  const adminUsersCount = useMemo(
    () => summaryCounts?.admins ?? users.filter((u) => getUserRoles(u).includes('admin')).length,
    [summaryCounts, users]
  );
  const flaggedCount = useMemo(
    () => summaryCounts?.flagged ?? users.filter((u) => Boolean(u.isFlagged)).length,
    [summaryCounts, users]
  );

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

  const updateSearchQuery = (value: string) => {
    setCurrentPage(1);
    setSearchQuery(value);
  };
  const updateRoleFilter = (value: typeof roleFilter) => {
    setCurrentPage(1);
    setRoleFilter(value);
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
    setError(null);
    setToast(null);
    try {
      await deleteAdminData('users', u.id);
      setDeletingUserId(null);
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      setToast(`Deleted account "${u.name || u.email || u.id}" from Auth & Firestore.`);
      await loadData();
      onDataChanged?.();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete user account.');
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="space-y-3.5">
      {error && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Compact Header Toolbar + Summary */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 sm:text-base">
              Users &amp; Sub-Admins
            </h2>
            <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>{liveCustomersCount} Cust</span>
              <span>· {storeOwnersCount} SO</span>
              <span>· {adminUsersCount} Admin</span>
              <span>· {flaggedCount} Flagged</span>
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
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45"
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
          className="space-y-3.5 rounded-2xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-white dark:bg-slate-900 p-4 shadow-sm"
        >
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-1">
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
                    : 'text-slate-700 dark:text-slate-300'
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
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              required
              type="email"
              value={provEmail}
              onChange={(e) => setProvEmail(e.target.value)}
              placeholder="Email Address *"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              value={provPhone}
              onChange={(e) => setProvPhone(e.target.value)}
              placeholder="10-digit Mobile (+91 optional)"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={provCityId}
                onChange={(e) => setProvCityId(e.target.value)}
                placeholder="Town (shiggaon)"
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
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
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>

          {provisionType === 'subadmin' && (
            <div className="space-y-1.5 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/50 p-3">
              <label className="block text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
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
                className="min-h-[42px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Sub-Admins cannot alter Super Admin accounts or access permissions outside their scope.
              </p>
            </div>
          )}

          {provisionType === 'vendor' && (
            <div className="space-y-2.5 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/30 p-3">
              <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">Linked Store Profile</p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  value={provStoreName}
                  onChange={(e) => setProvStoreName(e.target.value)}
                  placeholder="Store / Hotel Name (e.g. Sri Annapoorna Tiffins)"
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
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
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-800 dark:text-slate-200"
                />
                <input
                  value={provStoreAddress}
                  onChange={(e) => setProvStoreAddress(e.target.value)}
                  placeholder="Shop Address in Town"
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  value={provStoreUpi}
                  onChange={(e) => setProvStoreUpi(e.target.value)}
                  placeholder="Store UPI ID (e.g. shop@ybl)"
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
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
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 px-4 text-xs font-bold text-slate-600 dark:text-slate-300"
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
              className="min-h-[42px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pr-9 pl-9 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear user search"
                onClick={() => updateSearchQuery('')}
                className="absolute top-1/2 right-1 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center">
            <BrandedSelectField
              value={roleFilter}
              aria-label="Filter accounts by role"
              onChange={(role) => updateRoleFilter(role as typeof roleFilter)}
              title="Filter accounts by role"
              options={[
                { value: 'all', label: `All Roles (${summaryCounts?.total ?? users.length})` },
                { value: 'customer', label: `Customers (${liveCustomersCount})` },
                { value: 'vendor', label: `Store Owners (${storeOwnersCount})` },
                { value: 'admin', label: `Admins (${adminUsersCount})` },
                {
                  value: 'subadmin',
                  label: `Sub-Admins (${users.filter((u) => getUserRoles(u).includes('admin') && u.adminRole && u.adminRole !== 'super_admin').length})`,
                },
                { value: 'flagged', label: `Flagged (${flaggedCount})` },
              ]}
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-800 dark:text-slate-200"
            />
          </div>
        </div>
      </StickyBar>

      {/* User Directory Cards */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No users match your filter.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="min-h-[220px] max-h-[calc(100dvh-19rem)] flex-1 space-y-2.5 overflow-y-auto touch-pan-y pr-0.5">
            {(() => {
              const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
              const safePage = Math.min(currentPage, totalPages);
              const startIdx = (safePage - 1) * pageSize;
              return filteredUsers.slice(startIdx, startIdx + pageSize);
            })().map((u) => {
              const isEditing = editingUserId === u.id;
              const isFlagging = flaggingUserId === u.id;
              const isBusy = busyUserId === u.id;
              const userRoles = getUserRoles(u);

              return (
                <div
                  key={u.id}
                  className={`rounded-2xl border bg-white dark:bg-slate-900 p-3.5 shadow-2xs transition ${
                    u.isFlagged ? 'border-rose-300 dark:border-rose-700/60 bg-rose-50/15 dark:bg-rose-950/35' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Full name"
                          className="min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
                        />
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="Phone number"
                          className="min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Assigned roles:</span>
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
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200"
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
                            className="ml-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300"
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
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {/* Row 1: Avatar + Name + Status on left | Compact Edit + Overflow on right */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1E3A8A]/10 dark:bg-blue-500/15 text-[11px] font-extrabold text-[#1E3A8A] dark:text-blue-300"
                          >
                            {((u.name || u.email || 'U').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || 'U').toUpperCase()}
                          </span>
                          <div className="flex min-w-0 flex-1 items-center gap-1.5">
                            <p className="truncate text-sm font-extrabold leading-snug text-slate-950 dark:text-slate-50">
                              {u.name || u.email || u.phone || u.id}
                            </p>
                            {u.isFlagged ? (
                              <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-rose-50 dark:bg-rose-950/40 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300 ring-1 ring-rose-200">
                                <ShieldAlert className="h-2.5 w-2.5" />
                                Flagged
                              </span>
                            ) : (
                              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                                Active
                              </span>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startEditingUser(u)}
                            className="hd-hit-expand inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Pencil className="h-3 w-3 shrink-0" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`More actions for ${u.name || u.email || u.id}`}
                            onClick={() => setOverflowUser(u)}
                            className="hd-hit-expand inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Row 2: Full-Width Details (Role pills + Phone + Email + UID pill — zero dead space) */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {userRoles.map((r) => (
                          <span
                            key={r}
                            className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              r === 'admin'
                                ? 'bg-[#1E3A8A] text-[#F59E0B]'
                                : r === 'vendor'
                                  ? 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                                  : r === 'runner'
                                    ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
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
                        {u.phone && <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{u.phone}</span>}
                        {(u.email || u.id) && (
                          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            {u.email && <span className="min-w-0 max-w-full truncate">{u.email}</span>}
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(u.id);
                                setToast(`Copied UID: ${u.id}`);
                              }}
                              title="Tap to copy full UID"
                              className="shrink-0 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                            >
                              {u.id.slice(0, 8)}…
                            </button>
                          </span>
                        )}
                      </div>

                      {u.isFlagged && u.flagReason && (
                        <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                          {u.flagReason}
                        </p>
                      )}

                      {isFlagging && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/35 p-2.5">
                          <input
                            value={flagReasonInput}
                            onChange={(e) => setFlagReasonInput(e.target.value)}
                            placeholder="Reason for flagging user..."
                            className="min-h-[44px] min-w-[180px] flex-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] sm:text-xs"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => confirmFlagUser(u)}
                            className="min-h-[44px] rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            Confirm Flag
                          </button>
                          <button
                            type="button"
                            onClick={() => setFlaggingUserId(null)}
                            className="min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {overflowUser && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={overflowUser.name || overflowUser.email || 'Account Actions'}
              onClick={() => setOverflowUser(null)}
              className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/55 p-3 backdrop-blur-xs sm:items-center"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-[env(safe-area-inset-bottom)] shadow-2xl"
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                      {overflowUser.name || overflowUser.email || 'Account Actions'}
                    </h3>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {overflowUser.email || overflowUser.phone || overflowUser.id}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close actions"
                    onClick={() => setOverflowUser(null)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-2 p-3">
                  <button
                    type="button"
                    onClick={() => {
                      const target = overflowUser;
                      setOverflowUser(null);
                      openFlagPrompt(target);
                    }}
                    className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-left transition hover:border-amber-300 hover:bg-amber-50/50"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600">
                      <Flag className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                        {overflowUser.isFlagged ? 'Unflag Account' : 'Flag Account'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {overflowUser.isFlagged ? 'Restore normal standing' : 'Mark account for review'}
                      </p>
                    </div>
                  </button>

                  {overflowUser.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = overflowUser;
                        setOverflowUser(null);
                        setFlaggingUserId(null);
                        setDeletingUserId(target.id);
                      }}
                      className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/50 dark:bg-rose-950/45 px-3.5 py-2.5 text-left transition hover:bg-rose-50 dark:hover:bg-rose-900/35"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-900/45 text-rose-600">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold text-rose-800 dark:text-rose-300">Delete Account</p>
                        <p className="text-xs text-rose-600/90">
                          Revoke sessions &amp; remove from Auth &amp; Firestore
                        </p>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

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

          {/* Unified Container Pagination */}
          <AdminListPaginator
            totalFiltered={filteredUsers.length}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setCurrentPage(1);
              setPageSize(size);
            }}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            itemLabel="users"
            hasMoreServer={hasMore && Boolean(nextCursor)}
            loadingMore={loadingMore}
            onLoadMoreServer={() => {
              if (nextCursor) void loadData(nextCursor);
            }}
            totalServerCount={summaryCounts?.total}
          />
        </div>
      )}

      {canManageUsers && <AdminRecoveryPanel />}
    </div>
  );
}
