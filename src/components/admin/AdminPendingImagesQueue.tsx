'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ImageOff, RotateCcw, Sparkles, Star, Trash2, Wand2, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { compositeStudioHeroFromBlob } from '@/lib/media/studio-canvas';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import type { ImageSubmissionStatus, SubmittedProductImages } from '@/types/inventory';

type EnhanceableSlot = 'front' | 'detail';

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

interface EnhancedSlotPreview {
  mode: 'normal' | 'ai';
  previewUrl: string;
  blob?: Blob;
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
  const [enhancedMap, setEnhancedMap] = useState<
    Record<string, Partial<Record<EnhanceableSlot, EnhancedSlotPreview>>>
  >({});
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [studioProgress, setStudioProgress] = useState<string>('');
  const [fallbackRowId, setFallbackRowId] = useState<string | null>(null);
  const [remainingToday, setRemainingToday] = useState<number | null>(null);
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

  const setSlotPreview = (
    rowId: string,
    slot: EnhanceableSlot,
    next: EnhancedSlotPreview | null
  ) => {
    setEnhancedMap((prev) => {
      const rowEntry = { ...(prev[rowId] || {}) };
      const old = rowEntry[slot];
      if (old?.blob && old.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(old.previewUrl);
      }
      if (next) {
        rowEntry[slot] = next;
      } else {
        delete rowEntry[slot];
      }
      return { ...prev, [rowId]: rowEntry };
    });
  };

  const handleNormalStudio = async (row: ImageSubmissionRow, slot: EnhanceableSlot) => {
    const sourceUrl = row.submittedImages?.[slot];
    if (!sourceUrl) return;
    const key = `${row.id}:${slot}:normal`;
    setBusySlot(key);
    setFallbackRowId(null);
    setErrorMsg(null);
    setStudioProgress('Loading free background-removal engine...');

    try {
      // Strictly lazy-loaded ONLY when Admin clicks "Normal Studio Shot"
      const { removeBackground } = await import('@imgly/background-removal');
      setStudioProgress(`Fetching submitted ${slot} photo...`);
      const imgRes = await fetch(sourceUrl);
      if (!imgRes.ok) throw new Error('Could not fetch submitted image.');
      const inputBlob = await imgRes.blob();

      setStudioProgress('Removing background in browser (first run downloads model)...');
      const cutoutBlob = await removeBackground(inputBlob);

      setStudioProgress('Compositing 1000×1000 #F7F7F5 studio canvas...');
      const composited = await compositeStudioHeroFromBlob(cutoutBlob);

      setSlotPreview(row.id, slot, {
        mode: 'normal',
        previewUrl: composited.previewUrl,
        blob: composited.blob,
      });
      setToast(`Normal Studio ${slot} ready — review side-by-side before approving.`);
    } catch {
      setFallbackRowId(row.id);
      setErrorMsg(
        'In-browser background removal failed (WASM/device memory limit). You can try AI Studio Shot, approve as-is, or reject.'
      );
    } finally {
      setBusySlot(null);
      setStudioProgress('');
    }
  };

  const handleAiStudio = async (row: ImageSubmissionRow, slot: EnhanceableSlot) => {
    const sourceUrl = row.submittedImages?.[slot];
    if (!sourceUrl) return;
    const key = `${row.id}:${slot}:ai`;
    setBusySlot(key);
    setFallbackRowId(null);
    setErrorMsg(null);
    setStudioProgress(`Enhancing ${slot} with AI Studio Shot (label-preserving prompt)...`);

    try {
      const res = await apiFetch('/api/v1/admin/enhance-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeItemId: row.id, slot, sourceUrl }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        enhancedUrl?: string;
        remainingToday?: number;
        error?: string;
      };
      if (typeof json.remainingToday === 'number') {
        setRemainingToday(json.remainingToday);
      }
      if (!res.ok || !json.enhancedUrl) {
        setFallbackRowId(row.id);
        throw new Error(json.error || 'AI enhancement failed. Use Normal Studio Shot instead.');
      }

      setSlotPreview(row.id, slot, {
        mode: 'ai',
        previewUrl: json.enhancedUrl,
        uploadedUrl: json.enhancedUrl,
      });
      setToast(`AI Studio ${slot} ready — verify logo, spelling, and net weight before approving.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI enhancement failed.');
    } finally {
      setBusySlot(null);
      setStudioProgress('');
    }
  };

  const resolveSlotUpload = async (
    row: ImageSubmissionRow,
    slot: EnhanceableSlot
  ): Promise<string | undefined> => {
    const entry = enhancedMap[row.id]?.[slot];
    if (!entry) return undefined;
    if (entry.uploadedUrl) return entry.uploadedUrl;
    if (!entry.blob) return undefined;

    const formData = new FormData();
    formData.append('preset', 'product');
    formData.append('folder', `hylodirect/master-catalog/${row.masterItemId || row.id}`);
    formData.append(
      'file',
      new File([entry.blob], slot === 'front' ? '1_hero.webp' : '3_detail.webp', {
        type: 'image/webp',
      })
    );

    const res = await apiFetch('/api/v1/media/upload', {
      method: 'POST',
      body: formData,
    });
    const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !json.url) {
      throw new Error(json.error || `Could not upload studio ${slot} image.`);
    }
    const cleanUrl = resolveProductImage(json.url, 'detail');
    setSlotPreview(row.id, slot, { ...entry, uploadedUrl: cleanUrl });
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
      const studioUrls: Partial<Record<EnhanceableSlot, string>> = {};
      if (action !== 'REJECT') {
        for (const slot of ['front', 'detail'] as EnhanceableSlot[]) {
          const uploaded = await resolveSlotUpload(row, slot);
          if (uploaded) studioUrls[slot] = uploaded;
        }
      }

      const res = await apiFetch('/api/v1/admin/image-submissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeItemId: row.id,
          action,
          note: rejectNotes[row.id] || '',
          ...(Object.keys(studioUrls).length > 0 ? { studioUrls } : {}),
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
            Dual-mode studio tools for Front (Hero) &amp; Detail only — Back / Label stays untouched.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {remainingToday !== null && (
            <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-[#1E3A8A] dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
              AI remaining today: {remainingToday}
            </span>
          )}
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
            const rowEnhanced = enhancedMap[row.id] || {};
            const isRowBusy = Boolean(busySlot?.startsWith(`${row.id}:`));
            const isActionBusy = actionBusyId === row.id;
            const submitted = row.submittedImages || {};
            const hasAiOutput =
              rowEnhanced.front?.mode === 'ai' || rowEnhanced.detail?.mode === 'ai';

            return (
              <article
                key={row.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900 sm:p-4"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                    {row.name?.en || row.id}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {row.storeName} · {row.unit} · Master ID: <code>{row.masterItemId}</code>
                  </p>
                </div>

                {/* Current Live + 3 Submitted Slots (+ Dual-mode Studio controls on Front/Detail) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

                  {(['front', 'back', 'detail'] as const).map((slotKey) => {
                    const label =
                      slotKey === 'front'
                        ? 'Slot 1 · Front (Hero)'
                        : slotKey === 'back'
                          ? 'Slot 2 · Back / Label'
                          : 'Slot 3 · Side / Detail';
                    const isEnhanceable = slotKey !== 'back';
                    const enhanced = isEnhanceable ? rowEnhanced[slotKey] : undefined;
                    const src = submitted[slotKey];

                    return (
                      <div key={slotKey} className="space-y-1.5 rounded-xl border border-slate-200/80 p-2 dark:border-slate-700/80">
                        <span className="block text-[10px] font-extrabold text-slate-700 dark:text-slate-300">
                          {label}
                        </span>

                        {enhanced ? (
                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="space-y-0.5">
                              <span className="block text-[9px] font-bold text-slate-500">Original</span>
                              <div className="aspect-square overflow-hidden rounded-lg border border-slate-200 bg-[#F7F7F5] p-0.5 dark:border-slate-700">
                                <img src={src} alt={`Original ${slotKey}`} className="h-full w-full object-contain" />
                              </div>
                            </div>
                            <div className="space-y-0.5">
                              <span className="block text-[9px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                {enhanced.mode === 'ai' ? 'AI Studio' : 'Normal Studio'}
                              </span>
                              <div className="aspect-square overflow-hidden rounded-lg border-2 border-emerald-500 bg-[#F7F7F5] p-0.5">
                                <img src={enhanced.previewUrl} alt={`Enhanced ${slotKey}`} className="h-full w-full object-contain" />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-[#F7F7F5] p-1 dark:border-slate-700">
                            {src ? (
                              <img src={src} alt={`Submitted ${slotKey}`} className="h-full w-full object-contain" />
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-400">Empty</span>
                            )}
                          </div>
                        )}

                        {statusFilter === 'PENDING' && src && isEnhanceable && (
                          <div className="space-y-1">
                            <div className="grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                disabled={isRowBusy || isActionBusy}
                                onClick={() => void handleNormalStudio(row, slotKey)}
                                className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-1.5 text-[10px] font-extrabold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">Normal (Free)</span>
                              </button>
                              <button
                                type="button"
                                disabled={isRowBusy || isActionBusy}
                                onClick={() => void handleAiStudio(row, slotKey)}
                                className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-[#1E3A8A]/40 bg-blue-50 px-1.5 text-[10px] font-extrabold text-[#1E3A8A] hover:bg-blue-100 disabled:opacity-50 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60"
                              >
                                <Wand2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">AI Studio</span>
                              </button>
                            </div>
                            {enhanced && (
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  disabled={isRowBusy || isActionBusy}
                                  onClick={() =>
                                    enhanced.mode === 'ai'
                                      ? void handleAiStudio(row, slotKey)
                                      : void handleNormalStudio(row, slotKey)
                                  }
                                  className="inline-flex h-6 items-center gap-0.5 rounded px-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                                  Retry
                                </button>
                                <button
                                  type="button"
                                  disabled={isRowBusy || isActionBusy}
                                  onClick={() => setSlotPreview(row.id, slotKey, null)}
                                  className="inline-flex h-6 items-center gap-0.5 rounded px-1.5 text-[10px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
                                >
                                  <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                                  Discard
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                        {slotKey === 'back' && src && (
                          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            Protected: text/label untouched.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {hasAiOutput && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200">
                    Verify logo, spelling, and net weight before approving.
                  </p>
                )}

                {isRowBusy && studioProgress && (
                  <p className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#1E3A8A] dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-200">
                    {studioProgress}
                  </p>
                )}

                {fallbackRowId === row.id && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200">
                    Fallback active: you can switch between Normal/AI Studio Shot, approve as-is, or reject.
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
                      <button
                        type="button"
                        disabled={isActionBusy || isRowBusy}
                        onClick={() => void handleAction(row, 'APPROVE_STORE')}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Approve for Store</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActionBusy || isRowBusy}
                        onClick={() => void handleAction(row, 'PROMOTE_TO_MASTER')}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
                      >
                        <Star className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Promote to Master</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActionBusy || isRowBusy}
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
