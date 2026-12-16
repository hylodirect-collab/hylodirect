'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { Award, Share2, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { clientDb } from '@/lib/firebase/client';
import { StoreProfile } from '@/types/catalog';
import { SubscriptionPlan } from '@/types/growth';

interface Props {
  store: StoreProfile;
  onRefresh: () => Promise<void>;
}

export function VendorPlanAndReferralCard({ store, onRefresh }: Props) {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getDocs(collection(clientDb, 'subscription_plans'))
      .then((snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as SubscriptionPlan))
          .filter((p) => p.isActive !== false)
          .sort((a, b) => a.priceInr - b.priceInr);
        setPlans(list);
      })
      .catch((loadError: unknown) =>
        setError(loadError instanceof Error ? loadError.message : 'Could not load subscription plans.')
      );
    return () => {
      active = false;
    };
  }, []);

  const handleActivatePlan = async (planId: string) => {
    setActivatingId(planId);
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/subscriptions/activate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ planId }),
      });
      const result = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(result.error || 'Could not activate this plan.');
      setToast('Subscription plan & search boost updated!');
      await onRefresh();
    } catch (activateError) {
      setError(activateError instanceof Error ? activateError.message : 'Could not activate this plan.');
    } finally {
      setActivatingId(null);
    }
  };

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/en/login?ref=${encodeURIComponent(store.ownerUid)}`
      : `/en/login?ref=${encodeURIComponent(store.ownerUid)}`;

  const whatsappText = encodeURIComponent(
    `Join HyloDirect in Shiggaon and order or list your store: ${shareUrl}`
  );

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl bg-[#10B981]/10 p-3 text-xs font-bold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4" />
          {toast}
        </div>
      )}

      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-[#1E3A8A]" />
          <div>
            <h2 className="text-base font-bold text-[#1E3A8A]">Your Store Plan & Shelf Limit</h2>
            <p className="text-xs text-slate-600">
              Active plan: <strong>{store.snapshotLimits?.planNameEn || 'Starter Free'}</strong> â€¢ Max
              items: <strong>{store.snapshotLimits?.maxItems || 50}</strong> â€¢ Search boost:{' '}
              <strong>{store.searchBoostWeight || 1}x</strong>
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {plans.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-bold text-slate-900">{p.nameEn}</p>
              <p className="text-xs text-slate-500">
                INR {p.priceInr} / {p.durationDays} days â€¢ Up to {p.maxItems} items ({p.searchBoostWeight}x boost)
              </p>
              <button
                type="button"
                disabled={activatingId === p.id}
                onClick={() => handleActivatePlan(p.id)}
                className="mt-3 w-full rounded-xl bg-[#F59E0B] py-2 text-xs font-bold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
              >
                {activatingId === p.id ? 'Activating...' : 'Select / Renew Plan'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* WhatsApp Referral Link Card */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Share2 className="h-5 w-5 text-[#10B981]" />
          <div>
            <h3 className="text-sm font-bold text-[#1E3A8A]">Refer Customers & Stores on WhatsApp</h3>
            <p className="text-xs text-slate-600">
              Share your referral link so new users get linked automatically on signup.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            readOnly
            value={shareUrl}
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
          />
          <a
            href={`https://wa.me/?text=${whatsappText}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-[#10B981]/90"
          >
            Share on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}