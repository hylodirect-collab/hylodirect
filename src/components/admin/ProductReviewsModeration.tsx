'use client';

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Check, LoaderCircle, Star, X } from 'lucide-react';
import { clientAuth, clientDb } from '@/lib/firebase/client';
import { doc, getDoc } from 'firebase/firestore';
import { Surface } from '@/components/common/BrandUI';

interface PendingReview {
  id: string;
  storeItemId: string;
  rating: number;
  comment: string;
  createdAt: string;
  productName: string;
}

export function ProductReviewsModeration() {
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<PendingReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(clientAuth, (currentUser) => {
        setUser(currentUser);
        setLoading(Boolean(currentUser));
      }),
    []
  );

  const fetchReviews = useCallback(async (): Promise<PendingReview[]> => {
    if (!user) return [];
    const token = await user.getIdToken();
    const response = await fetch('/api/v1/admin/reviews', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = (await response.json()) as {
      reviews?: Omit<PendingReview, 'productName'>[];
      error?: string;
    };
    if (!response.ok) throw new Error(result.error || 'Could not load review queue.');
    return Promise.all(
      (result.reviews || []).map(async (review) => {
        const item = await getDoc(doc(clientDb, 'store_items', review.storeItemId));
        const name = item.exists() ? String(item.get('name')?.en || review.storeItemId) : 'Removed product';
        return { ...review, productName: name };
      })
    );
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void fetchReviews()
      .then((pending) => {
        if (!active) return;
        setReviews(pending);
        setError(null);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load review queue.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchReviews, user]);

  const moderate = async (reviewId: string, status: 'approved' | 'rejected') => {
    if (!user) return;
    setBusyId(reviewId);
    setError(null);
    setNotice(null);
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/v1/admin/reviews/${encodeURIComponent(reviewId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not update review.');
      setReviews((previous) => previous.filter((review) => review.id !== reviewId));
      setNotice(status === 'approved' ? 'Review approved and published.' : 'Review rejected.');
    } catch (moderationError) {
      setError(moderationError instanceof Error ? moderationError.message : 'Could not update review.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {loading ? (
        <Surface className="flex items-center gap-2 p-6 text-sm text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading review queue...
        </Surface>
      ) : reviews.length === 0 ? (
        <Surface className="p-8 text-center">
          <Check className="mx-auto h-8 w-8 text-emerald-600" />
          <h2 className="mt-2 font-bold text-slate-900">All caught up</h2>
          <p className="mt-1 text-sm text-slate-600">New verified-purchase reviews will appear here.</p>
        </Surface>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <Surface key={review.id} className="space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">{review.productName}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Submitted {new Date(review.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-sm font-bold text-amber-800">
                  <Star className="h-4 w-4 fill-current" />
                  {review.rating}/5
                </div>
              </div>
              <p className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
                {review.comment}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busyId === review.id}
                  onClick={() => void moderate(review.id, 'rejected')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 disabled:opacity-50"
                >
                  {busyId === review.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busyId === review.id}
                  onClick={() => void moderate(review.id, 'approved')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Approve
                </button>
              </div>
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}
