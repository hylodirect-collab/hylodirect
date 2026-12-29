'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, RefreshCw, Settings, X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api/client';
import { useLocale } from 'next-intl';
import type { UserNotificationRecord } from '@/types/platform';
import { HyloShimmer } from '@/components/common/HyloSkeletons';

interface NotificationsBellDrawerProps {
  audience?: 'customer' | 'seller' | 'admin';
  refreshSignal?: number;
  denseMobile?: boolean;
}

export function NotificationsBellDrawer({
  audience = 'customer',
  refreshSignal = 0,
  denseMobile = false,
}: NotificationsBellDrawerProps) {
  const locale = useLocale();
  const isKn = locale === 'kn';
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<UserNotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/v1/notifications?audience=${encodeURIComponent(audience)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load notifications.');
      }
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [audience]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoading(true);
      void loadNotifications();
    }, 0);

    const handleRefresh = () => {
      void loadNotifications();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadNotifications();
      }
    };

    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadNotifications();
      }
    }, 12_000);

    window.addEventListener('focus', handleRefresh);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('hylo:refresh-notifications', handleRefresh);

    return () => {
      window.clearTimeout(id);
      window.clearInterval(pollId);
      window.removeEventListener('focus', handleRefresh);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('hylo:refresh-notifications', handleRefresh);
    };
  }, [loadNotifications, refreshSignal]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const markRead = async (notificationId?: string) => {
    setBusyId(notificationId || 'ALL');
    try {
      const res = await apiFetch('/api/v1/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(notificationId ? { notificationId } : { markAllRead: true, audience }),
      });
      if (res.ok) {
        await loadNotifications();
      }
    } finally {
      setBusyId(null);
    }
  };

  const getToneIcon = (type: string) => {
    const t = String(type).toUpperCase();
    if (t.includes('APPROV') || t.includes('SUBMIT') || t.includes('SYNC')) {
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />;
    }
    if (t.includes('REJECT') || t.includes('SUSPEND') || t.includes('CHANGE')) {
      return <AlertTriangle className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} aria-hidden="true" />;
    }
    return <Info className="h-4 w-4 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />;
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (!open) void loadNotifications();
        }}
        aria-label={isKn ? 'ಅಧಿಸೂಚನೆಗಳು' : 'Notifications'}
        className={`hd-hit-expand relative inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 shadow-xs transition hover:bg-slate-50 dark:hover:bg-slate-800 ${
          denseMobile ? 'h-8 w-8 sm:h-10 sm:w-10' : 'h-10 w-10'
        }`}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-xs font-bold tabular-nums text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 h-[100dvh] w-screen bg-slate-900/20 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
            onTouchStart={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-label={isKn ? 'ಅಧಿಸೂಚನೆಗಳು' : 'Notifications'}
            className="fixed right-3 top-16 z-50 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-lg sm:right-6"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-brand dark:text-info">
                  {isKn ? 'ಅಧಿಸೂಚನೆಗಳು' : 'Notifications'}
                </h3>
                <p className="text-xs tabular-nums text-muted">
                  {unreadCount > 0
                    ? `${unreadCount} unread`
                    : isKn
                      ? 'ಎಲ್ಲವನ್ನೂ ಓದಲಾಗಿದೆ'
                      : 'All caught up'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={busyId === 'ALL'}
                    onClick={() => void markRead()}
                    className="inline-flex items-center gap-1 rounded-lg bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-brand hover:opacity-90 disabled:opacity-50 dark:text-info"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    {isKn ? 'ಎಲ್ಲಾ ಓದಿ' : 'Mark all read'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto p-3">
              {loading ? (
                <div className="space-y-2.5">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3 space-y-2">
                      <HyloShimmer className="h-3.5 w-2/3" />
                      <HyloShimmer className="h-3 w-full" />
                    </div>
                  ))}
                </div>
              ) : errorMsg ? (
                <div className="rounded-xl bg-red-50 dark:bg-rose-950/40 p-4 text-center">
                  <p className="text-xs font-semibold text-red-700 dark:text-rose-300">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setLoading(true);
                      void loadNotifications();
                    }}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-rose-300 shadow-xs"
                  >
                    <RefreshCw className="h-3 w-3" /> Retry
                  </button>
                </div>
              ) : notifications.length === 0 ? (
                <div className="py-8 text-center">
                  <Bell className="mx-auto h-7 w-7 text-slate-300" />
                  <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {isKn ? 'ಯಾವುದೇ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.' : 'No notifications yet.'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {isKn
                      ? 'ಅಂಗಡಿ ಮತ್ತು ಉತ್ಪನ್ನ ಅನುಮೋದನೆ ಅಪ್‌ಡೇಟ್‌ಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.'
                      : 'Updates on store approvals, products, and SKUs appear here.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-xl border p-3 transition ${
                        n.read
                          ? 'border-line bg-surface'
                          : 'border-brand/20 bg-brand/5 dark:border-info/35'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5">{getToneIcon(n.category)}</div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold leading-relaxed text-ink [&:lang(kn)]:leading-[1.55]">{n.title}</p>
                            {!n.read && (
                              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand" />
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-secondary [&:lang(kn)]:leading-[1.55]">{n.message}</p>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="text-xs tabular-nums text-muted">
                              {new Date(n.createdAt).toLocaleString()}
                            </span>
                            <div className="flex items-center gap-2.5">
                              {n.actionHref && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void apiFetch('/api/v1/notifications/track', {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ notificationId: n.id, event: 'clicked' }),
                                    }).catch(() => undefined);
                                    setOpen(false);
                                    router.push(n.actionHref!);
                                  }}
                                  className="text-xs font-bold text-accent-ink hover:underline"
                                >
                                  Open
                                </button>
                              )}
                              {!n.read && (
                                <button
                                  type="button"
                                  disabled={busyId === n.id}
                                  onClick={() => void markRead(n.id)}
                                  className="text-xs font-bold text-brand hover:underline disabled:opacity-50 dark:text-info"
                                >
                                  {busyId === n.id ? 'Marking...' : 'Mark read'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-4 py-2.5">
              <Link
                href={`/${locale}/account/notifications`}
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:underline dark:text-info"
              >
                <Settings className="h-3.5 w-3.5" />
                {isKn ? 'ಆದ್ಯತೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ' : 'Manage preferences'}
              </Link>
              <span className="text-xs font-semibold text-slate-400">Live synced</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
