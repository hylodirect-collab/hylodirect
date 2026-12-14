'use client';

import { useEffect, useState } from 'react';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { Store, CheckCircle2, Ban, Phone, CreditCard } from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { StoreProfile } from '@/types/catalog';

export function StoreApprovalsManager() {
  const [stores, setStores] = useState<StoreProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadStores = async () => {
    setLoading(true);
    const snap = await getDocs(collection(clientDb, 'stores'));
    const list = snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as StoreProfile))
      .sort((a, b) => Number(a.isApproved) - Number(b.isApproved)); // Pending stores first
    setStores(list);
    setLoading(false);
  };

  useEffect(() => {
    loadStores();
  }, []);

  const setStoreApproval = async (store: StoreProfile, isApproved: boolean) => {
    setUpdatingId(store.id);
    try {
      await setDoc(
        doc(clientDb, 'stores', store.id),
        { isApproved, updatedAt: new Date().toISOString() },
        { merge: true }
      );

      const token = await clientAuth.currentUser?.getIdToken();
      if (token) {
        await fetch('/api/v1/cache/revalidate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ cityId: store.cityId }),
        });
      }

      await loadStores();
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500">Loading registered stores...</p>;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-[#1E3A8A]">Store Partner Onboarding & Approvals</h2>
        <p className="text-xs text-slate-600">
          Verify store UPI ID, service pincodes, and 3-way fulfillment settings before making a shop live in Shiggaon.
        </p>
      </div>

      {stores.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No stores registered yet. Sign up as a Store Owner at <code className="text-xs">/en/login</code> to test registration.
        </div>
      ) : (
        stores.map((store) => (
          <div
            key={store.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Store className="h-4 w-4 text-[#1E3A8A]" />
                <span className="font-bold text-slate-900">
                  {store.name?.en} ({store.name?.kn})
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    store.isApproved
                      ? 'bg-[#10B981]/15 text-[#10B981]'
                      : 'bg-[#F59E0B]/20 text-[#1E3A8A]'
                  }`}
                >
                  {store.isApproved ? 'APPROVED & LIVE' : 'PENDING APPROVAL'}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    store.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {store.isOpen ? 'OPEN NOW' : 'CLOSED'}
                </span>
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" /> {store.phone}
                </span>
                <span className="inline-flex items-center gap-1">
                  <CreditCard className="h-3.5 w-3.5" /> UPI: <strong>{store.upiId}</strong>
                </span>
                <span>
                  City: <strong>{store.cityId}</strong> ({store.pincodes?.join(', ')})
                </span>
              </div>

              <p className="text-xs text-slate-500">
                Fulfillment:{' '}
                {store.hasOwnDelivery
                  ? `Store Delivery (INR ${store.deliveryFee}, Free >= INR ${store.freeDeliveryMinCart}, Min Order INR ${store.minOrderValue})`
                  : 'System Paid Delivery'}{' '}
                â€¢ Self-Pickup ({store.pickupPrepMinutes} min prep)
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!store.isApproved ? (
                <button
                  type="button"
                  disabled={updatingId === store.id}
                  onClick={() => setStoreApproval(store, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-[#10B981]/90 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve Store
                </button>
              ) : (
                <button
                  type="button"
                  disabled={updatingId === store.id}
                  onClick={() => setStoreApproval(store, false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <Ban className="h-4 w-4" />
                  Pause Store
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}