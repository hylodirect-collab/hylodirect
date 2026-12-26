'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { StatusPill } from '@/components/common/BrandUI';
import { CodeText } from '@/components/common/CodeText';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';
import type { SellerPaymentRecord, SellerPaymentStatus } from '@/types/payment';

interface Props {
  canReviewPayments: boolean;
  onDataChanged?: () => void;
}

type StatusFilter = SellerPaymentStatus | 'ALL';

export function AdminPaymentsQueue({ canReviewPayments, onDataChanged }: Props) {
  const t = useTranslations('sellerPayments');
  const isKn = useLocale() === 'kn';

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('PENDING');
  const [payments, setPayments] = useState<SellerPaymentRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [approveTarget, setApproveTarget] = useState<SellerPaymentRecord | null>(null);
  const [rejectTarget, setRejectTarget] = useState<SellerPaymentRecord | null>(null);

  const loadPayments = useCallback(
    async (filter: StatusFilter, cursor?: string | null, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const qs = new URLSearchParams({
          status: filter,
          limit: '20',
        });
        if (cursor) qs.set('cursor', cursor);
        const res = await apiFetch(`/api/v1/admin/payments?${qs.toString()}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          payments?: SellerPaymentRecord[];
          nextCursor?: string | null;
          hasMore?: boolean;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not load seller payments.');
        const rows = Array.isArray(data.payments) ? data.payments : [];
        setPayments((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...rows.filter((p) => !seen.has(p.id))];
        });
        setNextCursor(data.nextCursor || null);
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load pending payments.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPayments(statusFilter, null, false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [statusFilter, loadPayments]);

  const executeReview = async (
    payment: SellerPaymentRecord,
    action: 'APPROVE' | 'REJECT',
    rejectReason?: string
  ) => {
    setReviewingId(payment.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId: payment.id,
          action,
          ...(action === 'REJECT' && rejectReason ? { rejectReason } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        payment?: SellerPaymentRecord;
        autoUnpaused?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Review action failed.');

      if (action === 'APPROVE') {
        setApproveTarget(null);
        setFeedback(
          `Approved ${formatInr(payment.amount)} (${payment.purpose}) for ${payment.storeName || payment.storeId}${data.autoUnpaused ? ' · Store auto-unpaused' : ''}.`
        );
      } else {
        setRejectTarget(null);
        setFeedback(`Rejected payment proof UTR ${payment.utr}.`);
      }

      await loadPayments(statusFilter, null, false);
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not complete review.');
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 dark:bg-blue-500/15 text-[#1E3A8A] dark:text-blue-300">
            <Wallet className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
              {t('pendingPayments')}
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Seller UPI UTR &amp; screenshot verifications
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadPayments(statusFilter, null, false)}
          disabled={loading}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-1">
        {(
          [
            { id: 'PENDING', label: t('statusPending') },
            { id: 'APPROVED', label: t('statusApproved') },
            { id: 'REJECTED', label: t('statusRejected') },
            { id: 'ALL', label: t('allStatuses') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`min-h-11 truncate rounded-lg px-2 text-xs font-extrabold transition ${
              statusFilter === tab.id
                ? 'bg-[#1E3A8A] text-white shadow-2xs'
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/70'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!canReviewPayments && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Read-only role: Approve/Reject requires Settings or Store Ops permission.</span>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
      {feedback && (
        <p role="status" className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          {feedback}
        </p>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-10 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-[#1E3A8A] dark:text-blue-300" />
          <span>Loading payments queue...</span>
        </div>
      ) : payments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
          {t('noPayments')}
        </div>
      ) : (
        <div className="space-y-2.5">
          {payments.map((payment) => {
            const busy = reviewingId === payment.id;
            const submittedLabel = payment.submittedAt
              ? new Date(String(payment.submittedAt)).toLocaleString(isKn ? 'kn-IN' : 'en-IN')
              : '—';

            return (
              <div
                key={payment.id}
                className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                        {payment.storeName || payment.storeId}
                      </p>
                      <StatusPill tone={payment.purpose === 'PLAN' ? 'brand' : 'info'}>
                        {payment.purpose === 'PLAN' ? t('purposePlan') : t('purposeDues')}
                      </StatusPill>
                      {payment.storeIsPausedForDues && (
                        <StatusPill tone="danger">Paused for dues</StatusPill>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {payment.storeCityId ? `${payment.storeCityId} · ` : ''}
                      {submittedLabel}
                      {typeof payment.storeDuesBalance === 'number'
                        ? ` · Current dues: ${formatInr(payment.storeDuesBalance)}`
                        : ''}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-base font-extrabold tabular-nums text-[#1E3A8A] dark:text-blue-300">
                      {formatInr(payment.amount)}
                    </p>
                    <StatusPill
                      tone={
                        payment.status === 'APPROVED'
                          ? 'success'
                          : payment.status === 'REJECTED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {payment.status === 'APPROVED'
                        ? t('statusApproved')
                        : payment.status === 'REJECTED'
                          ? t('statusRejected')
                          : t('statusPending')}
                    </StatusPill>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">UTR:</span>
                  <CodeText className="font-bold text-slate-950 dark:text-slate-50">{payment.utr}</CodeText>
                  {payment.planId && (
                    <span className="rounded-md bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800">
                      Plan: {payment.planId}
                    </span>
                  )}
                  {payment.screenshotUrl && (
                    <a
                      href={payment.screenshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      {t('viewScreenshot')}
                    </a>
                  )}
                </div>

                {payment.status === 'REJECTED' && payment.rejectReason && (
                  <p className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
                    {t('rejectReason')}: {payment.rejectReason}
                  </p>
                )}

                {payment.status === 'PENDING' && canReviewPayments && (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setApproveTarget(payment)}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-4 text-xs font-extrabold text-white hover:bg-[#059669] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('approve')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRejectTarget(payment)}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-4 text-xs font-extrabold text-rose-800 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('reject')}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {hasMore && nextCursor && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => void loadPayments(statusFilter, nextCursor, true)}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-55"
        >
          {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{t('loadMore')}</span>
        </button>
      )}

      <ConfirmModal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        busy={Boolean(approveTarget && reviewingId === approveTarget.id)}
        severity="info"
        title={t('confirmApproveTitle')}
        entityName={
          approveTarget
            ? `${approveTarget.storeName || approveTarget.storeId} · ${formatInr(approveTarget.amount)}`
            : undefined
        }
        impactSummary={
          approveTarget
            ? `${approveTarget.purpose === 'PLAN' ? t('purposePlan') : t('purposeDues')} · UTR ${approveTarget.utr}`
            : undefined
        }
        description={t('confirmApproveDesc')}
        confirmLabel={t('approve')}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
        onConfirm={async () => {
          if (approveTarget) {
            await executeReview(approveTarget, 'APPROVE');
          }
        }}
      />

      <ConfirmModal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        busy={Boolean(rejectTarget && reviewingId === rejectTarget.id)}
        severity="danger"
        title={t('confirmRejectTitle')}
        entityName={
          rejectTarget
            ? `${rejectTarget.storeName || rejectTarget.storeId} · ${formatInr(rejectTarget.amount)}`
            : undefined
        }
        impactSummary={rejectTarget ? `UTR ${rejectTarget.utr}` : undefined}
        description={t('confirmRejectDesc')}
        showReasonInput
        reasonRequired
        reasonPlaceholder={t('rejectReasonPlaceholder')}
        confirmLabel={t('reject')}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
        onConfirm={async (extra) => {
          if (rejectTarget) {
            await executeReview(rejectTarget, 'REJECT', extra?.reason);
          }
        }}
      />
    </div>
  );
}
