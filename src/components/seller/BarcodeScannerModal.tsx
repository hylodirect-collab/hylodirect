'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { AlertCircle, Camera, Loader2, ScanBarcode, Search, X } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
import { normalizeBarcode, type BarcodeLookupResult } from '@/lib/barcode/types';

interface Props {
  onClose: () => void;
  onResolved: (result: BarcodeLookupResult) => void;
}

type CameraStatus = 'starting' | 'scanning' | 'denied' | 'unavailable';

export function BarcodeScannerModal({ onClose, onResolved }: Props) {
  const t = useTranslations('barcodeScanner');
  const readerElementId = useId().replace(/:/g, '_');
  const readerHostRef = useRef<HTMLDivElement | null>(null);
  const scannerInstanceRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
    isScanning?: boolean;
  } | null>(null);
  const startPromiseRef = useRef<Promise<unknown> | null>(null);
  const mountedRef = useRef(true);
  const scanLockedRef = useRef(false);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('starting');
  const [manualBarcode, setManualBarcode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { maxHeightPx } = useVisualViewportHeight(true, 16);

  const stopAllMediaTracks = useCallback(() => {
    const host = readerHostRef.current;
    if (!host) return;
    const videos = host.querySelectorAll('video');
    videos.forEach((video) => {
      const stream = video.srcObject as MediaStream | null;
      if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore track stop errors during teardown
          }
        });
      }
      video.srcObject = null;
    });
  }, []);

  const teardownScanner = useCallback(async () => {
    if (startPromiseRef.current) {
      try {
        await startPromiseRef.current;
      } catch {
        // ignore failed startup during teardown
      }
      startPromiseRef.current = null;
    }

    const instance = scannerInstanceRef.current;
    scannerInstanceRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // ignore stop error if already stopped
      }
      try {
        instance.clear();
      } catch {
        // ignore DOM clear error
      }
    }
    stopAllMediaTracks();
  }, [stopAllMediaTracks]);

  const handleClose = useCallback(() => {
    if (lookingUp) return;
    void teardownScanner();
    onClose();
  }, [lookingUp, onClose, teardownScanner]);

  const performLookup = useCallback(
    async (rawCode: string) => {
      const code = normalizeBarcode(rawCode);
      if (code.length < 6 || code.length > 18) {
        setErrorMsg(t('invalidBarcode'));
        scanLockedRef.current = false;
        return;
      }

      setLookingUp(true);
      setErrorMsg(null);
      await teardownScanner();

      try {
        const res = await apiFetch(`/api/v1/vendor/barcode?code=${encodeURIComponent(code)}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as
          | (BarcodeLookupResult & { error?: string })
          | null;

        if (!res.ok || !data || !('source' in data)) {
          throw new Error(data?.error || t('lookupFailed'));
        }

        if (!mountedRef.current) return;
        onResolved(data);
      } catch (err) {
        if (!mountedRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : t('lookupFailed'));
        scanLockedRef.current = false;
      } finally {
        if (mountedRef.current) {
          setLookingUp(false);
        }
      }
    },
    [onResolved, t, teardownScanner]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    const startScanner = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled && mountedRef.current) {
          setCameraStatus('unavailable');
        }
        return;
      }

      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
        if (cancelled || !mountedRef.current) return;

        const scanner = new Html5Qrcode(readerElementId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
          ],
          useBarCodeDetectorIfSupported: true,
          verbose: false,
        });
        scannerInstanceRef.current = scanner;

        const startOp = scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 250, height: 140 },
            aspectRatio: 1.5,
          },
          (decodedText) => {
            if (scanLockedRef.current || cancelled || !mountedRef.current) return;
            const digits = normalizeBarcode(decodedText);
            if (digits.length < 6) return;
            scanLockedRef.current = true;
            setManualBarcode(digits);
            void performLookup(digits);
          },
          () => {
            // Ignore per-frame decode misses
          }
        );

        startPromiseRef.current = startOp;
        await startOp;
        startPromiseRef.current = null;

        if (cancelled || !mountedRef.current) {
          await teardownScanner();
          return;
        }
        setCameraStatus('scanning');
      } catch (err) {
        startPromiseRef.current = null;
        stopAllMediaTracks();
        if (cancelled || !mountedRef.current) return;
        const msg = err instanceof Error ? err.message : String(err || '');
        const denied = /permission|notallowed|denied/i.test(msg);
        setCameraStatus(denied ? 'denied' : 'unavailable');
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      void teardownScanner();
    };
  }, [performLookup, readerElementId, stopAllMediaTracks, teardownScanner]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (lookingUp) return;
    void performLookup(manualBarcode);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-[75] flex flex-col justify-end bg-slate-950/65 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
    >
      <div
        style={maxHeightPx ? { maxHeight: `${maxHeightPx}px` } : undefined}
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 shadow-2xl sm:max-w-md sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A] text-[#F59E0B]">
              <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3
                id="barcode-scanner-modal-title"
                className="text-sm font-extrabold leading-snug text-[#1E3A8A] dark:text-blue-300"
              >
                {t('modalTitle')}
              </h3>
              <p className="text-xs leading-snug text-slate-500 dark:text-slate-400">{t('modalSubtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={lookingUp}
            onClick={handleClose}
            aria-label={t('closeLabel')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {/* Camera Viewport */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950">
            <div
              id={readerElementId}
              ref={readerHostRef}
              className="min-h-[210px] w-full [&_video]:max-h-[260px] [&_video]:w-full [&_video]:object-cover"
            />

            {cameraStatus === 'starting' && !lookingUp && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/85 p-4 text-center text-white">
                <Loader2 className="h-6 w-6 animate-spin text-[#F59E0B]" aria-hidden="true" />
                <p className="text-xs font-semibold">{t('cameraStarting')}</p>
              </div>
            )}

            {(cameraStatus === 'denied' || cameraStatus === 'unavailable') && !lookingUp && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/95 p-5 text-center text-white">
                <Camera className="h-7 w-7 text-[#F59E0B]" aria-hidden="true" />
                <p className="max-w-xs text-xs leading-relaxed font-medium text-slate-200">
                  {cameraStatus === 'denied' ? t('cameraDenied') : t('cameraUnavailable')}
                </p>
              </div>
            )}

            {lookingUp && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1E3A8A]/90 p-4 text-center text-white">
                <Loader2 className="h-6 w-6 animate-spin text-[#F59E0B]" aria-hidden="true" />
                <p className="text-xs font-extrabold">{t('lookingUp')}</p>
              </div>
            )}
          </div>

          {cameraStatus === 'scanning' && !lookingUp && (
            <p className="text-center text-xs font-medium text-slate-600 dark:text-slate-300">{t('cameraHint')}</p>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Always-rendered manual fallback */}
          <form
            onSubmit={handleManualSubmit}
            className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
          >
            <label
              htmlFor="manual-barcode-input"
              className="block text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300"
            >
              {t('manualTitle')}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="manual-barcode-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={manualBarcode}
                onChange={(e) => {
                  setErrorMsg(null);
                  setManualBarcode(normalizeBarcode(e.target.value));
                }}
                placeholder={t('manualPlaceholder')}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
              />
              <button
                type="submit"
                disabled={lookingUp || manualBarcode.length < 6}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
              >
                {lookingUp ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{lookingUp ? t('lookingUp') : t('lookupButton')}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
}
