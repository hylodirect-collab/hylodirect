'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { ArrowLeft, KeyRound, Lock, Clock } from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { OrderRecord } from '@/types/order';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

export default function CustomerOrdersPage() {
  const locale = useLocale() as 'en' | 'kn';
  const router = useRouter();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, async (user) => {
      if (!user) {
        router.replace(`/${locale}/login`);
        return;
      }
      setLoading(true);
      const q = query(
        collection(clientDb, 'orders'),
        where('customerUid', '==', user.uid),
        orderBy('createdAt', 'desc')
      );
      const snap = await getDocs(q);
      setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() } as OrderRecord)));
      setLoading(false);
    });
    return () => unsub();
  }, [locale, router]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link
            href={`/${locale}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E3A8A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Market
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        <h1 className="text-xl font-extrabold text-[#1E3A8A]">My Orders</h1>

        {loading ? (
          <p className="text-sm text-slate-500">Loading your orders...</p>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No orders placed yet.
          </div>
        ) : (
          orders.map((ord) => (
            <div
              key={ord.id}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {locale === 'kn' ? ord.storeName.kn : ord.storeName.en}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Order #{ord.id.slice(0, 8)} â€¢ {ord.fulfillmentMode.replace('_', ' ')}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#1E3A8A]/10 px-3 py-1 text-xs font-bold text-[#1E3A8A]">
                    {ord.status}
                  </span>
                  <span className="text-sm font-extrabold text-slate-900">INR {ord.grandTotal}</span>
                </div>
              </div>

              {ord.status === 'PENDING_ACCEPTANCE' && (
                <p className="flex items-center gap-1.5 rounded-xl bg-[#F59E0B]/15 px-3 py-2 text-xs text-[#1E3A8A]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Waiting for store acceptance (auto-cancels if unaccepted by{' '}
                    <strong>{new Date(ord.acceptDeadlineAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong>).
                  </span>
                </p>
              )}

              {ord.pickupCode && (
                <div className="flex items-center gap-2 rounded-xl bg-[#10B981]/10 px-3 py-2 text-xs font-bold text-[#10B981]">
                  <KeyRound className="h-4 w-4" />
                  <span>Self-Pickup OTP: {ord.pickupCode} (share at store counter)</span>
                </div>
              )}

              {(ord.isLockedForEdit || ord.isLockedForCancel) && (
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Post-acceptance edit & cancellation lock active.</span>
                </p>
              )}
            </div>
          ))
        )}
      </main>
    </div>
  );
}