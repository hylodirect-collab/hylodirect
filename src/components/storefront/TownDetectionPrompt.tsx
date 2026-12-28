'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  Store,
  UserRound,
  X,
} from 'lucide-react';
import { useAppLaunch } from '@/components/common/AppLaunchOrchestrator';
import {
  isLanguagePromptPending,
  LANG_PROMPT_RESOLVED_EVENT,
} from '@/components/common/SmartLanguagePrompt';
import {
  getGoogleMapsBrowserKey,
  loadGoogleMapsScript,
} from '@/lib/location/google-maps-loader';
import { haversineDistanceKm, SHIGGAON_CENTER } from '@/lib/location/delivery-pin';
import {
  isValidIndianMobile,
  normalizeIndianMobile,
} from '@/lib/verification/indian-tax';
import type { CityConfig } from '@/types/admin';

// NOTE: On landing, we ONLY offer Geolocation pre-permission.
// Browsers do NOT allow pre-requesting SMS-read permission on landing;
// WebOTP triggers strictly after an SMS verification message arrives.

export const SELECTED_TOWN_STORAGE_KEY = 'hd_selected_town_v1';
export const TOWN_PROMPT_RESOLVED_EVENT = 'hylo:town-resolved';

export interface SavedTownChoice {
  cityId: string;
  townName: string;
  serviceable: boolean;
  resolvedAt: number;
}

export function readSavedTownChoice(): SavedTownChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SELECTED_TOWN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedTownChoice>;
    if (typeof parsed?.cityId !== 'string' || !parsed.cityId.trim()) return null;
    return {
      cityId: parsed.cityId.trim(),
      townName: typeof parsed.townName === 'string' ? parsed.townName : parsed.cityId,
      serviceable: parsed.serviceable !== false,
      resolvedAt: typeof parsed.resolvedAt === 'number' ? parsed.resolvedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveTownChoice(choice: Omit<SavedTownChoice, 'resolvedAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SELECTED_TOWN_STORAGE_KEY,
      JSON.stringify({
        ...choice,
        resolvedAt: Date.now(),
      })
    );
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(TOWN_PROMPT_RESOLVED_EVENT, { detail: choice }));
}

export function isTownPromptPending(locale: string, pathname: string): boolean {
  if (typeof window === 'undefined') return false;
  const isHomeLanding = pathname === `/${locale}` || pathname === `/${locale}/`;
  if (!isHomeLanding) return false;
  return !readSavedTownChoice();
}

interface ReverseGeoResult {
  townName: string;
  pincode: string;
  lat: number;
  lng: number;
}

async function reverseGeocodeCoords(lat: number, lng: number): Promise<ReverseGeoResult> {
  // 1. Reuse Google Maps JS Geocoder when browser key is configured.
  const mapsKey = getGoogleMapsBrowserKey();
  if (mapsKey) {
    try {
      const google = await loadGoogleMapsScript(mapsKey);
      const geocoder = new google.maps.Geocoder();
      const gResult = await new Promise<ReverseGeoResult | null>((resolve) => {
        const timer = window.setTimeout(() => resolve(null), 5000);
        geocoder.geocode({ location: { lat, lng } }, (results, status) => {
          window.clearTimeout(timer);
          if (status !== 'OK' || !results?.length) {
            resolve(null);
            return;
          }
          const comps = results[0].address_components || [];
          const postal =
            comps.find((c) => c.types.includes('postal_code'))?.long_name || '';
          const town =
            comps.find((c) => c.types.includes('locality'))?.long_name ||
            comps.find((c) => c.types.includes('administrative_area_level_3'))?.long_name ||
            comps.find((c) => c.types.includes('sublocality_level_1'))?.long_name ||
            comps.find((c) => c.types.includes('administrative_area_level_2'))?.long_name ||
            '';
          resolve({ townName: town.trim(), pincode: postal.trim(), lat, lng });
        });
      });
      if (gResult && (gResult.townName || gResult.pincode)) {
        return gResult;
      }
    } catch {
      // fall through to lightweight fallback
    }
  }

  // 2. Lightweight keyless fallback (BigDataCloud client reverse geocode with 4s timeout).
  const ctrl = new AbortController();
  const timeout = window.setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        lat
      )}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`,
      { signal: ctrl.signal }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        postcode?: string;
      };
      const town = (data.locality || data.city || data.principalSubdivision || '').trim();
      const pincode = (data.postcode || '').trim();
      if (town || pincode) {
        return { townName: town, pincode, lat, lng };
      }
    }
  } catch {
    // ignore fallback network errors
  } finally {
    window.clearTimeout(timeout);
  }

  return { townName: '', pincode: '', lat, lng };
}

function matchServiceableCity(
  geo: ReverseGeoResult,
  cities: CityConfig[]
): CityConfig | null {
  const cleanPin = geo.pincode.replace(/\D/g, '');
  if (cleanPin) {
    const byPin = cities.find((city) =>
      (city.pincodes || []).some((p) => p.replace(/\D/g, '') === cleanPin)
    );
    if (byPin) return byPin;
  }

  const normalizedTown = geo.townName.trim().toLowerCase();
  if (normalizedTown) {
    const byName = cities.find((city) => {
      const en = (city.name?.en || '').trim().toLowerCase();
      const kn = (city.name?.kn || '').trim().toLowerCase();
      const id = city.id.trim().toLowerCase();
      return (
        normalizedTown === id ||
        normalizedTown === en ||
        normalizedTown === kn ||
        (en.length >= 3 && normalizedTown.includes(en)) ||
        (id.length >= 3 && normalizedTown.includes(id))
      );
    });
    if (byName) return byName;
  }

  // Coordinate proximity fallback for Shiggaon (12 km radius).
  const shiggaon = cities.find((c) => c.id === 'shiggaon');
  if (shiggaon && haversineDistanceKm({ lat: geo.lat, lng: geo.lng }, SHIGGAON_CENTER) <= 12) {
    return shiggaon;
  }

  return null;
}

type PromptView = 'hidden' | 'pre_prompt' | 'detecting' | 'manual' | 'waitlist' | 'waitlist_done';

interface TownDetectionPromptProps {
  locale: 'en' | 'kn';
  cities: CityConfig[];
  onTownSelected: (cityId: string) => void;
}

export function TownDetectionPrompt({
  locale,
  cities,
  onTownSelected,
}: TownDetectionPromptProps) {
  const t = useTranslations('townPrompt');
  const pathname = usePathname();
  const { launchActive } = useAppLaunch();
  const isKn = locale === 'kn';

  const [mounted, setMounted] = useState(false);
  const [view, setView] = useState<PromptView>('hidden');
  const [langTick, setLangTick] = useState(0);
  const [toastTown, setToastTown] = useState<string | null>(null);
  const [manualNote, setManualNote] = useState<string | null>(null);

  // Waitlist form state
  const [detectedTown, setDetectedTown] = useState('');
  const [detectedPincode, setDetectedPincode] = useState('');
  const [detectedCoords, setDetectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [waitlistRole, setWaitlistRole] = useState<'customer' | 'seller'>('customer');
  const [waitlistPhone, setWaitlistPhone] = useState('');
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
    const onLangResolved = () => setLangTick((n) => n + 1);
    window.addEventListener(LANG_PROMPT_RESOLVED_EVENT, onLangResolved);
    return () => {
      window.removeEventListener(LANG_PROMPT_RESOLVED_EVENT, onLangResolved);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const isHomeLanding = pathname === `/${locale}` || pathname === `/${locale}/`;

  useEffect(() => {
    if (!mounted || launchActive || !isHomeLanding) return;
    if (readSavedTownChoice()) return;
    if (isLanguagePromptPending(locale, pathname)) return;

    const timer = window.setTimeout(() => {
      if (!readSavedTownChoice() && !isLanguagePromptPending(locale, pathname)) {
        setView((prev) => (prev === 'hidden' ? 'pre_prompt' : prev));
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [isHomeLanding, langTick, launchActive, locale, mounted, pathname]);

  const showToast = useCallback((townLabel: string) => {
    setToastTown(townLabel);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastTown(null);
    }, 3600);
  }, []);

  const fallbackCityId =
    cities.find((c) => c.id === 'shiggaon')?.id || cities[0]?.id || 'shiggaon';

  const selectServiceableCity = useCallback(
    (city: CityConfig, showBanner = true) => {
      const label = (isKn ? city.name?.kn : city.name?.en) || city.name?.en || city.id;
      saveTownChoice({ cityId: city.id, townName: label, serviceable: true });
      onTownSelected(city.id);
      setView('hidden');
      if (showBanner) {
        showToast(label);
      }
    },
    [isKn, onTownSelected, showToast]
  );

  const browsePreview = useCallback(() => {
    const city = cities.find((c) => c.id === fallbackCityId);
    const label = city
      ? (isKn ? city.name?.kn : city.name?.en) || city.name?.en || city.id
      : 'Shiggaon';
    saveTownChoice({ cityId: fallbackCityId, townName: label, serviceable: false });
    onTownSelected(fallbackCityId);
    setView('hidden');
  }, [cities, fallbackCityId, isKn, onTownSelected]);

  const dismissPrompt = useCallback(() => {
    const city = cities.find((c) => c.id === fallbackCityId);
    const label = city
      ? (isKn ? city.name?.kn : city.name?.en) || city.name?.en || city.id
      : 'Shiggaon';
    saveTownChoice({ cityId: fallbackCityId, townName: label, serviceable: true });
    setView('hidden');
  }, [cities, fallbackCityId, isKn]);

  useEffect(() => {
    if (view === 'hidden') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && view !== 'detecting') {
        event.preventDefault();
        dismissPrompt();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dismissPrompt, view]);

  const handleDetectTown = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setManualNote(t('geoUnavailable'));
      setView('manual');
      return;
    }

    setManualNote(null);
    setView('detecting');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const geo = await reverseGeocodeCoords(lat, lng);
        const matched = matchServiceableCity(geo, cities);

        if (matched) {
          selectServiceableCity(matched, true);
          return;
        }

        setDetectedTown(geo.townName || '');
        setDetectedPincode(geo.pincode || '');
        setDetectedCoords({ lat, lng });
        setWaitlistError(null);
        setView('waitlist');
      },
      () => {
        // Permission denied or timed out: smooth fallback to manual picker with zero spam.
        setManualNote(t('geoDenied'));
        setView('manual');
      },
      {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 300_000,
      }
    );
  }, [cities, selectServiceableCity, t]);

  const handleSubmitWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaitlistError(null);

    const townClean = detectedTown.trim();
    if (townClean.length < 2) {
      setWaitlistError(t('waitlistTownRequired'));
      return;
    }

    const cleanPhone = waitlistPhone.trim() ? normalizeIndianMobile(waitlistPhone) : '';
    const cleanEmail = waitlistEmail.trim().toLowerCase();

    if (waitlistPhone.trim() && !isValidIndianMobile(cleanPhone)) {
      setWaitlistError(t('waitlistPhoneInvalid'));
      return;
    }
    if (!cleanPhone && !cleanEmail) {
      setWaitlistError(t('waitlistContactRequired'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/town-waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          townName: townClean,
          role: waitlistRole,
          phone: cleanPhone || undefined,
          email: cleanEmail || undefined,
          pincode: detectedPincode || undefined,
          lat: detectedCoords?.lat,
          lng: detectedCoords?.lng,
          locale,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setWaitlistError(data?.error || t('waitlistError'));
        return;
      }
      setView('waitlist_done');
    } catch {
      setWaitlistError(t('waitlistError'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted) return null;

  return (
    <>
      {toastTown &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-x-0 top-16 z-[110] flex justify-center px-3 pointer-events-none"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-2 text-xs font-medium text-emerald-900 shadow-lg dark:border-emerald-800/70 dark:bg-slate-800 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
              <span>{t('townSetToast', { town: toastTown })}</span>
            </div>
          </div>,
          document.body
        )}

      {view !== 'hidden' &&
        createPortal(
          <div
            role="dialog"
            aria-modal={view === 'waitlist' || view === 'waitlist_done' ? 'true' : undefined}
            aria-label={t('preTitle')}
            className={`fixed inset-x-0 bottom-0 z-[94] flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${
              view === 'waitlist' || view === 'waitlist_done'
                ? 'inset-0 items-end bg-slate-900/50 backdrop-blur-[2px] sm:items-center sm:p-4'
                : 'pointer-events-none'
            }`}
            onClick={(e) => {
              if (
                (view === 'waitlist' || view === 'waitlist_done') &&
                e.target === e.currentTarget
              ) {
                browsePreview();
              }
            }}
          >
            <div className="pointer-events-auto hd-sticky-enter-bottom relative max-h-[88svh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-800 sm:p-5">
              {view !== 'detecting' && (
                <button
                  type="button"
                  onClick={
                    view === 'waitlist' || view === 'waitlist_done'
                      ? browsePreview
                      : dismissPrompt
                  }
                  aria-label={t('closeAria')}
                  className="absolute top-2.5 right-2.5 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200 dark:focus-visible:ring-[#F59E0B]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {view === 'pre_prompt' && (
                <div>
                  <div className="flex items-start gap-3 pr-9">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
                      <MapPin className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-200 sm:text-base">
                        {t('preTitle')}
                      </h2>
                      <p className="mt-1 text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
                        {t('preSubtitle')}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleDetectTown}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-3 text-sm font-medium text-white transition hover:bg-[#14295F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400"
                    >
                      <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('detectBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualNote(null);
                        setView('manual');
                      }}
                      className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
                    >
                      {t('chooseManualBtn')}
                    </button>
                  </div>
                </div>
              )}

              {view === 'detecting' && (
                <div className="flex flex-col items-center py-5 text-center">
                  <Loader2
                    className="h-8 w-8 animate-spin text-[#1E3A8A] motion-reduce:animate-none dark:text-[#F59E0B]"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-200">
                    {t('detectingTitle')}
                  </p>
                  <p className="mt-1 text-xs font-normal text-slate-600 dark:text-slate-400">
                    {t('detectingSubtitle')}
                  </p>
                </div>
              )}

              {view === 'manual' && (
                <div className="space-y-3">
                  <div className="pr-9">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-200 sm:text-base">
                      {t('manualTitle')}
                    </h2>
                    {manualNote && (
                      <p className="mt-1 text-xs font-normal text-slate-600 dark:text-slate-400">
                        {manualNote}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    {cities.map((city) => {
                      const label =
                        (isKn ? city.name?.kn : city.name?.en) || city.name?.en || city.id;
                      const pinHint = city.pincodes?.[0] || '';
                      return (
                        <button
                          key={city.id}
                          type="button"
                          onClick={() => selectServiceableCity(city, true)}
                          className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-sm font-medium text-slate-900 transition hover:border-[#1E3A8A]/40 hover:bg-blue-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <span className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                            <span>{label}</span>
                          </span>
                          {pinHint && (
                            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                              {pinHint}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWaitlistError(null);
                      setView('waitlist');
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-dashed border-slate-300 px-3 text-xs font-medium text-[#1E3A8A] transition hover:bg-blue-50/60 dark:border-slate-600 dark:text-blue-300 dark:hover:bg-slate-700/60"
                  >
                    {t('townNotListedBtn')}
                  </button>
                </div>
              )}

              {view === 'waitlist' && (
                <form onSubmit={handleSubmitWaitlist} className="space-y-3">
                  <div className="pr-9">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('comingSoonBadge')}</span>
                    </span>
                    <h2 className="mt-2 text-base font-semibold leading-snug text-slate-900 dark:text-slate-200">
                      {t('notLiveTitle', {
                        town: detectedTown.trim() || t('yourTownFallback'),
                      })}
                    </h2>
                    <p className="mt-1 text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
                      {t('notLiveSubtitle')}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="wl-town"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t('townLabel')} *
                    </label>
                    <input
                      id="wl-town"
                      type="text"
                      required
                      maxLength={100}
                      value={detectedTown}
                      onChange={(e) => setDetectedTown(e.target.value)}
                      placeholder={t('townPlaceholder')}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 sm:text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('roleLabel')}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={waitlistRole === 'customer'}
                      onClick={() => setWaitlistRole('customer')}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition ${
                        waitlistRole === 'customer'
                          ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white dark:border-[#F59E0B] dark:bg-[#F59E0B] dark:text-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('roleCustomer')}</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={waitlistRole === 'seller'}
                      onClick={() => setWaitlistRole('seller')}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition ${
                        waitlistRole === 'seller'
                          ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white dark:border-[#F59E0B] dark:bg-[#F59E0B] dark:text-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('roleSeller')}</span>
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor="wl-phone"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t('phoneLabel')}
                    </label>
                    <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-[#1E3A8A] focus-within:ring-2 focus-within:ring-[#1E3A8A]/20 dark:border-slate-700 dark:bg-slate-900">
                      <span className="flex min-h-[44px] items-center border-r border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        +91
                      </span>
                      <input
                        id="wl-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={14}
                        value={waitlistPhone}
                        onChange={(e) => setWaitlistPhone(normalizeIndianMobile(e.target.value))}
                        placeholder="9845012345"
                        className="min-h-[44px] w-full border-0 bg-transparent px-3 text-base font-normal text-slate-900 placeholder:text-slate-400 outline-none focus:ring-0 dark:text-slate-200 dark:placeholder:text-slate-500 sm:text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="wl-email"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t('emailLabel')}
                    </label>
                    <input
                      id="wl-email"
                      type="email"
                      maxLength={160}
                      value={waitlistEmail}
                      onChange={(e) => setWaitlistEmail(e.target.value)}
                      placeholder={t('emailPlaceholder')}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 sm:text-sm"
                    />
                  </div>

                  {waitlistError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      {waitlistError}
                    </p>
                  )}

                  <div className="space-y-2 pt-1">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-sm font-medium text-white transition hover:bg-[#14295F] disabled:opacity-50 dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400"
                    >
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      <span>{t('submitWaitlistBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={browsePreview}
                      className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {t('browsePreviewBtn')}
                    </button>
                  </div>
                </form>
              )}

              {view === 'waitlist_done' && (
                <div className="space-y-3 py-2 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-[#10B981] dark:bg-emerald-950/50">
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-200">
                    {t('doneTitle')}
                  </h2>
                  <p className="text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
                    {t('doneSubtitle', {
                      town: detectedTown.trim() || t('yourTownFallback'),
                    })}
                  </p>
                  <button
                    type="button"
                    onClick={browsePreview}
                    className="inline-flex min-h-[48px] w-full items-center justify-center whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-sm font-medium text-white transition hover:bg-[#14295F] dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400"
                  >
                    {t('browsePreviewBtn')}
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
