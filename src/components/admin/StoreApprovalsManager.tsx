'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ShieldAlert,
  PauseCircle,
  PlayCircle,
  Trash2,
} from 'lucide-react';
import { deleteAdminData, listAdminData, updateAdminData } from '@/lib/api/admin-client';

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
  kycSummary?: {
    registrationType?: 'gst_registered' | 'non_gst';
    taxVerificationStatus?: string;
    gstinMasked?: string;
    panMasked?: string;
    eligibilityOutcome?: string;
  };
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
  const [error, setError] = useState<string | null>(null);

  const loadStores = async () => {
    try {
      const list = await listAdminData<StoreRecord>('stores');
      list.sort((a, b) => Number(Boolean(a.isApproved)) - Number(Boolean(b.isApproved)));
      setStores(list);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load stores.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadStores);
  }, []);

  const handleApproveStore = async (store: StoreRecord) => {
    setUpdatingId(store.id);
    setToast(null);
    try {
      await updateAdminData('stores', store.id, {
        isApproved: true,
        isActive: true,
        approvedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setToast(`Approved "${store.name?.en || store.id}" for storefront orders.`);
      await loadStores();
      onDataChanged?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not approve this store.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleStoreActive = async (store: StoreRecord) => {
    setUpdatingId(store.id);
    setToast(null);
    try {
      const nextActive = store.isActive === false ? true : false;
      await updateAdminData('stores', store.id, {
        isActive: nextActive,
        updatedAt: new Date().toISOString(),
      });
      setToast(
        nextActive
          ? `Resumed "${store.name?.en || store.id}".`
          : `Paused "${store.name?.en || store.id}" from receiving new orders.`
      );
      await loadStores();
      onDataChanged?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update store availability.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDeleteStore = async (store: StoreRecord) => {
    setUpdatingId(store.id);
    setToast(null);
    try {
      await deleteAdminData('stores', store.id);
      setDeletingStoreId(null);
      setToast(`Deleted store "${store.name?.en || store.id}".`);
      await loadStores();
      onDataChanged?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not delete this store.');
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
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Segmented 3-Column Filter Strip */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`rounded-xl px-2 py-2 text-xs font-bold transition ${
            filter === 'all'
              ? 'bg-[#1E3A8A] text-white shadow-2xs'
              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          All Stores ({stores.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('pending')}
          className={`rounded-xl px-2 py-2 text-xs font-bold transition ${
            filter === 'pending'
              ? 'bg-[#F59E0B] text-[#1E3A8A] shadow-2xs'
              : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
          }`}
        >
          Pending ({pendingCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('approved')}
          className={`rounded-xl px-2 py-2 text-xs font-bold transition ${
            filter === 'approved'
              ? 'bg-[#10B981] text-white shadow-2xs'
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
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {store.name?.en || store.id}
                    {store.name?.kn ? ` (${store.name.kn})` : ''}
                  </h3>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isApproved ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                        <CheckCircle2 className="h-3 w-3" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-300">
                        <ShieldAlert className="h-3 w-3 text-amber-600" />
                        Pending Review
                      </span>
                    )}

                    {isApproved && isActive && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#10B981]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                        Active
                      </span>
                    )}

                    {!isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">
                        <PauseCircle className="h-3 w-3" />
                        Paused
                      </span>
                    )}
                  </div>
                </div>

                {/* Metadata Lines */}
                <p className="mt-1.5 text-xs text-slate-600">
                  {[
                    store.ownerName ? `Owner: ${store.ownerName}` : null,
                    store.phone || null,
                    store.upiId ? `UPI: ${store.upiId}` : null,
                    store.cityId || (store.pincodes?.length ? `PIN: ${store.pincodes.join(', ')}` : null),
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </p>

                {store.kycSummary && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 font-bold text-[#1E3A8A]">
                      {store.kycSummary.registrationType === 'gst_registered'
                        ? `GSTIN: ${store.kycSummary.gstinMasked || 'Submitted'}`
                        : `PAN (Non-GST): ${store.kycSummary.panMasked || 'Submitted'}`}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-bold ${
                        store.kycSummary.taxVerificationStatus === 'VERIFIED'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {store.kycSummary.eligibilityOutcome === 'NEEDS_REVIEW'
                        ? 'Needs Eligibility Review'
                        : store.kycSummary.taxVerificationStatus || 'Pending Review'}
                    </span>
                  </div>
                )}

                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {store.hasOwnDelivery
                    ? `Own Delivery: ₹${store.deliveryFee ?? 0}${
                        store.freeDeliveryMinCart
                          ? ` • Free above ₹${store.freeDeliveryMinCart}`
                          : ''
                      }`
                    : 'Pickup / System Delivery'}
                  {' • '}Min Order: ₹{store.minOrderValue ?? 0}
                </p>

                {/* Action Row */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {!isApproved && (
                    <button
                      type="button"
                      disabled={updatingId === store.id}
                      onClick={() => handleApproveStore(store)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
                    >
                      Approve Store
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={updatingId === store.id}
                    onClick={() => handleToggleStoreActive(store)}
                    className={
                      isActive
                        ? 'inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50/60 px-3.5 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50'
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
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>

                {/* Inline Guarded Delete Confirmation */}
                {isDeleting && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs font-medium text-slate-700">
                      {hasDues
                        ? `Warning: Store has ₹${store.duesAmount} in unsettled dues. Prefer Pausing unless this is a test store.`
                        : 'Delete this store permanently? Prefer Pause for stores with order history.'}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDeletingStoreId(null)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === store.id}
                        onClick={() => handleConfirmDeleteStore(store)}
                        className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {updatingId === store.id ? 'Deleting...' : 'Confirm Delete'}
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
