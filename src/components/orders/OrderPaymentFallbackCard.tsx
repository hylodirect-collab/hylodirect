'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { Download, QrCode } from 'lucide-react';
import { CopyChip } from '@/components/ui/glass-controls';
import { formatInr } from '@/lib/format/currency';

interface OrderPaymentFallbackCardProps {
  locale: 'en' | 'kn';
  upiId: string;
  payableAmount: number;
  upiDeepLink: string | null;
  merchantQrImageUrl?: string | null;
  orderDisplayRef: string;
}

function addCloudinaryAttachmentFlag(url: string): string {
  const marker = '/image/upload/';
  if (!url.includes(marker)) return url;
  return url.replace(marker, `${marker}fl_attachment/`);
}

export function OrderPaymentFallbackCard({
  locale,
  upiId,
  payableAmount,
  upiDeepLink,
  merchantQrImageUrl,
  orderDisplayRef,
}: OrderPaymentFallbackCardProps) {
  const tPay = useTranslations('ordersPayment');
  const [generatedQr, setGeneratedQr] = useState<{ uri: string; dataUrl: string } | null>(null);
  const [savingQr, setSavingQr] = useState(false);

  const cleanMerchantQr =
    typeof merchantQrImageUrl === 'string' && merchantQrImageUrl.trim()
      ? merchantQrImageUrl.trim()
      : null;

  useEffect(() => {
    if (cleanMerchantQr || !upiDeepLink) {
      return;
    }

    let cancelled = false;
    QRCode.toDataURL(upiDeepLink, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setGeneratedQr({ uri: upiDeepLink, dataUrl });
        }
      })
      .catch(() => {
        // Non-fatal; Copy UPI ID & Amount remain available
      });

    return () => {
      cancelled = true;
    };
  }, [cleanMerchantQr, upiDeepLink]);

  const effectiveGeneratedQr =
    !cleanMerchantQr && upiDeepLink && generatedQr?.uri === upiDeepLink
      ? generatedQr.dataUrl
      : null;
  const activeQrSrc = cleanMerchantQr || effectiveGeneratedQr;
  const formattedAmountCopy =
    Number.isFinite(payableAmount) && payableAmount > 0
      ? Number.isInteger(payableAmount)
        ? String(payableAmount)
        : payableAmount.toFixed(2)
      : '';
  const safeFileSlug = orderDisplayRef.replace(/[^a-zA-Z0-9_-]/g, '') || 'order';

  const handleSaveQr = async () => {
    if (!activeQrSrc) return;
    setSavingQr(true);
    try {
      if (activeQrSrc.startsWith('data:')) {
        const anchor = document.createElement('a');
        anchor.href = activeQrSrc;
        anchor.download = `hylodirect-upi-${safeFileSlug}.png`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        return;
      }

      const response = await fetch(activeQrSrc, { mode: 'cors' });
      if (!response.ok) throw new Error('QR fetch failed');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `hylodirect-upi-${safeFileSlug}.webp`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      const anchor = document.createElement('a');
      anchor.href = addCloudinaryAttachmentFlag(activeQrSrc);
      anchor.download = `hylodirect-upi-${safeFileSlug}`;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      setSavingQr(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-3 text-slate-900 dark:text-slate-100">
      <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
        {tPay('otherWaysToPay')}
      </p>

      <div className="space-y-2">
        {upiId && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/75 px-2.5 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{tPay('storeUpiIdLabel')}</p>
              <p className="break-all font-code-id text-xs font-bold text-slate-900 dark:text-slate-100">{upiId}</p>
            </div>
            <CopyChip
              value={upiId}
              locale={locale}
              label={tPay('copyUpiId')}
              className="min-h-11 shrink-0"
            />
          </div>
        )}

        {formattedAmountCopy && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/75 px-2.5 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{tPay('payableAmountLabel')}</p>
              <p className="text-sm font-extrabold tabular-nums text-slate-950 dark:text-slate-50">
                {formatInr(payableAmount)}
              </p>
            </div>
            <CopyChip
              value={formattedAmountCopy}
              locale={locale}
              label={tPay('copyAmount')}
              className="min-h-11 shrink-0"
            />
          </div>
        )}
      </div>

      {activeQrSrc && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-3 text-center">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">
            <QrCode className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
            <span>{cleanMerchantQr ? tPay('merchantQrLabel') : tPay('scanOrSaveQrLabel')}</span>
          </div>
          <div className="w-40 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-2xs dark:border-slate-700 dark:bg-white">
            <img
              src={activeQrSrc}
              alt={tPay('qrAlt')}
              className="aspect-square h-auto w-full object-contain"
            />
          </div>
          <button
            type="button"
            disabled={savingQr}
            onClick={() => void handleSaveQr()}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {savingQr ? tPay('savingQr') : tPay('saveQr')}
          </button>
        </div>
      )}
    </div>
  );
}
