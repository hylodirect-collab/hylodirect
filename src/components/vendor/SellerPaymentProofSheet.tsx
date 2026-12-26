'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';
import { buildPlatformUpiDeepLink, isValidTwelveDigitUtr } from '@/lib/payments/upi';
import { CodeText } from '@/components/common/CodeText';
import type { SellerPaymentPurpose, SellerPaymentRecord } from '@/types/payment';

interface SellerPaymentProofSheetProps {
  open: boolean;
  onClose: () => void;
  storeId: string;
  defaultPurpose: SellerPaymentPurpose;
  defaultAmount: number;
  planId?: string;
  planName?: string;
  duesBalance?: number;
  onSubmitted?: () => Promise<void> | void;
}

interface PlatformPaymentConfigView {
  upiId: string;
  upiName: string;
  isConfigured: boolean;
}

export function SellerPaymentProofSheet({
  open,
  onClose,
  storeId,
  defaultPurpose,
  defaultAmount,
  planId,
  planName,
  duesBalance = 0,
  onSubmitted,
}: SellerPaymentProofSheetProps) {
  const t = useTranslations('sellerPayments');
  const isKn = useLocale() === 'kn';
  const { maxHeightPx } = useVisualViewportHeight(open, 16);
  useBackDismiss(open, onClose);

  const [purpose, setPurpose] = useState<SellerPaymentPurpose>(defaultPurpose);
  const [amountInput, setAmountInput] = useState<string>(
    defaultAmount > 0 ? String(Math.round(defaultAmount)) : ''
  );
  const [utrInput, setUtrInput] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [upiConfig, setUpiConfig] = useState<PlatformPaymentConfigView | null>(null);
  const [recentPayments, setRecentPayments] = useState<SellerPaymentRecord[]>([]);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadPaymentsData = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await apiFetch(
        `/api/v1/vendor/payments?storeId=${encodeURIComponent(storeId)}&limit=10`,
        { cache: 'no-store' }
      );
      const data = (await res.json().catch(() => ({}))) as {
        platformPaymentConfig?: PlatformPaymentConfigView;
        payments?: SellerPaymentRecord[];
        error?: string;
      };
      if (res.ok) {
        if (data.platformPaymentConfig) setUpiConfig(data.platformPaymentConfig);
        if (Array.isArray(data.payments)) setRecentPayments(data.payments);
      }
    } catch {
      // non-fatal; user still sees form
    } finally {
      setLoadingConfig(false);
    }
  }, [storeId]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      setPurpose(defaultPurpose);
      setAmountInput(defaultAmount > 0 ? String(Math.round(defaultAmount)) : '');
      setUtrInput('');
      setScreenshotUrl('');
      setErrorMsg(null);
      setSuccessMsg(null);
      void loadPaymentsData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [open, defaultPurpose, defaultAmount, loadPaymentsData]);

  if (!open) return null;

  const parsedAmount = Number(amountInput);
  const effectiveAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const fixedPlanAmount = purpose === 'PLAN' && Boolean(planId) && defaultAmount > 0;
  const deepLink = upiConfig?.upiId
    ? buildPlatformUpiDeepLink({
        upiId: upiConfig.upiId,
        upiName: upiConfig.upiName,
        amount: effectiveAmount,
        purpose,
        storeId,
      })
    : null;

  const handleScreenshotChange = async (file: File | null) => {
    if (!file) return;
    setUploadingImage(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('preset', 'product');
      formData.append('folder', 'hylodirect/seller-payments');
      const res = await apiFetch('/api/v1/media/upload', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        throw new Error(data.error || t('UNSUPPORTED_SCREENSHOT'));
      }
      setScreenshotUrl(data.url);
    } catch (uploadErr) {
      setErrorMsg(uploadErr instanceof Error ? uploadErr.message : t('UNSUPPORTED_SCREENSHOT'));
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCopyUpi = async () => {
    if (!upiConfig?.upiId || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(upiConfig.upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg(isKn ? 'ಮಾನ್ಯವಾದ ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.' : 'Enter a valid amount greater than 0.');
      return;
    }
    const cleanUtr = utrInput.trim();
    if (!isValidTwelveDigitUtr(cleanUtr)) {
      setErrorMsg(t('INVALID_UTR'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/v1/vendor/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          purpose,
          amount: parsedAmount,
          utr: cleanUtr,
          ...(screenshotUrl ? { screenshotUrl } : {}),
          ...(purpose === 'PLAN' && planId ? { planId } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        payment?: SellerPaymentRecord;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        const code = data.code || '';
        if (code === 'DUPLICATE_UTR') throw new Error(t('DUPLICATE_UTR'));
        if (code === 'INVALID_UTR') throw new Error(t('INVALID_UTR'));
        if (code === 'RATE_LIMITED') throw new Error(t('RATE_LIMITED'));
        if (code === 'UNSUPPORTED_SCREENSHOT') throw new Error(t('UNSUPPORTED_SCREENSHOT'));
        throw new Error(data.error || 'Could not submit UTR.');
      }

      if (data.payment) {
        setRecentPayments((prev) => [data.payment!, ...prev.filter((p) => p.id !== data.payment!.id)]);
      }
      setUtrInput('');
      setScreenshotUrl('');
      setSuccessMsg(t('submitSuccess'));
      await onSubmitted?.();
    } catch (submitErr) {
      setErrorMsg(submitErr instanceof Error ? submitErr.message : 'Could not submit payment proof.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close payment sheet"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="seller-payment-proof-title"
        style={maxHeightPx ? { maxHeight: `${maxHeightPx}px` } : undefined}
        className="relative z-10 flex max-h-[88dvh] w-full max-w-lg min-w-0 flex-col overflow-hidden rounded-t-3xl bg-white dark:bg-slate-900 shadow-2xl sm:rounded-3xl"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2
              id="seller-payment-proof-title"
              className="truncate text-base font-extrabold text-slate-950 dark:text-slate-50"
            >
              {purpose === 'PLAN' ? t('payPlanTitle') : t('payDuesTitle')}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {purpose === 'PLAN'
                ? planName || t('purposePlan')
                : `${t('purposeDues')} · ${formatInr(duesBalance)}`}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-w-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:px-5">
          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </p>
          )}
          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Direct UPI Deep-Link Card */}
          <div className="space-y-2.5 rounded-2xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-[#1E3A8A]/5 dark:bg-blue-500/10 p-3 text-xs text-[#1E3A8A] dark:text-blue-300">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Wallet className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate font-extrabold text-slate-950 dark:text-slate-50">
                    {upiConfig?.upiName || 'HyloDirect'}
                  </p>
                  {loadingConfig ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">...</p>
                  ) : upiConfig?.isConfigured ? (
                    <p className="truncate font-semibold text-[#1E3A8A] dark:text-blue-300">
                      <CodeText>{upiConfig.upiId}</CodeText>
                    </p>
                  ) : (
                    <p className="text-[11px] text-amber-800 dark:text-amber-300">{t('upiNotConfigured')}</p>
                  )}
                </div>
              </div>
              {upiConfig?.isConfigured && (
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                >
                  {copiedUpi ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUpi ? t('upiCopied') : t('copyUpi')}
                </button>
              )}
            </div>

            {deepLink && (
              <a
                href={deepLink}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#059669]"
              >
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {t('payHyloViaUpi')} · {formatInr(effectiveAmount)}
                </span>
              </a>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">{t('amountLabel')}</span>
              <input
                type="number"
                inputMode="decimal"
                min={1}
                step="1"
                required
                readOnly={fixedPlanAmount}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-bold text-slate-900 dark:text-slate-100 read-only:bg-slate-50 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">{t('utrLabel')}</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{12}"
                maxLength={12}
                required
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
                placeholder={t('utrPlaceholder')}
                className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-code-id text-sm font-bold tracking-wider text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:tracking-normal focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none"
              />
            </label>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">{t('screenshotLabel')}</span>
              {screenshotUrl ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs">
                  <span className="truncate font-bold text-emerald-800 dark:text-emerald-300">{t('screenshotUploaded')}</span>
                  <button
                    type="button"
                    onClick={() => setScreenshotUrl('')}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('removeScreenshot')}
                  </button>
                </div>
              ) : (
                <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50/50">
                  {uploadingImage ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>{t('uploadingScreenshot')}</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('uploadScreenshot')}</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingImage || submitting}
                    className="sr-only"
                    onChange={(e) => {
                      const chosen = e.target.files?.[0] || null;
                      e.target.value = '';
                      void handleScreenshotChange(chosen);
                    }}
                  />
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || uploadingImage}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 text-sm font-extrabold text-white shadow-xs hover:bg-[#1E3A8A]/90 disabled:opacity-55"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{t('submitting')}</span>
                </>
              ) : (
                <span>{t('submitUtr')}</span>
              )}
            </button>
          </form>

          {recentPayments.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
              <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t('recentSubmissions')}
              </p>
              <ul className="space-y-2">
                {recentPayments.slice(0, 5).map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900 dark:text-slate-100">
                        {item.purpose === 'PLAN' ? t('purposePlan') : t('purposeDues')} ·{' '}
                        {formatInr(item.amount)}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          item.status === 'APPROVED'
                            ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                            : item.status === 'REJECTED'
                              ? 'bg-rose-100 dark:bg-rose-900/45 text-rose-800 dark:text-rose-300'
                              : 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {item.status === 'APPROVED'
                          ? t('statusApproved')
                          : item.status === 'REJECTED'
                            ? t('statusRejected')
                            : t('statusPending')}
                      </span>
                    </div>
                    <p className="mt-1 font-code-id text-[11px] text-slate-600 dark:text-slate-300">UTR: {item.utr}</p>
                    {item.status === 'REJECTED' && item.rejectReason && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                        {t('rejectReason')}: {item.rejectReason}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
