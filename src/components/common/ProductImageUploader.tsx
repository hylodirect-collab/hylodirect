'use client';

import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Crop,
  ImagePlus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { MiddleTruncate, middleTruncateFilename } from '@/components/common/MiddleTruncate';
import { compressToWebPUnder80KB } from '@/lib/cloudinary/uploadWebP';
import { apiFetch } from '@/lib/api/client';

interface UploadItemState {
  tempId: string;
  file?: File;
  previewUrl: string;
  progressText: string;
  status: 'uploading' | 'error';
  error?: string;
}

interface Props {
  images: string[];
  onChange: (nextImages: string[]) => void;
  maxImages?: number;
  maxSizeMb?: number;
  label?: string;
  helperText?: string;
  compactSingle?: boolean;
  compactStrip?: boolean;
  uploadPreset?: 'product' | 'banner';
  aspectClassName?: string;
  masterFallbackNote?: string;
}

async function createCroppedSquareBlob(file: File, zoom = 1): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image for crop.'));
      el.src = url;
    });
    const side = Math.floor(Math.min(img.width, img.height) / Math.max(1, zoom));
    const sx = Math.floor((img.width - side) / 2);
    const sy = Math.floor((img.height - side) / 2);
    const outSide = Math.min(800, Math.max(240, side));

    const canvas = document.createElement('canvas');
    canvas.width = outSide;
    canvas.height = outSide;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, outSide, outSide);

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.86));
    if (!blob) return file;
    return new File([blob], `${Date.now()}-cropped.webp`, { type: 'image/webp' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ProductImageUploader({
  images,
  onChange,
  maxImages = 5,
  maxSizeMb = 5,
  label = 'Product Images',
  helperText = 'Upload up to 5 photos. First image is primary. Auto-compressed to WebP for fast 4G loading.',
  compactSingle = false,
  compactStrip = false,
  uploadPreset = 'product',
  aspectClassName,
  masterFallbackNote,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [uploads, setUploads] = useState<UploadItemState[]>([]);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [cropDraft, setCropDraft] = useState<{ file: File; zoom: number; replaceIdx: number | null } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const runUpload = async (file: File, replaceIdx: number | null = null) => {
    setValidationError(null);
    const maxBytes = maxSizeMb * 1024 * 1024;
    if (file.size > maxBytes) {
      setValidationError(`"${middleTruncateFilename(file.name)}" exceeds the ${maxSizeMb} MB limit.`);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setValidationError(`"${middleTruncateFilename(file.name)}" is not a supported image format.`);
      return;
    }

    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const previewUrl = URL.createObjectURL(file);
    setUploads((prev) => [
      ...prev,
      {
        tempId,
        file,
        previewUrl,
        progressText: 'Compressing WebP...',
        status: 'uploading',
      },
    ]);

    try {
      const { blob } = await compressToWebPUnder80KB(file);
      setUploads((prev) =>
        prev.map((u) =>
          u.tempId === tempId ? { ...u, progressText: 'Uploading...' } : u
        )
      );

      const formData = new FormData();
      formData.append('file', blob, `${Date.now()}.webp`);
      formData.append('preset', uploadPreset);
      const res = await apiFetch('/api/v1/media/upload', {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error || 'Upload failed.');
      }

      if (replaceIdx !== null && replaceIdx >= 0 && replaceIdx < images.length) {
        const next = [...images];
        next[replaceIdx] = json.url;
        onChange(next);
      } else if (compactSingle) {
        onChange([json.url]);
      } else {
        onChange([...images, json.url].slice(0, maxImages));
      }

      URL.revokeObjectURL(previewUrl);
      setUploads((prev) => prev.filter((u) => u.tempId !== tempId));
    } catch (err) {
      setUploads((prev) =>
        prev.map((u) =>
          u.tempId === tempId
            ? {
                ...u,
                status: 'error',
                progressText: 'Failed',
                error: err instanceof Error ? err.message : 'Upload failed.',
              }
            : u
        )
      );
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const currentReplace = replaceIndex;
    setReplaceIndex(null);

    if (files.length === 1) {
      setCropDraft({ file: files[0], zoom: 1, replaceIdx: currentReplace });
      return;
    }

    const availableSlots = compactSingle ? 1 : Math.max(0, maxImages - images.length);
    const slice = Array.from(files).slice(0, availableSlots);
    for (const f of slice) {
      await runUpload(f, null);
    }
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const makePrimary = (idx: number) => {
    if (idx <= 0 || idx >= images.length) return;
    const next = [...images];
    const [picked] = next.splice(idx, 1);
    next.unshift(picked);
    onChange(next);
  };

  return (
    <div className="min-w-0 space-y-2.5">
      {!compactStrip && (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{label}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!compactSingle && images.length >= maxImages}
            onClick={() => {
              setReplaceIndex(null);
              cameraInputRef.current?.click();
            }}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 sm:hidden"
          >
            <Camera className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            disabled={!compactSingle && images.length >= maxImages}
            onClick={() => {
              setReplaceIndex(null);
              fileInputRef.current?.click();
            }}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-[#1E3A8A]/5 dark:bg-blue-500/10 px-3 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-[#1E3A8A]/10 dark:hover:bg-blue-500/20 disabled:opacity-45"
          >
            <ImagePlus className="h-3.5 w-3.5 shrink-0" />
            <span>
              {compactSingle
                ? images.length > 0
                  ? 'Replace'
                  : 'Gallery'
                : 'Add Photos'}
            </span>
          </button>
        </div>
      </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/webp,image/jpeg,image/png,image/avif"
        multiple={!compactSingle}
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {validationError && (
        <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {validationError}
        </p>
      )}

      {/* Active Upload Progress & Error Retry Strip */}
      {uploads.length > 0 && (
        <div className="space-y-1.5">
          {uploads.map((u) => (
            <div
              key={u.tempId}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                u.status === 'error'
                  ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                  : 'border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 text-[#1E3A8A] dark:text-blue-300'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u.previewUrl} alt="" className="h-8 w-8 rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <MiddleTruncate
                  name={u.file?.name || u.progressText}
                  maxLength={32}
                  className="text-xs font-bold"
                />
                <p className="truncate text-xs font-medium">
                  {u.status === 'error' ? u.error : u.progressText}
                </p>
                {u.status === 'uploading' && (
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-blue-100 dark:bg-blue-900/50">
                    <div className="h-full w-2/3 animate-pulse rounded-full bg-[#1E3A8A]" />
                  </div>
                )}
              </div>
              {u.status === 'error' && u.file && (
                <button
                  type="button"
                  onClick={() => {
                    const f = u.file!;
                    setUploads((prev) => prev.filter((x) => x.tempId !== u.tempId));
                    void runUpload(f);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 py-1 text-xs font-bold text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Uploaded Images Grid OR Compact Horizontal Strip */}
      {compactStrip ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
              {label} <span className="font-normal text-slate-400">({images.length}/{maxImages})</span>
            </span>
            <span className="text-[10px] font-medium text-slate-400">WebP • Max {maxSizeMb}MB</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {images.map((url, idx) => (
              <div
                key={`${url}-${idx}`}
                className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border bg-slate-50 dark:bg-slate-800/80 ${
                  idx === 0 ? 'border-[#1E3A8A] dark:border-blue-400 ring-2 ring-[#1E3A8A]/15' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <HyloShimmerImage
                  src={url}
                  alt={`Product image ${idx + 1}`}
                  className="h-full w-full"
                  imgClassName="object-contain p-1"
                />
                {idx === 0 && (
                  <span className="absolute top-0.5 left-0.5 rounded bg-[#1E3A8A] px-1 py-0.5 text-[8px] font-extrabold leading-none text-[#F59E0B]">
                    1st
                  </span>
                )}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-slate-950/55 px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceIndex(idx);
                      fileInputRef.current?.click();
                    }}
                    aria-label="Replace image"
                    className="rounded p-0.5 text-white hover:bg-white/20"
                  >
                    <RefreshCw className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(images.filter((_, i) => i !== idx))}
                    aria-label="Remove image"
                    className="rounded p-0.5 text-rose-200 hover:bg-rose-600/80 hover:text-white"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            ))}
            {images.length < maxImages && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setReplaceIndex(null);
                    cameraInputRef.current?.click();
                  }}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 text-[11px] font-bold text-[#1E3A8A] dark:text-blue-300 transition hover:border-[#1E3A8A] dark:hover:border-blue-400 hover:bg-blue-50/40 sm:hidden"
                >
                  <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+ Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReplaceIndex(null);
                    fileInputRef.current?.click();
                  }}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-dashed border-[#1E3A8A]/40 bg-blue-50/40 dark:bg-blue-950/45 px-3 text-[11px] font-bold text-[#1E3A8A] dark:text-blue-200 transition hover:bg-blue-50 dark:hover:bg-blue-900/45"
                >
                  <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+ Photo</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : images.length === 0 ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-4 py-6 text-center transition hover:border-[#1E3A8A]/40 hover:bg-blue-50/30"
        >
          <Upload className="h-5 w-5 text-[#1E3A8A] dark:text-blue-300" />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Tap to choose photo or take picture</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">WebP, JPG, PNG or AVIF • Up to {maxSizeMb} MB</span>
        </button>
      ) : (
        <div
          className={
            compactSingle
              ? 'grid grid-cols-1 gap-2.5'
              : 'grid grid-cols-2 gap-2.5 sm:grid-cols-4'
          }
        >
          {images.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className={`group relative overflow-hidden rounded-2xl border bg-white dark:bg-slate-900 p-2 shadow-2xs ${
                compactSingle && uploadPreset !== 'banner' ? 'max-w-[168px]' : ''
              } ${
                idx === 0 ? 'border-[#1E3A8A] dark:border-blue-400 ring-2 ring-[#1E3A8A]/15' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <HyloShimmerImage
                src={url}
                alt={`Product image ${idx + 1}`}
                className={`${aspectClassName || (uploadPreset === 'banner' ? 'aspect-[5/2]' : 'aspect-square')} w-full rounded-xl bg-slate-50 dark:bg-slate-800/80`}
                imgClassName={uploadPreset === 'banner' ? 'object-cover' : 'object-contain p-1'}
              />
              {idx === 0 && !compactSingle && (
                <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#1E3A8A] px-2 py-0.5 text-xs font-extrabold text-[#F59E0B]">
                  <Star className="h-2.5 w-2.5 fill-current" />
                  Primary
                </span>
              )}
              <div className="mt-1.5 flex items-center justify-between gap-1">
                {!compactSingle && idx > 0 ? (
                  <button
                    type="button"
                    onClick={() => makePrimary(idx)}
                    title="Set as primary image"
                    className="rounded-lg bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-900/45 hover:text-[#1E3A8A] dark:hover:text-blue-300"
                  >
                    Primary
                  </button>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 px-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span>WebP</span>
                  </span>
                )}
                <div className="flex shrink-0 items-center gap-1">
                  {!compactSingle && idx > 0 && (
                    <button
                      type="button"
                      onClick={() => moveImage(idx, -1)}
                      aria-label="Move left"
                      className="rounded-lg p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                  )}
                  {!compactSingle && idx < images.length - 1 && (
                    <button
                      type="button"
                      onClick={() => moveImage(idx, 1)}
                      aria-label="Move right"
                      className="rounded-lg p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceIndex(idx);
                      fileInputRef.current?.click();
                    }}
                    title="Replace"
                    className="rounded-lg p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-[#1E3A8A] dark:hover:text-blue-300"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(images.filter((_, i) => i !== idx))}
                    title="Remove"
                    className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/35"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Optional Quick Crop Preview Modal for Single-Image Uploads */}
      {masterFallbackNote && (
        <p className="text-xs leading-[1.5] text-muted">
          {masterFallbackNote}
        </p>
      )}

      {cropDraft && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
                <Crop className="h-4 w-4 text-[#F59E0B]" />
                Optimize & Upload Photo
              </h3>
            </div>
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={URL.createObjectURL(cropDraft.file)}
                alt="Crop preview"
                style={{ transform: `scale(${cropDraft.zoom})` }}
                className="h-full w-full object-contain transition-transform"
              />
            </div>
            <label className="block space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Center Crop Zoom ({cropDraft.zoom.toFixed(1)}x)</span>
              <input
                type="range"
                min="1"
                max="2"
                step="0.1"
                value={cropDraft.zoom}
                onChange={(e) =>
                  setCropDraft((curr) => (curr ? { ...curr, zoom: Number(e.target.value) } : null))
                }
                className="w-full accent-[#1E3A8A]"
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCropDraft(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-800 py-2 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const draft = cropDraft;
                  setCropDraft(null);
                  await runUpload(draft.file, draft.replaceIdx);
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 py-2 text-xs font-bold text-slate-800 dark:text-slate-200"
              >
                Original
              </button>
              <button
                type="button"
                onClick={async () => {
                  const draft = cropDraft;
                  setCropDraft(null);
                  const cropped = await createCroppedSquareBlob(draft.file, draft.zoom);
                  await runUpload(cropped, draft.replaceIdx);
                }}
                className="rounded-xl bg-[#1E3A8A] py-2 text-xs font-extrabold text-white"
              >
                Crop & Save
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
