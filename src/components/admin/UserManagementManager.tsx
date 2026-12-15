'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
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
  SlidersHorizontal,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';

type UserRole = 'customer' | 'vendor' | 'runner' | 'admin';

interface ManagedUser {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: UserRole;
  cityId?: string;
  isFlagged?: boolean;
  flagReason?: string;
  isSuspended?: boolean;
}

interface UserMetricsOverride {
  customerCountOverride?: number | null;
  soCountOverride?: number | null;
}

interface Props {
  onDataChanged?: () => void;
}

export function UserManagementManager({ onDataChanged }: Props) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [storeOwnersCount, setStoreOwnersCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Count override state (lets admin view & edit registered Customer & SO totals)
  const [customerOverride, setCustomerOverride] = useState<number | null>(null);
  const [soOverride, setSoOverride] = useState<number | null>(null);
  const [editingCounts, setEditingCounts] = useState(false);
  const [inputCustomers, setInputCustomers] = useState('0');
  const [inputSOs, setInputSOs] = useState('0');
  const [savingCounts, setSavingCounts] = useState(false);

  // Search & role/flag filter
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'vendor' | 'flagged'>('all');

  // Inline user edit & flag reason state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('customer');
  const [flaggingUserId, setFlaggingUserId] = useState<string | null>(null);
  const [flagReasonInput, setFlagReasonInput] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [usersSnap, storesSnap, settingsSnap] = await Promise.all([
        getDocs(collection(clientDb, 'users')),
        getDocs(collection(clientDb, 'stores')),
        getDocs(collection(clientDb, 'platform_settings')),
      ]);

      const userList = usersSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ManagedUser, 'id'>),
      }));
      setUsers(userList);

      const vendorUsers = userList.filter((u) => u.role === 'vendor').length;
      setStoreOwnersCount(Math.max(vendorUsers, storesSnap.size));

      const metricsDoc = settingsSnap.docs.find((d) => d.id === 'user_metrics');
      if (metricsDoc) {
        const data = metricsDoc.data() as UserMetricsOverride;
        setCustomerOverride(
          typeof data.customerCountOverride === 'number' ? data.customerCountOverride : null
        );
        setSoOverride(
          typeof data.soCountOverride === 'number' ? data.soCountOverride : null
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const liveCustomersCount = useMemo(
    () => users.filter((u) => (u.role || 'customer') === 'customer').length,
    [users]
  );

  const displayedCustomers = customerOverride ?? liveCustomersCount;
  const displayedSOs = soOverride ?? storeOwnersCount;
  const flaggedCount = useMemo(() => users.filter((u) => Boolean(u.isFlagged)).length, [users]);

  const startEditingCounts = () => {
    setInputCustomers(String(displayedCustomers));
    setInputSOs(String(displayedSOs));
    setEditingCounts(true);
  };

  const handleSaveCounts = async () => {
    setSavingCounts(true);
    setToast(null);
    try {
      const custVal = Math.max(0, Number(inputCustomers) || 0);
      const soVal = Math.max(0, Number(inputSOs) || 0);

      await setDoc(
        doc(clientDb, 'platform_settings', 'user_metrics'),
        {
          customerCountOverride: custVal,
          soCountOverride: soVal,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      setCustomerOverride(custVal);
      setSoOverride(soVal);
      setEditingCounts(false);
      setToast('Updated registered Customer & Store Owner counts.');
      onDataChanged?.();
    } finally {
      setSavingCounts(false);
    }
  };

  const handleResetCounts = async () => {
    setSavingCounts(true);
    setToast(null);
    try {
      await setDoc(
        doc(clientDb, 'platform_settings', 'user_metrics'),
        {
          customerCountOverride: null,
          soCountOverride: null,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setCustomerOverride(null);
      setSoOverride(null);
      setEditingCounts(false);
      setToast('Synced counts back to live Firestore records.');
      onDataChanged?.();
    } finally {
      setSavingCounts(false);
    }
  };

  const startEditingUser = (u: ManagedUser) => {
    setEditingUserId(u.id);
    setEditName(u.name || '');
    setEditPhone(u.phone || '');
    setEditRole((u.role as UserRole) || 'customer');
  };

  const saveUserEdit = async (userId: string) => {
    await updateDoc(doc(clientDb, 'users', userId), {
      name: editName.trim(),
      phone: editPhone.trim(),
      role: editRole,
      updatedAt: new Date().toISOString(),
    });
    setEditingUserId(null);
    setToast('User profile updated.');
    await loadData();
    onDataChanged?.();
  };

  const openFlagPrompt = (u: ManagedUser) => {
    if (u.isFlagged) {
      // Unflag immediately
      updateDoc(doc(clientDb, 'users', u.id), {
        isFlagged: false,
        flagReason: '',
        updatedAt: new Date().toISOString(),
      }).then(async () => {
        setToast(`Cleared flag on ${u.name || u.email || u.id}.`);
        await loadData();
        onDataChanged?.();
      });
      return;
    }
    setFlaggingUserId(u.id);
    setFlagReasonInput(u.flagReason || 'Suspicious order / policy review');
  };

  const confirmFlagUser = async (u: ManagedUser) => {
    await updateDoc(doc(clientDb, 'users', u.id), {
      isFlagged: true,
      flagReason: flagReasonInput.trim() || 'Flagged by Admin',
      updatedAt: new Date().toISOString(),
    });
    setFlaggingUserId(null);
    setFlagReasonInput('');
    setToast(`Flagged ${u.name || u.email || u.id} for review.`);
    await loadData();
    onDataChanged?.();
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter === 'flagged' && !u.isFlagged) return false;
      if (roleFilter === 'customer' && (u.role || 'customer') !== 'customer') return false;
      if (roleFilter === 'vendor' && u.role !== 'vendor') return false;
      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, searchQuery]);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Side-by-Side Editable Registered Customers & SOs Tiles */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 h-0 w-0 border-t-[26px] border-l-[26px] border-t-[#F59E0B] border-l-transparent"
        />

        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Registered Accounts</h2>
            <p className="text-xs text-slate-500">
              Tap either tile to adjust registered totals
            </p>
          </div>
          {!editingCounts && (
            <button
              type="button"
              onClick={startEditingCounts}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] transition hover:bg-blue-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Edit Counts
            </button>
          )}
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          {/* Customers Tile */}
          <div
            onClick={() => {
              if (!editingCounts) startEditingCounts();
            }}
            className={`flex items-center gap-2.5 rounded-xl bg-blue-50/80 px-3 py-3 transition ${
              editingCounts
                ? 'ring-2 ring-[#1E3A8A]'
                : 'cursor-pointer hover:bg-blue-100/70'
            }`}
          >
            <Users className="h-5 w-5 shrink-0 text-[#1E3A8A]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[11px] font-medium text-slate-500">
                  Customers
                </span>
                {!editingCounts && <Pencil className="h-3 w-3 shrink-0 text-slate-400" />}
              </div>
              {editingCounts ? (
                <input
                  type="number"
                  min={0}
                  value={inputCustomers}
                  onChange={(e) => setInputCustomers(e.target.value)}
                  aria-label="Registered customers count"
                  className="mt-1 w-full rounded-lg border border-blue-300 bg-white px-2 py-1 text-sm font-extrabold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                />
              ) : (
                <span className="block text-base font-extrabold text-slate-900 tabular-nums">
                  {displayedCustomers}
                </span>
              )}
            </div>
          </div>

          {/* Store Owners (SOs) Tile */}
          <div
            onClick={() => {
              if (!editingCounts) startEditingCounts();
            }}
            className={`flex items-center gap-2.5 rounded-xl bg-amber-50/90 px-3 py-3 transition ${
              editingCounts
                ? 'ring-2 ring-[#F59E0B]'
                : 'cursor-pointer hover:bg-amber-100/80'
            }`}
          >
            <Store className="h-5 w-5 shrink-0 text-[#1E3A8A]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[11px] font-medium text-slate-500">
                  Store Owners (SO)
                </span>
                {!editingCounts && <Pencil className="h-3 w-3 shrink-0 text-slate-400" />}
              </div>
              {editingCounts ? (
                <input
                  type="number"
                  min={0}
                  value={inputSOs}
                  onChange={(e) => setInputSOs(e.target.value)}
                  aria-label="Registered store owners count"
                  className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-sm font-extrabold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                />
              ) : (
                <span className="block text-base font-extrabold text-slate-900 tabular-nums">
                  {displayedSOs}
                </span>
              )}
            </div>
          </div>
        </div>

        {editingCounts && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingCounts}
              onClick={handleSaveCounts}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {savingCounts ? 'Saving...' : 'Save Counts'}
            </button>
            {(customerOverride !== null || soOverride !== null) && (
              <button
                type="button"
                disabled={savingCounts}
                onClick={handleResetCounts}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Sync Live ({liveCustomersCount} / {storeOwnersCount})
              </button>
            )}
            <button
              type="button"
              disabled={savingCounts}
              onClick={() => setEditingCounts(false)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Search & Role/Flag Filter Bar */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, phone, email, or UID..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              roleFilter === 'all'
                ? 'bg-[#1E3A8A] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            All ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('customer')}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              roleFilter === 'customer'
                ? 'bg-[#1E3A8A] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            Customers ({liveCustomersCount})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('vendor')}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              roleFilter === 'vendor'
                ? 'bg-[#1E3A8A] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            SOs ({users.filter((u) => u.role === 'vendor').length})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('flagged')}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              roleFilter === 'flagged'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <Flag className="h-3 w-3" />
            Flagged ({flaggedCount})
          </button>
        </div>
      </div>

      {/* User Directory Cards */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading user directory...
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No users match your filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredUsers.map((u) => {
            const isEditing = editingUserId === u.id;
            const isFlagging = flaggingUserId === u.id;
            const roleLabel =
              u.role === 'vendor'
                ? 'Store Owner (SO)'
                : u.role === 'admin'
                ? 'Admin'
                : u.role === 'runner'
                ? 'Runner'
                : 'Customer';

            return (
              <div
                key={u.id}
                className={`rounded-2xl border bg-white p-3.5 shadow-2xs transition ${
                  u.isFlagged ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <div className="grid gap-2 sm:grid-cols-3">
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
                      <select
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value as UserRole)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                      >
                        <option value="customer">Customer</option>
                        <option value="vendor">Store Owner (SO)</option>
                        <option value="runner">Runner</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => saveUserEdit(u.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-bold text-white"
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
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {u.name || u.email || u.phone || u.id}
                          </p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              u.role === 'vendor'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-blue-50 text-[#1E3A8A]'
                            }`}
                          >
                            {roleLabel}
                          </span>
                          {u.isFlagged && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              <ShieldAlert className="h-3 w-3" />
                              Flagged
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {[u.phone, u.email].filter(Boolean).join(' • ') || `UID: ${u.id}`}
                        </p>
                        {u.isFlagged && u.flagReason && (
                          <p className="mt-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800">
                            Flag note: {u.flagReason}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditingUser(u)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3 w-3 text-[#1E3A8A]" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openFlagPrompt(u)}
                          className={
                            u.isFlagged
                              ? 'inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100'
                              : 'inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100'
                          }
                        >
                          <Flag className="h-3 w-3" />
                          {u.isFlagged ? 'Unflag' : 'Flag'}
                        </button>
                      </div>
                    </div>

                    {isFlagging && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-2.5">
                        <input
                          value={flagReasonInput}
                          onChange={(e) => setFlagReasonInput(e.target.value)}
                          placeholder="Reason for flagging user..."
                          className="min-w-[180px] flex-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => confirmFlagUser(u)}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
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
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
