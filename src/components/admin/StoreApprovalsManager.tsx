'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  ShieldAlert,
  Store,
  PauseCircle,
  PlayCircle,
  Truck,
  MapPin,
  Phone,
  Trash2,
} from 'lucide-react';
import { clientDb } from '@/lib/firebase/client';

interface StoreRecord {
  id: string;
  name?: { en?: string; kn?: string };
  ownerName?: string;
  phone?: string;
  upiId?: string;
  cityId?: string;
  pincodes?: string[];
  hasOwnDelivery?: boolean;
  deliveryFee?: number;
  freeDeliveryMinCart?: number;
  minOrderValue?: number;
  isApproved?: boolean;
  isActive?: boolean;
  duesAmount?: number;
}

interface Props {
  onDataChanged?: () => void;
}

export function StoreApprovalsManager({ onDataChanged }: Props) {
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingStoreId, setDeletingStoreId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadStores = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(clientDb, 'stores'));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<StoreRecord, 'id'>) }))
        .sort((a, b) => Number(Boolean(a.isApproved)) - Number(Boolean(b.isApproved)));
      setStores(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStores();
  }, []);

  const handleApproveStore = async (store: StoreRecord) => {
    setUpdatingId(store.id);
    setToast(null);
    try {
      await updateDoc(doc(clientDb, 'stores', store.id), {
        isApproved: true,
        isActive: true,
        approvedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setToast(`Approved "${store.name?.en || store.id}" for storefront orders.`);
      await loadStores();
      onDataChanged?.();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleStoreActive = async (store: StoreRecord) => {
    setUpdatingId(store.id);
    setToast(null);
    try {
      const nextActive = store.isActive === false ? true : false;
      await updateDoc(doc(clientDb, 'stores', store.id), {
        isActive: nextActive,
        updatedAt: new Date().toISOString(),
      });
      setToast(
        nextActive
          ? `Activated "${store.name?.en || store.id}".`
          : `Paused "${store.name?.en || store.id}" from receiving new orders.`
      );
      await loadStores();
      onDataChanged?.();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDeleteStore = async (store: StoreRecord) => {
    setUpdatingId(store.id);
    setToast(null);
    try {
      await deleteDoc(doc(clientDb, 'stores', store.id));
      setDeletingStoreId(null);
      setToast(`Deleted store "${store.name?.en || store.id}".`);
      await loadStores();
      onDataChanged?.();
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredStores = stores.filter((s) => {
    if (filter === 'pending') return !s.isApproved;
    if (filter === 'approved') return Boolean(s.isApproved);
    return true;
  });

  const pendingCount = stores.filter((s) => !s.isApproved).length;

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            filter === 'all'
              ? 'bg-[#1E3A8A] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
          }`}
        >
          All Stores ({stores.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('pending')}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            filter === 'pending'
              ? 'bg-[#F59E0B] text-[#1E3A8A]'
              : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
          }`}
        >
          Pending ({pendingCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('approved')}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            filter === 'approved'
              ? 'bg-[#10B981] text-white'
              : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
          }`}
        >
          Verified ({stores.length - pendingCount})
        </button>
      </div>

      {/* Store Cards */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading registered stores...
        </div>
      ) : filteredStores.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No stores found in this view.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredStores.map((store) => {
            const isActive = store.isActive !== false;
            const isApproved = Boolean(store.isApproved);
            const isDeleting = deletingStoreId === store.id;
            const hasDues = Number(store.duesAmount || 0) > 0;

            return (
              <div
                key={store.id}
                className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A]">
                      <Store className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900">
                          {store.name?.en || store.id}
                          {store.name?.kn ? ` (${store.name.kn})` : ''}
                        </h3>
                        {isApproved ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981] px-2 py-0.5 text-[10px] font-bold text-white">
                            <CheckCircle2 className="h-3 w-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            <ShieldAlert className="h-3 w-3 text-amber-600" />
                            Pending Review
                          </span>
                        )}
                        {!isActive && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            Paused
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        {store.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-slate-400" />
                            {store.phone}
                          </span>
                        )}
                        {store.pincodes && store.pincodes.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-slate-400" />
                            {store.pincodes.join(', ')}
                          </span>
                        )}
                        {store.upiId && (
                          <span className="font-medium text-slate-600">UPI: {store.upiId}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Delivery & Order Summary Strip */}
                <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <Truck className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" />
                    <span className="truncate text-slate-600">
                      {store.hasOwnDelivery
                        ? `Own Delivery: INR ${store.deliveryFee ?? 0}`
                        : 'Pickup / System Delivery'}
                    </span>
                  </div>
                  <div className="text-right font-semibold text-slate-700 tabular-nums">
                    Min Order: INR {store.minOrderValue ?? 0}
                  </div>
                </div>

                {/* Highlighted Store Action Buttons + Guarded Delete Icon */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {!isApproved && (
                    <button
                      type="button"
                      disabled={updatingId === store.id}
                      onClick={() => handleApproveStore(store)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve Store
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={updatingId === store.id}
                    onClick={() => handleToggleStoreActive(store)}
                    className={
                      isActive
                        ? 'inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800 shadow-2xs transition hover:bg-amber-100 disabled:opacity-50'
                        : 'inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-600 disabled:opacity-50'
                    }
                  >
                    {isActive ? (
                      <>
                        <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                        Pause Store
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-3.5 w-3.5" />
                        Resume Store
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={updatingId === store.id}
                    onClick={() => setDeletingStoreId(isDeleting ? null : store.id)}
                    aria-label={`Delete store ${store.name?.en || store.id}`}
                    title="Delete store"
                    className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 p-1.5 text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {isDeleting && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5">
                    <p className="text-[11px] font-semibold text-rose-900">
                      {hasDues
                        ? `Warning: Store has INR ${store.duesAmount} in unsettled dues. Prefer Pausing unless this is a test store.`
                        : 'Delete this store permanently? Use Pause for active stores with order history.'}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={updatingId === store.id}
                        onClick={() => handleConfirmDeleteStore(store)}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {updatingId === store.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingStoreId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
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
