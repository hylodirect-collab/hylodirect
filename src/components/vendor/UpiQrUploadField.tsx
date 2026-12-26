'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { QrCode, RefreshCw, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { compressToWebPUnder80KB } from '@/lib/cloudinary/uploadWebP';
import { HyloSpinner } from '@/components/common/HyloLoaders';

interface UpiQrUploadFieldProps {
  value: string;
  onChange: (nextUrl: string) => void;
  disabled?: boolean;
}

export function UpiQrUploadField({
  value,
  onChange,
  disabled = false,
}: UpiQrUploadFieldProps) {
  const t = useTranslations('sellerUpiQr');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg(t('invalidImage'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg(t('fileTooLarge'));
      return;
    }

    setUploading(true);
    try {
      const { blob } = await compressToWebPUnder80KB(file);
      const formData = new FormData();
      formData.append('file', blob, `upi-qr-${Date.now()}.webp`);
      formData.append('preset', 'product');
      formData.append('folder', 'hylodirect/store-qr');

      const res = await apiFetch('/api/v1/media/upload', {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error || t('uploadFailed'));
      }
      onChange(json.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('uploadFailed'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/75 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
            <QrCode className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
            <span>{t('label')}</span>
          </label>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{t('hint')}</p>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={disabled || uploading}
        onChange={(e) => void handleFileSelected(e.target.files?.[0] || null)}
        className="sr-only"
      />

      {value ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-3">
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            <img
              src={value}
              alt={t('previewAlt')}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {uploading ? (
                <HyloSpinner size="sm" label={null} />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {uploading ? t('uploading') : t('replace')}
            </button>
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => {
                setErrorMsg(null);
                onChange('');
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/35 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('remove')}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2.5">
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#1E3A8A]/40 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 transition hover:bg-[#1E3A8A]/5 disabled:opacity-50 sm:w-auto"
          >
            {uploading ? (
              <HyloSpinner size="sm" label={null} />
            ) : (
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {uploading ? t('uploading') : t('uploadButton')}
          </button>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
