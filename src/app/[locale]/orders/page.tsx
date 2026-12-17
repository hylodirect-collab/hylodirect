'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, KeyRound, Lock, Clock, Wallet } from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { OrderRecord } from '@/types/order';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { getHyloMessage } from '@/lib/messages/catalog';
import { HyloAsset } from '@/components/common/HyloBrandAssets';

function getLocalizedStatusLabel(status: string, isKn: boolean): string {
  switch (status) {
    case 'PENDING_ACCEPTANCE':
      return isKn
        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0C97\u0CC6\u0C97\u0CC6 \u0C95\u0CBE\u0CAF\u0CC1\u0CA4\u0CCD\u0CA4\u0CBF\u0CA6\u0CC6'
        : 'Waiting for Store';
    case 'ACCEPTED':
      return isKn
        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0C95\u0CCA\u0C82\u0CA1\u0CBF\u0CA6\u0CC6 (UPI \u0CAA\u0CBE\u0CB5\u0CA4\u0CBF\u0CB8\u0CBF)'
        : 'Accepted (Pay UPI)';
    case 'PREPARING':
      return isKn
        ? '\u0CAA\u0CCD\u0CAF\u0CBE\u0C95\u0CBF\u0C82\u0C97\u0CCD \u0C86\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CBF\u0CA6\u0CC6'
        : 'Packing Items';
    case 'READY_FOR_PICKUP':
      return isKn
        ? '\u0CAA\u0CCD\u0CAF\u0CBE\u0C95\u0CCD \u0CB8\u0CBF\u0CA6\u0CCD\u0CA7\u0CB5\u0CBE\u0C97\u0CBF\u0CA6\u0CC6'
        : 'Ready at Counter';
    case 'OUT_FOR_DELIVERY':
      return isKn
        ? '\u0CA6\u0CBE\u0CB0\u0CBF\u0CAF\u0CB2\u0CCD\u0CB2\u0CBF\u0CA6\u0CC6'
        : 'Out for Delivery';
    case 'DELIVERED':
      return isKn
        ? '\u0CA4\u0CB2\u0CC1\u0CAA\u0CBF\u0CA6\u0CC6'
        : 'Completed';
    case 'AUTO_CANCELLED':
      return isKn
        ? '\u0CB8\u0CAE\u0CAF \u0CAE\u0CC0\u0CB0\u0CBF \u0CB0\u0CA6\u0CCD\u0CA6\u0CBE\u0C97\u0CBF\u0CA6\u0CC6'
        : 'Auto-Cancelled';
    case 'REJECTED':
      return isKn
        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0CA4\u0CBF\u0CB0\u0CB8\u0CCD\u0C95\u0CB0\u0CBF\u0CB8\u0CBF\u0CA6\u0CC6'
        : 'Rejected by Store';
    default:
      return status;
  }
}

export default function CustomerOrdersPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready } = useAuthSession();
  const placedOrderId = searchParams.get('placed') === '1' ? searchParams.get('orderId') : null;

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace(`/${locale}/login?next=${encodeURIComponent(`/${locale}/orders`)}`);
      return;
    }

    let active = true;
    void apiFetch('/api/v1/customer/orders')
      .then(async (response) => {
        const result = (await response.json()) as { orders?: OrderRecord[]; error?: string };
        if (!response.ok) throw new Error(result.error || 'Could not load your orders.');
        if (active) setOrders(result.orders || []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load your orders.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale, ready, router, user]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link
            href={`/${locale}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E3A8A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            {isKn
              ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0C97\u0CB3\u0CBF\u0C97\u0CC6 \u0CB9\u0CBF\u0C82\u0CA4\u0CBF\u0CB0\u0CC1\u0C97\u0CBF'
              : 'Back to Market'}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {placedOrderId && (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5" role="status">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div>
                <h2 className="font-extrabold text-emerald-900">
                  {isKn ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಲಾಗಿದೆ!' : 'Order placed successfully'}
                </h2>
                <p className="mt-1 text-sm text-emerald-900/80">
                  {isKn
                    ? 'ಅಂಗಡಿಯ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯಿರಿ. ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿಸಿ.'
                    : 'Your store is confirming availability. Pay by UPI only after it accepts.'}
                </p>
                <p className="mt-1 text-xs font-semibold text-emerald-800">
                  {isKn ? 'ಆರ್ಡರ್' : 'Order'} #{placedOrderId.slice(0, 8)}
                </p>
              </div>
            </div>
          </section>
        )}
        <div>
          <h1 className="text-xl font-extrabold text-[#1E3A8A]">
            {isKn ? '\u0CA8\u0CA8\u0CCD\u0CA8 \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD\u200C\u0C97\u0CB3\u0CC1' : 'My Orders'}
          </h1>
          <p className="text-xs text-slate-600">
            {isKn
              ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF\u0CB5\u0CB0\u0CC1 \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0CA6 \u0CA4\u0C95\u0CCD\u0CB7\u0CA3 \u0C87\u0CB2\u0CCD\u0CB2\u0CBF UPI \u0C90\u0CA1\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CCD\u0CA5\u0CBF\u0CA4\u0CBF \u0C95\u0CBE\u0CA3\u0CBF\u0CB8\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6.'
              : 'Your store UPI ID and live order status appear here once accepted.'}
          </p>
        </div>

        {loading ? (
          <div role="status" aria-live="polite" aria-busy="true" className="flex items-center gap-2 text-sm text-slate-600">
            <HyloSpinner size="sm" label={null} />
            <span>{isKn ? 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗಳನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ...' : 'Finding your orders...'}</span>
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            <HyloAsset kind="empty-orders" alt={isKn ? 'ಆರ್ಡರ್‌ಗಳಿಲ್ಲ' : 'No orders'} className="mx-auto h-32 w-44" />
            {getHyloMessage('order', 'empty', locale)}
          </div>
        ) : (
          orders.map((ord) => {
            const storeLabel = (isKn ? ord.storeName.kn : ord.storeName.en) || ord.storeName.en;
            return (
              <div
                key={ord.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{storeLabel}</p>
                    <p className="text-[11px] text-slate-500">
                      Order #{ord.id.slice(0, 8)} â€¢ {ord.fulfillmentMode.replace('_', ' ')}
                    </p>
                  </div>

                  {!['AUTO_CANCELLED', 'REJECTED', 'CANCELLED'].includes(ord.status) && (
                    <div
                      className="grid grid-cols-5 gap-1"
                      role="progressbar"
                      aria-label={isKn ? 'ಆರ್ಡರ್ ಪ್ರಗತಿ' : 'Order progress'}
                      aria-valuemin={1}
                      aria-valuemax={5}
                      aria-valuenow={
                        ord.status === 'PENDING_ACCEPTANCE' ? 1 :
                        ord.status === 'ACCEPTED' ? 2 :
                        ord.status === 'PREPARING' ? 3 :
                        ord.status === 'READY_FOR_PICKUP' || ord.status === 'OUT_FOR_DELIVERY' ? 4 : 5
                      }
                    >
                      {[
                        isKn ? 'ಕಳುಹಿಸಲಾಗಿದೆ' : 'Placed',
                        isKn ? 'ಒಪ್ಪಿಗೆ' : 'Accepted',
                        isKn ? 'ಸಿದ್ಧತೆ' : 'Preparing',
                        isKn ? 'ಸಿದ್ಧ' : 'Ready',
                        isKn ? 'ಪೂರ್ಣ' : 'Done',
                      ].map((step, index) => {
                        const current =
                          ord.status === 'PENDING_ACCEPTANCE' ? 1 :
                          ord.status === 'ACCEPTED' ? 2 :
                          ord.status === 'PREPARING' ? 3 :
                          ord.status === 'READY_FOR_PICKUP' || ord.status === 'OUT_FOR_DELIVERY' ? 4 : 5;
                        return (
                          <div key={step} className="min-w-0">
                            <div className={`h-1.5 rounded-full ${index < current ? 'bg-[#10B981]' : 'bg-slate-200'}`} />
                            <p className={`mt-1 truncate text-[9px] font-semibold ${index < current ? 'text-emerald-800' : 'text-slate-400'}`}>
                              {step}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#1E3A8A]/10 px-3 py-1 text-xs font-bold text-[#1E3A8A]">
                      {getLocalizedStatusLabel(ord.status, isKn)}
                    </span>
                    {ord.couponCode && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-[#10B981]">
                        {ord.couponCode} (-INR {ord.discountAmount || 0})
                      </span>
                    )}
                    <span className="text-sm font-extrabold text-slate-900">INR {ord.grandTotal}</span>
                  </div>
                </div>

                {ord.status === 'PENDING_ACCEPTANCE' && (
                  <p className="flex items-center gap-1.5 rounded-xl bg-[#F59E0B]/15 px-3 py-2 text-xs text-[#1E3A8A]">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isKn ? (
                        <>
                          {'\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF\u0CB5\u0CB0\u0CC1 \u0CAA\u0CB0\u0CBF\u0CB6\u0CC0\u0CB2\u0CBF\u0CB8\u0CC1\u0CA4\u0CCD\u0CA4\u0CBF\u0CA6\u0CCD\u0CA6\u0CBE\u0CB0\u0CC6 ('}
                          <strong>
                            {new Date(ord.acceptDeadlineAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </strong>
                          {' \u0C92\u0CB3\u0C97\u0CC6 \u0C92\u0CAA\u0CCD\u0CAA\u0CA6\u0CBF\u0CA6\u0CCD\u0CA6\u0CB0\u0CC6 \u0CA4\u0CBE\u0CA8\u0CBE\u0C97\u0CBF\u0CAF\u0CC7 \u0CB0\u0CA6\u0CCD\u0CA6\u0CBE\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6).'}
                        </>
                      ) : (
                        <>
                          Waiting for store acceptance (auto-cancels if unaccepted by{' '}
                          <strong>
                            {new Date(ord.acceptDeadlineAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </strong>
                          ).
                        </>
                      )}
                    </span>
                  </p>
                )}

                {['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(
                  ord.status
                ) &&
                  ord.storeUpiId && (
                    <div className="flex items-center gap-2 rounded-xl border border-[#1E3A8A]/20 bg-[#1E3A8A]/5 px-3 py-2.5 text-xs text-[#1E3A8A]">
                      <Wallet className="h-4 w-4 shrink-0 text-[#10B981]" />
                      <span>
                        {isKn ? (
                          <>
                            {'\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0CA6\u0CC6! \u0C88\u0C97 \u0CA8\u0CC7\u0CB0\u0CB5\u0CBE\u0C97\u0CBF \u0C88 UPI \u0C97\u0CC6 '}
                            <strong>INR {ord.grandTotal}</strong>
                            {' \u0CAA\u0CBE\u0CB5\u0CA4\u0CBF\u0CB8\u0CBF: '}
                            <strong className="underline">{ord.storeUpiId}</strong>
                          </>
                        ) : (
                          <>
                            Store accepted! Pay <strong>INR {ord.grandTotal}</strong> directly via UPI
                            to <strong className="underline">{ord.storeUpiId}</strong>
                          </>
                        )}
                      </span>
                    </div>
                  )}

                {ord.pickupCode && (
                  <div className="flex items-center gap-2 rounded-xl bg-[#10B981]/10 px-3 py-2 text-xs font-bold text-[#10B981]">
                    <KeyRound className="h-4 w-4" />
                    <span>
                      {isKn
                        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF\u0CB2\u0CCD\u0CB2\u0CBF \u0CA4\u0CCB\u0CB0\u0CBF\u0CB8\u0CAC\u0CC7\u0C95\u0CBE\u0CA6 OTP: '
                        : 'Self-Pickup OTP: '}
                      <span className="text-base tracking-widest">{ord.pickupCode}</span>
                    </span>
                  </div>
                )}

                {(ord.isLockedForEdit || ord.isLockedForCancel) && (
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                    <Lock className="h-3.5 w-3.5" />
                    <span>
                      {isKn
                        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0CA6 \u0CA8\u0C82\u0CA4\u0CB0 \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD \u0CAC\u0CA6\u0CB2\u0CBE\u0CB5\u0CA3\u0CC6 \u0CB2\u0CBE\u0C95\u0CCD \u0C86\u0C97\u0CBF\u0CB0\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6.'
                        : 'Post-acceptance edit & cancellation lock active.'}
                    </span>
                  </p>
                )}
              </div>
            );
          })
        )}
      </main>
    </div>
  );
}
