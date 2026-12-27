'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, Clock, ImagePlus, RotateCw, Trash2, Upload, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { prepareSquareWebp } from '@/lib/media/studio-canvas';
import { resolveProductImage } from '@/lib/media/product-images';
import type { StoreItem, SubmittedProductImages } from '@/types/inventory';

type SlotKey = 'front' | 'back' | 'detail';

interface SlotDraft {
  file: File;
  rotation: number;
  blob: Blob;
  previewUrl: string;
}

interface Props {
  item: StoreItem;
  storeId: string;
  onSubmitted?: (patch: {
    submittedImages: SubmittedProductImages;
    imageSubmissionStatus: 'PENDING';
    imageSubmissionUpdatedAt: string;
  }) => void;
}

export function SellerImageSubmissionSlots({ item, storeId, onSubmitted }: Props) {
  const t = useTranslations('imageSubmissions');
  const [drafts, setDrafts] = useState<Partial<Record<SlotKey, SlotDraft>>>({});
  const [existingUrls, setExistingUrls] = useState<SubmittedProductImages>(
    () => item.submittedImages || {}
  );
  const [status, setStatus] = useState<StoreItem['imageSubmissionStatus']>(
    item.imageSubmissionStatus
  );
  const [note, setNote] = useState<string>(item.imageSubmissionNote || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      Object.values(drafts).forEach((d) => {
        if (d?.previewUrl) URL.revokeObjectURL(d.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const slots: Array<{ key: SlotKey; label: string }> = [
    { key: 'front', label: t('slotFront') },
    { key: 'back', label: t('slotBack') },
    { key: 'detail', label: t('slotDetail') },
  ];

  const handleSelectFile = async (slotKey: SlotKey, file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const prepared = await prepareSquareWebp(file, 0);
      setDrafts((prev) => {
        const old = prev[slotKey];
        if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
        return {
          ...prev,
          [slotKey]: { file, rotation: 0, blob: prepared.blob, previewUrl: prepared.previewUrl },
        };
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('submitError'));
    }
  };

  const handleRotate = async (slotKey: SlotKey) => {
    const current = drafts[slotKey];
    if (!current) return;
    const nextRot = (current.rotation + 90) % 360;
    try {
      const prepared = await prepareSquareWebp(current.file, nextRot);
      URL.revokeObjectURL(current.previewUrl);
      setDrafts((prev) => ({
        ...prev,
        [slotKey]: { file: current.file, rotation: nextRot, blob: prepared.blob, previewUrl: prepared.previewUrl },
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('submitError'));
    }
  };

  const handleRemove = (slotKey: SlotKey) => {
    setDrafts((prev) => {
      const next = { ...prev };
      if (next[slotKey]?.previewUrl) URL.revokeObjectURL(next[slotKey]!.previewUrl);
      delete next[slotKey];
      return next;
    });
    setExistingUrls((prev) => {
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
  };

  const uploadSlotBlob = async (slotKey: SlotKey, blob: Blob): Promise<string> => {
    const formData = new FormData();
    formData.append('preset', 'product');
    formData.append('folder', `hylodirect/seller-submissions/${storeId}/${item.id}`);
    formData.append('file', new File([blob], `${slotKey}.webp`, { type: 'image/webp' }));

    const res = await apiFetch('/api/v1/media/upload', {
      method: 'POST',
      body: formData,
    });
    const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !json.url) {
      throw new Error(json.error || t('submitError'));
    }
    return resolveProductImage(json.url, 'detail');
  };

  const handleSubmit = async () => {
    const hasAny =
      Boolean(drafts.front || existingUrls.front) ||
      Boolean(drafts.back || existingUrls.back) ||
      Boolean(drafts.detail || existingUrls.detail);
    if (!hasAny) {
      setErrorMsg(t('needOnePhoto'));
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const finalSlots: SubmittedProductImages = { ...existingUrls };
      for (const slotKey of ['front', 'back', 'detail'] as SlotKey[]) {
        const draft = drafts[slotKey];
        if (draft) {
          finalSlots[slotKey] = await uploadSlotBlob(slotKey, draft.blob);
        }
      }

      const res = await apiFetch('/api/v1/vendor/image-submission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeItemId: item.id, submittedImages: finalSlots }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        submittedImages?: SubmittedProductImages;
        imageSubmissionStatus?: 'PENDING';
        imageSubmissionUpdatedAt?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || t('submitError'));
      }

      Object.values(drafts).forEach((d) => {
        if (d?.previewUrl) URL.revokeObjectURL(d.previewUrl);
      });
      setDrafts({});
      setExistingUrls(json.submittedImages || finalSlots);
      setStatus('PENDING');
      setNote('');
      setSuccessMsg(t('submitSuccess'));
      onSubmitted?.({
        submittedImages: json.submittedImages || finalSlots,
        imageSubmissionStatus: 'PENDING',
        imageSubmissionUpdatedAt: json.imageSubmissionUpdatedAt || new Date().toISOString(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('submitError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700/80 dark:bg-slate-800/45">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
            {t('sectionTitle')}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('sectionHint')}
          </p>
        </div>
        {status && (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
              status === 'APPROVED'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200'
                : status === 'REJECTED'
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200'
            }`}
          >
            {status === 'APPROVED' ? (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            ) : status === 'REJECTED' ? (
              <XCircle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Clock className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {status === 'APPROVED'
                ? t('statusApproved')
                : status === 'REJECTED'
                  ? t('statusRejected')
                  : t('statusPending')}
            </span>
          </span>
        )}
      </div>

      {status === 'REJECTED' && note && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/60 dark:text-rose-200">
          {t('adminReasonPrefix')} {note}
        </p>
      )}

      <div className="grid grid-cols-3 gap-2">
        {slots.map(({ key, label }) => {
          const draft = drafts[key];
          const previewSrc = draft?.previewUrl || existingUrls[key] || '';
          return (
            <div
              key={key}
              className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <span className="truncate text-center text-[10px] font-extrabold text-slate-700 dark:text-slate-300">
                {label}
              </span>
              <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-[#F7F7F5]">
                {previewSrc ? (
                  <img
                    src={previewSrc}
                    alt={`${label} ${t('previewLabel')}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <ImagePlus className="h-6 w-6 text-slate-400" aria-hidden="true" />
                )}
              </div>
              <div className="flex items-center justify-center gap-1">
                <label className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                  <span className="truncate">{t('choosePhoto')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      void handleSelectFile(key, file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {draft && (
                  <button
                    type="button"
                    aria-label={t('rotate')}
                    title={t('rotate')}
                    onClick={() => void handleRotate(key)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RotateCw className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                {previewSrc && (
                  <button
                    type="button"
                    aria-label={t('remove')}
                    title={t('remove')}
                    onClick={() => handleRemove(key)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-800/60 dark:text-rose-300 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/60 dark:text-rose-200">
          {errorMsg}
        </p>
      )}
      {successMsg && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200">
          {successMsg}
        </p>
      )}

      <button
        type="button"
        disabled={submitting}
        onClick={() => void handleSubmit()}
        className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] shadow-2xs transition hover:bg-[#14295F] disabled:opacity-60"
      >
        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{submitting ? t('submitting') : t('submitBtn')}</span>
      </button>
    </div>
  );
}
