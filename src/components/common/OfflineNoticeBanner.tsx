'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { WifiOff, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

function subscribeOnlineStatus(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOfflineSnapshot(): boolean {
  if (typeof navigator === 'undefined') return false;
  return !navigator.onLine;
}

function getServerOfflineSnapshot(): boolean {
  return false;
}

export function OfflineNoticeBanner() {
  const t = useTranslations('offlineBanner');
  const isOffline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOfflineSnapshot,
    getServerOfflineSnapshot
  );
  const [dismissed, setDismissed] = useState(false);

  // Reset dismiss state automatically when connectivity returns
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setDismissed(false);
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  if (!isOffline || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full border-b border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/90 dark:text-amber-100"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <WifiOff
            className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
            aria-hidden="true"
          />
          <p className="min-w-0 break-words text-xs font-medium leading-[1.4]">
            <strong className="font-semibold">{t('title')}.</strong>{' '}
            <span className="text-amber-900/90 dark:text-amber-100/90">{t('message')}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t('dismissAria')}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-amber-900 transition hover:bg-amber-200/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-amber-100 dark:hover:bg-amber-900/60"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
