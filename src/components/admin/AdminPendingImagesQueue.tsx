'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ImageOff, Sparkles, Star, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { compositeStudioHeroFromBlob } from '@/lib/media/studio-canvas';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import type { ImageSubmissionStatus, SubmittedProductImages } from '@/types/inventory';

interface ImageSubmissionRow {
  id: string;
  storeId: string;
  storeName: string;
  cityId: string;
  masterItemId: string;
  name: { en?: string; kn?: string };
  unit: string;
  imageUrl: string;
  images: string[];
  submittedImages: SubmittedProductImages;
  imageSubmissionStatus: ImageSubmissionStatus;
  imageSubmissionNote: string;
  imageSubmissionUpdatedAt: string;
}

interface StudioPreview {
  blob: Blob;
  previewUrl: string;
  uploadedUrl?: string;
}

interface Props {
  onDataChanged?: () => void;
}

export function AdminPendingImagesQueue({ onDataChanged }: Props) {
  const [statusFilter, setStatusFilter] = useState<ImageSubmissionStatus>('PENDING');
  const [rows, setRows] = useState<ImageSubmissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [studioState, setStudioState] = useState<Record<string, StudioPreview>>({});
  const [studioBusyId, setStudioBusyId] = useState<string | null>(null);
  const [studioProgress, setStudioProgress] = useState<string>('');
  const [studioFallbackId, setStudioFallbackId] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  const loadRows = useCallback(async (status: ImageSubmissionStatus) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch(
        `/api/v1/admin/image-submissions?status=${encodeURIComponent(status)}&limit=20`
      );
      const json = (await res.json().catch(() => ({}))) as {
        items?: ImageSubmissionRow[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || 'Could not load image submissions.');
      }
      setRows(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load image submissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const id = window.setTimeout(() => {
      if (active) void loadRows(statusFilter);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(id);
    };
  }, [statusFilter, loadRows]);

  const handleMakeStudioReady = async (row: ImageSubmissionRow) => {
    const heroSourceUrl = row.submittedImages?.front;
    if (!heroSourceUrl) {
      setErrorMsg('No Front (Hero) image was submitted for this item.');
      return;
    }

    setStudioBusyId(row.id);
    setStudioFallbackId(null);
    setErrorMsg(null);
    setStudioProgress('Loading background-removal engine...');

    try {
      // Strictly lazy-loaded ONLY when Admin clicks "Make Studio Ready"
      const { removeBackground } = await import('@imgly/background-removal');
      setStudioProgress('Fetching submitted Hero photo...');
      const imgRes = await fetch(heroSourceUrl);
      if (!imgRes.ok) throw new Error('Could not fetch submitted image.');
      const inputBlob = await imgRes.blob();

      setStudioProgress('Removing background in browser (first run downloads model)...');
      const cutoutBlob = await removeBackground(inputBlob);

      setStudioProgress('Compositing 1000×1000 #F7F7F5 studio canvas...');
      const composited = await compositeStudioHeroFromBlob(cutoutBlob);

      setStudioState((prev) => {
        if (prev[row.id]?.previewUrl) URL.revokeObjectURL(prev[row.id].previewUrl);
        return {
          ...prev,
          [row.id]: { blob: composited.blob, previewUrl: composited.previewUrl },
        };
      });
      setToast('Studio Hero ready — review Before/After, then Approve or Promote.');
    } catch {
      setStudioFallbackId(row.id);
      setErrorMsg(
        'In-browser background removal failed (WASM/device memory limit). You can still approve as-is, reject, or upload a manually edited cutout.'
      );
    } finally {
      setStudioBusyId(null);
      setStudioProgress('');
    }
  };

  const uploadStudioHeroIfNeeded = async (row: ImageSubmissionRow): Promise<string | undefined> => {
    const studio = studioState[row.id];
    if (!studio) return undefined;
    if (studio.uploadedUrl) return studio.uploadedUrl;

    const formData = new FormData();
    formData.append('preset', 'product');
    formData.append('folder', `hylodirect/master-catalog/${row.masterItemId || row.id}`);
    formData.append('file', new File([studio.blob], '1_hero.webp', { type: 'image/webp' }));

    const res = await apiFetch('/api/v1/media/upload', {
      method: 'POST',
      body: formData,
    });
    const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !json.url) {
      throw new Error(json.error || 'Could not upload studio hero image.');
    }
    const cleanUrl = resolveProductImage(json.url, 'detail');
    setStudioState((prev) => ({
      ...prev,
      [row.id]: { ...prev[row.id], uploadedUrl: cleanUrl },
    }));
    return cleanUrl;
  };

  const handleAction = async (
    row: ImageSubmissionRow,
    action: 'APPROVE_STORE' | 'PROMOTE_TO_MASTER' | 'REJECT'
  ) => {
    setActionBusyId(row.id);
    setErrorMsg(null);
    setToast(null);
    try {
      let studioHeroUrl: string | undefined;
      if (action !== 'REJECT') {
        studioHeroUrl = await uploadStudioHeroIfNeeded(row);
      }

      const res = await apiFetch('/api/v1/admin/image-submissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeItemId: row.id,
          action,
          note: rejectNotes[row.id] || '',
          ...(studioHeroUrl ? { studioUrls: { front: studioHeroUrl } } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: { promotedToMaster?: boolean };
      };
      if (!res.ok) {
        throw new Error(json.error || 'Action failed.');
      }

      setRows((prev) => prev.filter((r) => r.id !== row.id));
      setToast(
        action === 'REJECT'
          ? 'Submission rejected (live image unchanged).'
          : json.result?.promotedToMaster
            ? 'Approved and promoted to Master Library!'
            : 'Approved for this store!'
      );
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            Pending Seller Image Submissions
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Studio background removal runs strictly on demand in your browser (Slot 1 Hero only).
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
          {(['PENDING', 'APPROVED', 'REJECTED'] as ImageSubmissionStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                statusFilter === st
                  ? 'bg-[#1E3A8A] text-white'
                  : 'text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {toast && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-200">
          {toast}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800 dark:border-rose-700/70 dark:bg-rose-950/60 dark:text-rose-200">
          {errorMsg}
        </p>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Loading image submissions...
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <ImageOff className="h-8 w-8 text-slate-400" aria-hidden="true" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            No {statusFilter.toLowerCase()} image submissions in this queue.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const studio = studioState[row.id];
            const isStudioBusy = studioBusyId === row.id;
            const isActionBusy = actionBusyId === row.id;
            const submitted = row.submittedImages || {};
            const hasHero = Boolean(submitted.front);

            return (
              <article
                key={row.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                      {row.name?.en || row.id}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {row.storeName} · {row.unit} · Master ID: <code>{row.masterItemId}</code>
                    </p>
                  </div>
                </div>

                {/* Current Live vs. Submitted 3 Slots (+ Optional Studio After Preview) */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
                  <div className="space-y-1">
                    <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      Current Live
                    </span>
                    <div className="aspect-square overflow-hidden rounded-xl border border-slate-200 bg-[#F7F7F5] p-1 dark:border-slate-700">
                      <img
                        src={resolveProductImage(row.imageUrl, 'medium') || DEFAULT_PRODUCT_PLACEHOLDER}
                        alt="Current live"
                        className="h-full w-full object-contain"
                      />
                    </div>
                  </div>
                  {(['front', 'back', 'detail'] as const).map((slotKey) => (
                    <div key={slotKey} className="space-y-1">
                      <span className="block text-[10px] font-bold text-slate-700 dark:text-slate-300">
                        {slotKey === 'front'
                          ? 'Submitted Front'
                          : slotKey === 'back'
                            ? 'Back / Label'
                            : 'Side / Detail'}
                      </span>
                      <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-[#F7F7F5] p-1 dark:border-slate-700">
                        {submitted[slotKey] ? (
                          <img
                            src={submitted[slotKey]}
                            alt={`Submitted ${slotKey}`}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">Empty</span>
                        )}
                      </div>
                    </div>
                  ))}
                  {studio && (
                    <div className="space-y-1">
                      <span className="block text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                        Studio After
                      </span>
                      <div className="aspect-square overflow-hidden rounded-xl border-2 border-emerald-500 bg-[#F7F7F5] p-1">
                        <img
                          src={studio.previewUrl}
                          alt="Studio hero preview"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {isStudioBusy && studioProgress && (
                  <p className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#1E3A8A] dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-200">
                    {studioProgress}
                  </p>
                )}

                {studioFallbackId === row.id && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200">
                    Fallback active: you can still Approve/Promote the submitted photo directly or Reject it.
                  </p>
                )}

                {statusFilter === 'PENDING' && (
                  <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <input
                      type="text"
                      value={rejectNotes[row.id] || ''}
                      onChange={(e) =>
                        setRejectNotes((prev) => ({ ...prev, [row.id]: e.target.value }))
                      }
                      placeholder="Optional note / rejection reason (shown to seller)"
                      className="hd-field w-full px-3 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {hasHero && (
                        <button
                          type="button"
                          disabled={isStudioBusy || isActionBusy}
                          onClick={() => void handleMakeStudioReady(row)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#1E3A8A]/30 bg-blue-50 px-3 text-xs font-extrabold text-[#1E3A8A] hover:bg-blue-100 disabled:opacity-50 dark:border-blue-700/70 dark:bg-blue-950/50 dark:text-blue-200 dark:hover:bg-blue-900/60"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isStudioBusy ? 'Processing...' : 'Make Studio Ready'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isActionBusy || isStudioBusy}
                        onClick={() => void handleAction(row, 'APPROVE_STORE')}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Approve for Store</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActionBusy || isStudioBusy}
                        onClick={() => void handleAction(row, 'PROMOTE_TO_MASTER')}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
                      >
                        <Star className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Promote to Master</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActionBusy || isStudioBusy}
                        onClick={() => void handleAction(row, 'REJECT')}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-extrabold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
