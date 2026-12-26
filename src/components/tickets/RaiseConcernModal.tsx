'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, LifeBuoy, X } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { getOrderDisplayNumber } from '@/lib/orders/order-queue';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import type { OrderRecord } from '@/types/order';
import type { SupportTicket } from '@/types/ticket';

interface RaiseConcernModalProps {
  order: OrderRecord | null;
  locale: 'en' | 'kn';
  onClose: () => void;
  onCreated: (ticket: SupportTicket) => void;
}

const DELIVERED_STATUSES = new Set(['DELIVERED', 'COMPLETED']);

export function RaiseConcernModal({
  order,
  locale,
  onClose,
  onCreated,
}: RaiseConcernModalProps) {
  const isKn = locale === 'kn';
  const isDelivered = Boolean(order && DELIVERED_STATUSES.has(order.status));

  const chips = isDelivered
    ? [
        { id: 'Missing item', label: isKn ? 'ವಸ್ತು ಕಾಣೆಯಾಗಿದೆ' : 'Missing item' },
        { id: 'Damaged/expired item', label: isKn ? 'ಹಾನಿಗೊಳಗಾದ / ಅವಧಿ ಮೀರಿದ ವಸ್ತು' : 'Damaged/expired item' },
        { id: 'Wrong item delivered', label: isKn ? 'ತಪ್ಪು ವಸ್ತು ತಲುಪಿದೆ' : 'Wrong item delivered' },
        { id: 'Billing/UPI payment issue', label: isKn ? 'ಬಿಲ್ಲಿಂಗ್ / UPI ಪಾವತಿ ಸಮಸ್ಯೆ' : 'Billing/UPI payment issue' },
        { id: 'Other', label: isKn ? 'ಇತರೆ' : 'Other' },
      ]
    : [
        { id: 'Delay in acceptance or delivery', label: isKn ? 'ಒಪ್ಪಿಗೆ ಅಥವಾ ಡೆಲಿವರಿ ವಿಳಂಬ' : 'Delay in acceptance or delivery' },
        { id: 'Want to modify/cancel', label: isKn ? 'ಬದಲಾವಣೆ / ರದ್ದತಿ ಬೇಕು' : 'Want to modify/cancel' },
        { id: 'Store unreachable', label: isKn ? 'ಅಂಗಡಿ ಸಂಪರ್ಕಕ್ಕೆ ಸಿಗುತ್ತಿಲ್ಲ' : 'Store unreachable' },
        { id: 'Other', label: isKn ? 'ಇತರೆ' : 'Other' },
      ];

  const [category, setCategory] = useState(chips[0].id);
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    queueMicrotask(() => {
      setCategory(
        DELIVERED_STATUSES.has(order.status)
          ? 'Missing item'
          : 'Delay in acceptance or delivery'
      );
      setDescription('');
      setPhotos([]);
      setError(null);
    });
  }, [order]);

  if (!order || typeof document === 'undefined') return null;

  const shortOrderNo = getOrderDisplayNumber(order);
  const storeName = sanitizeCustomerDisplayLabel(
    (isKn ? order.storeName?.kn : order.storeName?.en) || order.storeName?.en,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );
  const isOther = category === 'Other';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isOther && description.trim().length < 5) {
      setError(
        isKn
          ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಸಮಸ್ಯೆಯನ್ನು ವಿವರಿಸಿ (ಕನಿಷ್ಠ 5 ಅಕ್ಷರಗಳು).'
          : 'Please describe your concern (at least 5 characters).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/v1/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          category,
          description: description.trim(),
          ...(photos[0] ? { photoUrl: photos[0] } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ticket?: SupportTicket;
        error?: string;
      };
      if (!res.ok || !json.ticket) {
        throw new Error(json.error || 'Could not submit your concern.');
      }
      onCreated(json.ticket);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit concern.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="raise-concern-title"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300">
              <LifeBuoy className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 id="raise-concern-title" className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                {isKn ? 'ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ' : 'Raise a Concern'}
              </h3>
              <p className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                #{shortOrderNo} · {storeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-bold text-rose-800 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
              {isKn ? 'ಸಮಸ್ಯೆಯ ಪ್ರಕಾರವನ್ನು ಆಯ್ಕೆಮಾಡಿ *' : 'What went wrong? *'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {chips.map((chip) => {
                const selected = category === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(chip.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      selected
                        ? 'bg-[#1E3A8A] text-[#F59E0B] shadow-2xs'
                        : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs font-bold text-slate-800 dark:text-slate-200">
            <span>
              {isOther
                ? isKn
                  ? 'ವಿವರಣೆ (ಅಗತ್ಯ) *'
                  : 'Describe your concern *'
                : isKn
                  ? 'ಹೆಚ್ಚುವರಿ ವಿವರಗಳು (ಐಚ್ಛಿಕ)'
                  : 'Additional details (optional)'}
            </span>
            <textarea
              rows={3}
              required={isOther}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isKn
                  ? 'ಆರ್ಡರ್ ಅಥವಾ ವಸ್ತುವಿನ ಬಗ್ಗೆ ಹೆಚ್ಚಿನ ವಿವರಗಳನ್ನು ಬರೆಯಿರಿ...'
                  : 'Share item name, timing, or payment reference if helpful...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none"
            />
          </label>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-2.5">
            <ProductImageUploader
              images={photos}
              onChange={setPhotos}
              maxImages={1}
              compactSingle
              compactStrip
              label={isKn ? 'ಫೋಟೋ ಲಗತ್ತಿಸಿ (ಐಚ್ಛಿಕ)' : 'Attach Photo (optional)'}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[42px] flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
          >
            {isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[42px] flex-[1.4] rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] shadow-sm hover:bg-[#14295F] disabled:opacity-50"
          >
            {submitting
              ? isKn ? 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...' : 'Submitting...'
              : isKn ? 'ಸಮಸ್ಯೆ ಸಲ್ಲಿಸಿ' : 'Submit Concern'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
