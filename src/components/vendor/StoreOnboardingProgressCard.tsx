'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  ImageIcon,
  Package,
  RefreshCw,
  Send,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { GlowBadge, GlowSection } from '@/components/common/GlowSystem';
import { PageSectionSkeleton } from '@/components/common/HyloSkeletons';
import { StickyBar, StickyButton } from '@/components/common/StickyActionSystem';
import type { StoreApprovalStatus } from '@/types/platform';
import { CodeText } from '@/components/common/CodeText';

export interface OnboardingProgressSnapshot {
  store: {
    id: string;
    name?: { en?: string; kn?: string };
    submissionRef?: string;
    adminFeedback?: string;
    cityId?: string;
  } | null;
  approvalStatus: StoreApprovalStatus;
  minProductsRequired: number;
  configuredMinProducts: number;
  requireStoreLogoAndBanner: boolean;
  requireBankDetails: boolean;
  storeProfileComplete: boolean;
  productsCount: number;
  withImagesCount: number;
  draftCount: number;
  pendingCount: number;
  approvedCount: number;
  changesRequestedCount: number;
  outOfStockCount: number;
  canSubmit: boolean;
  nextAction: string;
}

interface Props {
  refreshSignal: number;
  onGoToProducts: () => void;
  onGoToSettings: () => void;
  onSubmitted?: () => void;
  onProgressLoaded?: (snapshot: OnboardingProgressSnapshot) => void;
}

const STATUS_BADGE: Record<
  StoreApprovalStatus,
  { label: string; cls: string }
> = {
  DRAFT: { label: 'Draft', cls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300' },
  ONBOARDING_IN_PROGRESS: { label: 'Not Yet Submitted', cls: 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200' },
  READY_FOR_SUBMISSION: { label: 'Ready to Submit', cls: 'bg-blue-100 dark:bg-blue-900/50 text-[#1E3A8A] dark:text-blue-300' },
  SUBMITTED: { label: 'Submitted for Review', cls: 'bg-blue-600 text-white' },
  UNDER_REVIEW: { label: 'Under Admin Review', cls: 'bg-indigo-600 text-white' },
  CHANGES_REQUESTED: { label: 'Changes Requested', cls: 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300' },
  APPROVED: { label: 'Approved & Live', cls: 'bg-emerald-600 text-white' },
  REJECTED: { label: 'Application Rejected', cls: 'bg-rose-600 text-white' },
  SUSPENDED: { label: 'Store Suspended', cls: 'bg-slate-900 text-amber-300' },
};

export function StoreOnboardingProgressCard({
  refreshSignal,
  onGoToProducts,
  onGoToSettings,
  onSubmitted,
  onProgressLoaded,
}: Props) {
  const [snapshot, setSnapshot] = useState<OnboardingProgressSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successRef, setSuccessRef] = useState<string | null>(null);
  const onProgressLoadedRef = useRef(onProgressLoaded);
  useEffect(() => {
    onProgressLoadedRef.current = onProgressLoaded;
  }, [onProgressLoaded]);

  const loadProgress = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/vendor/onboarding/progress');
      const json = (await res.json()) as OnboardingProgressSnapshot & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not load onboarding progress.');
      setSnapshot(json);
      setError(null);
      onProgressLoadedRef.current?.(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load onboarding progress.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadProgress();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadProgress, refreshSignal]);

  const handleConfirmSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/vendor/onboarding/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'submit_store' }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        submissionRef?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Could not submit application.');
      setReviewOpen(false);
      setSuccessRef(json.submissionRef || 'Submitted');
      await loadProgress();
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <PageSectionSkeleton />;

  if (error && !snapshot) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs font-semibold text-rose-800 dark:text-rose-300">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadProgress();
          }}
          className="inline-flex items-center gap-1 rounded-xl bg-rose-700 px-3 py-1.5 text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  if (!snapshot) return null;

  const badge = STATUS_BADGE[snapshot.approvalStatus] || STATUS_BADGE.ONBOARDING_IN_PROGRESS;
  const pct = Math.min(
    100,
    Math.round((snapshot.productsCount / Math.max(1, snapshot.minProductsRequired)) * 100)
  );
  const remaining = Math.max(0, snapshot.minProductsRequired - snapshot.productsCount);

  return (
    <GlowSection
      variant={snapshot.canSubmit || snapshot.approvalStatus === 'CHANGES_REQUESTED' ? 'prominent' : 'subtle'}
      tone={snapshot.approvalStatus === 'CHANGES_REQUESTED' ? 'amber' : snapshot.canSubmit ? 'emerald' : 'brand'}
      className="space-y-3 p-4 sm:p-5"
    >
      {snapshot.approvalStatus !== 'APPROVED' && (
        <StickyBar
          position="inline-top"
          ariaLabel="Product onboarding progress"
          className="border-[#1E3A8A]/15 dark:border-blue-800/50 bg-[#1E3A8A]/[0.03]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                {snapshot.productsCount} / {snapshot.minProductsRequired} products added ({pct}%)
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {remaining > 0
                  ? `${remaining} more needed before submission`
                  : snapshot.approvalStatus === 'SUBMITTED' || snapshot.approvalStatus === 'UNDER_REVIEW'
                    ? 'Submitted — under Admin review'
                    : 'Minimum reached — ready to submit'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StickyButton variant="secondary" onClick={onGoToProducts} className="min-h-9 px-3 py-1.5 text-xs">
                <Package className="h-3.5 w-3.5" />
                <span>Add Product</span>
              </StickyButton>
              {snapshot.approvalStatus !== 'SUBMITTED' && snapshot.approvalStatus !== 'UNDER_REVIEW' && (
                <StickyButton
                  variant="success"
                  disabled={!snapshot.canSubmit}
                  disabledReason={`Add ${remaining} more product(s) and complete Store Profile`}
                  onClick={() => setReviewOpen(true)}
                  className="min-h-9 px-3 py-1.5 text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{snapshot.approvalStatus === 'CHANGES_REQUESTED' ? 'Resubmit' : 'Submit for Approval'}</span>
                </StickyButton>
              )}
            </div>
          </div>
        </StickyBar>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <GlowBadge
            tone={snapshot.approvalStatus === 'CHANGES_REQUESTED' || snapshot.approvalStatus === 'REJECTED' ? 'amber' : snapshot.approvalStatus === 'APPROVED' ? 'emerald' : 'brand'}
            prominent={snapshot.canSubmit || snapshot.approvalStatus === 'CHANGES_REQUESTED'}
            className={`px-2.5 py-1 text-xs ${badge.cls}`}
          >
            <Clock3 className="h-3 w-3" />
            {badge.label}
          </GlowBadge>
          <h2 className="mt-2 text-base font-extrabold text-slate-950 dark:text-slate-50 sm:text-lg">
            {snapshot.approvalStatus === 'APPROVED'
              ? 'Store Live & Verified'
              : 'Store Onboarding & Approval Checklist'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {snapshot.approvalStatus === 'APPROVED'
              ? 'Keep your shelf inventory updated and add new SKUs anytime.'
              : `Add at least ${snapshot.minProductsRequired} products to submit your store for Admin approval.`}
          </p>
        </div>

        {snapshot.store?.submissionRef && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 px-3 py-1.5 text-right">
            <p className="text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase">Reference</p>
            <p className="font-mono text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
              <CodeText>{snapshot.store.submissionRef}</CodeText>
            </p>
          </div>
        )}
      </div>

      {successRef && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Application submitted! Reference <strong>{successRef}</strong> is now awaiting Admin review.
          </span>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {snapshot.store?.adminFeedback && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-900 dark:text-rose-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <p className="font-extrabold">Admin Review Feedback</p>
            <p className="mt-0.5">{snapshot.store.adminFeedback}</p>
          </div>
        </div>
      )}

      {/* Visual Progress Metrics */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" />
              Store Profile
            </span>
            <span className={snapshot.storeProfileComplete ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}>
              {snapshot.storeProfileComplete ? 'Complete' : 'Action needed'}
            </span>
          </div>
          {!snapshot.storeProfileComplete && (
            <button
              type="button"
              onClick={onGoToSettings}
              className="mt-2 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 underline"
            >
              Finish store details →
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" />
              Products Added
            </span>
            <span className="font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
              {snapshot.productsCount} / {snapshot.minProductsRequired}
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div
              className={`h-full origin-left rounded-full transition-transform duration-300 ${
                remaining === 0 ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
              }`}
              style={{ transform: `scaleX(${pct / 100})` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" />
              Product Images
            </span>
            <span className="font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {snapshot.withImagesCount} / {snapshot.productsCount}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {snapshot.pendingCount > 0
              ? `${snapshot.pendingCount} pending review`
              : `${snapshot.approvedCount} approved`}
          </p>
        </div>
      </div>

      {/* Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          {remaining > 0 ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
              Add {remaining} more product{remaining === 1 ? '' : 's'} to unlock submission.
            </span>
          ) : snapshot.approvalStatus === 'SUBMITTED' || snapshot.approvalStatus === 'UNDER_REVIEW' ? (
            <span className="font-semibold text-[#1E3A8A] dark:text-blue-300">
              Your application is queued for Admin verification. We will notify you on approval.
            </span>
          ) : snapshot.canSubmit ? (
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
              Minimum requirement met! Review your details and submit for approval.
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onGoToProducts}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-[#1E3A8A]/5 dark:bg-blue-500/10 px-3.5 py-2 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-[#1E3A8A]/10 dark:hover:bg-blue-500/20"
          >
            Add Products
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          {snapshot.approvalStatus !== 'APPROVED' && snapshot.approvalStatus !== 'SUBMITTED' && snapshot.approvalStatus !== 'UNDER_REVIEW' && (
            <button
              type="button"
              disabled={!snapshot.canSubmit}
              onClick={() => setReviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-extrabold text-white shadow-2xs transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <Send className="h-3.5 w-3.5" />
              {snapshot.approvalStatus === 'CHANGES_REQUESTED'
                ? 'Resubmit for Approval'
                : 'Submit Store for Approval'}
            </button>
          )}
        </div>
      </div>

      {/* Final Submission Review Modal */}
      {reviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
          onClick={() => setReviewOpen(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="hd-eyebrow">Final Application Review</p>
                <h3 className="mt-1 text-base font-extrabold text-slate-950 dark:text-slate-50">
                  Submit &ldquo;{snapshot.store?.name?.en || 'Your Store'}&rdquo;?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3.5 text-xs text-slate-700 dark:text-slate-300">
              <div className="flex justify-between">
                <span>Store Profile</span>
                <strong className="text-emerald-700 dark:text-emerald-300">Complete</strong>
              </div>
              <div className="flex justify-between">
                <span>Products Added</span>
                <strong>{snapshot.productsCount} (min {snapshot.minProductsRequired})</strong>
              </div>
              <div className="flex justify-between">
                <span>Products with Images</span>
                <strong>{snapshot.withImagesCount} / {snapshot.productsCount}</strong>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Once submitted, our Admin team reviews your store profile and newly added SKUs. You will receive a live notification upon approval or if any corrections are needed.
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-800 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Keep Editing
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSubmit()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </GlowSection>
  );
}
