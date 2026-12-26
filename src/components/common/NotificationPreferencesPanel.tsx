'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Clock, Loader2, ShieldCheck } from 'lucide-react';
import { useLocale } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  NOTIFICATION_CATEGORY_CATALOG,
  type NotificationCategoryId,
  type NotificationChannel,
  type NotificationPreferencesRecord,
} from '@/types/notifications';

interface NotificationPreferencesPanelProps {
  portal: 'customer' | 'store_owner' | 'admin';
  className?: string;
}

export function NotificationPreferencesPanel({ portal, className = '' }: NotificationPreferencesPanelProps) {
  const isKn = useLocale() === 'kn';
  const [prefs, setPrefs] = useState<NotificationPreferencesRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [registeringPush, setRegisteringPush] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPreferences = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/notifications/preferences', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load notification preferences.');
      setPrefs(data.preferences);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load notification preferences.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPreferences();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadPreferences]);

  const savePreferences = async (next: NotificationPreferencesRecord) => {
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/v1/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save preferences.');
      setPrefs(data.preferences);
      setFeedback(isKn ? 'ಅಧಿಸೂಚನೆ ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ.' : 'Notification preferences saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnableBrowserPush = async () => {
    if (!prefs) return;
    setRegisteringPush(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        throw new Error('Browser push notifications are not supported on this device. In-app alerts stay active.');
      }
      const permission = await Notification.requestPermission();
      const consentStatus = permission === 'granted' ? 'granted' : permission === 'denied' ? 'denied' : 'default';

      if (permission === 'granted' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.register('/sw.js').catch(() => undefined);
        const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim();
        let realFcmToken: string | null = null;
        if (vapidKey && reg) {
          try {
            const [{ getMessaging, getToken, isSupported }, { firebaseApp }] = await Promise.all([
              import('firebase/messaging'),
              import('@/lib/firebase/client'),
            ]);
            if (await isSupported()) {
              const messaging = getMessaging(firebaseApp);
              realFcmToken = await getToken(messaging, {
                vapidKey,
                serviceWorkerRegistration: reg,
              }).catch(() => null);
            }
          } catch {
            realFcmToken = null;
          }
        }

        if (realFcmToken && !realFcmToken.startsWith('webpush-')) {
          await apiFetch('/api/v1/notifications/tokens', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: realFcmToken, platform: 'web' }),
          });
        } else {
          setFeedback(
            isKn
              ? 'ಬ್ರೌಸರ್ ಅನುಮತಿ ಉಳಿಸಲಾಗಿದೆ. ವೆಬ್ ಪುಶ್ ಕೀ ಕಾನ್ಫಿಗರ್ ಆದ ನಂತರ ಟೋಕನ್ ಸಕ್ರಿಯವಾಗುತ್ತದೆ.'
              : 'Notification permission saved. Real push token registration requires NEXT_PUBLIC_FIREBASE_VAPID_KEY.'
          );
        }
      }

      const updated: NotificationPreferencesRecord = {
        ...prefs,
        consentStatus,
        channels: { ...prefs.channels, push: permission === 'granted' },
      };
      await savePreferences(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update push consent.');
    } finally {
      setRegisteringPush(false);
    }
  };

  if (loading) {
    return (
      <div className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ${className}`}>
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading preferences...
        </div>
      </div>
    );
  }

  if (!prefs) return null;

  const visibleCategories = NOTIFICATION_CATEGORY_CATALOG.filter((c) => c.portals.includes(portal));

  return (
    <section className={`space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <h2 className="text-base font-extrabold text-[#1E3A8A] dark:text-blue-300">
              {isKn ? 'ವೈಯಕ್ತಿಕ ಅಧಿಸೂಚನೆ ಆದ್ಯತೆಗಳು' : 'Personalized Notification Preferences'}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isKn
              ? 'ನಿಮಗೆ ಬೇಕಾದ ಅಧಿಸೂಚನೆ ವಿಭಾಗಗಳು, ಚಾನೆಲ್‌ಗಳು ಮತ್ತು ಶಾಂತ ಸಮಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
              : 'Control which updates reach you across Push, In-App, Email & SMS. Critical security/order alerts are always protected.'}
          </p>
        </div>

        <button
          type="button"
          disabled={registeringPush || saving}
          onClick={() => void handleEnableBrowserPush()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-bold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
        >
          {registeringPush && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {prefs.consentStatus === 'granted'
            ? isKn
              ? 'ಪುಶ್ ಅಧಿಸೂಚನೆ ಸಕ್ರಿಯ'
              : 'Browser Push Active'
            : isKn
              ? 'ಬ್ರೌಸರ್ ಪುಶ್ ಅನುಮತಿಸಿ'
              : 'Enable Browser Push'}
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {/* Global Opt-Out & Channel Controls */}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3 text-xs">
          <div>
            <span className="block font-bold text-slate-900 dark:text-slate-100">
              {isKn ? 'ಐಚ್ಛಿಕ ಅಧಿಸೂಚನೆಗಳನ್ನು ನಿಲ್ಲಿಸಿ (Opt-out)' : 'Global Optional Opt-Out'}
            </span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
              Mute all promotional and non-critical alerts across channels.
            </span>
          </div>
          <input
            type="checkbox"
            checked={prefs.globalOptOut}
            onChange={(e) => setPrefs({ ...prefs, globalOptOut: e.target.checked })}
            className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700"
          />
        </label>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3 text-xs">
          <p className="mb-2 font-bold text-slate-900 dark:text-slate-100">Delivery Channels</p>
          <div className="flex flex-wrap gap-3">
            {(['push', 'inApp', 'email', 'sms'] as NotificationChannel[]).map((ch) => (
              <label key={ch} className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 capitalize">
                <input
                  type="checkbox"
                  checked={prefs.channels[ch]}
                  onChange={(e) =>
                    setPrefs({
                      ...prefs,
                      channels: { ...prefs.channels, [ch]: e.target.checked },
                    })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                />
                {ch === 'inApp' ? 'In-App' : ch.toUpperCase()}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Quiet Hours */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
            <Clock className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />
            <span>Quiet Hours ({prefs.quietHours.timezone})</span>
            <input
              type="checkbox"
              checked={prefs.quietHours.enabled}
              onChange={(e) =>
                setPrefs({
                  ...prefs,
                  quietHours: { ...prefs.quietHours, enabled: e.target.checked },
                })
              }
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
            />
          </label>
          {prefs.quietHours.enabled && (
            <div className="flex items-center gap-2">
              <input
                type="time"
                aria-label="Quiet hours start time"
                value={prefs.quietHours.startTime}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    quietHours: { ...prefs.quietHours, startTime: e.target.value },
                  })
                }
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold"
              />
              <span>to</span>
              <input
                type="time"
                aria-label="Quiet hours end time"
                value={prefs.quietHours.endTime}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    quietHours: { ...prefs.quietHours, endTime: e.target.value },
                  })
                }
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold"
              />
            </div>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Non-urgent push alerts pause during quiet hours while still remaining visible inside your in-app inbox.
        </p>
      </div>

      {/* Category Toggles */}
      <div className="space-y-2">
        <h3 className="text-xs font-extrabold tracking-wide text-slate-700 dark:text-slate-300 uppercase">
          Categories
        </h3>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {visibleCategories.map((cat) => {
            const enabled = prefs.categories[cat.id as NotificationCategoryId] !== false;
            return (
              <label
                key={cat.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {isKn ? cat.labelKn : cat.labelEn}
                    </span>
                    {cat.critical && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 dark:bg-blue-950/45 px-1.5 py-0.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                        <ShieldCheck className="h-2.5 w-2.5" /> Critical
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isKn ? cat.descKn : cat.descEn}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={cat.critical ? true : enabled}
                  disabled={Boolean(cat.critical)}
                  onChange={(e) =>
                    setPrefs({
                      ...prefs,
                      categories: {
                        ...prefs.categories,
                        [cat.id]: e.target.checked,
                      },
                    })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                />
              </label>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end border-t border-slate-100 dark:border-slate-800 pt-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => void savePreferences(prefs)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-5 py-2.5 text-xs font-extrabold text-[#1E3A8A] hover:bg-[#F59E0B]/90 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {isKn ? 'ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಿ' : 'Save Notification Preferences'}
        </button>
      </div>
    </section>
  );
}
