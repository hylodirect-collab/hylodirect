'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, ExternalLink, Loader2, MapPin, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { clientAuth } from '@/lib/firebase/client';

export interface ImportedGooglePlace {
  placeId: string;
  nameEn: string;
  nameKn: string;
  formattedAddress: string;
  pincode: string;
  lat: number;
  lng: number;
  phone: string;
  openingHours: string;
  googleMapsUri: string;
  businessStatus: string;
  needsReview: true;
  duplicate: { storeId: string; status: string; mapsUrl?: string } | null;
}

interface PlaceMatch {
  placeId: string;
  nameEn: string;
  formattedAddress: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  googleMapsUri: string;
  businessStatus: string;
}

interface Props {
  onApply: (place: ImportedGooglePlace) => void;
}

export function GoogleMapsPlaceImporter({ onApply }: Props) {
  const t = useTranslations('sellerPlaceImport');
  const [mapsUrl, setMapsUrl] = useState('');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<PlaceMatch[]>([]);
  const [place, setPlace] = useState<ImportedGooglePlace | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [manualOnly, setManualOnly] = useState(false);

  const lookup = async (input: { mapsUrl?: string; query?: string; placeId?: string }) => {
    setBusy(true);
    setErrorCode('');
    setMatches([]);
    setPlace(null);
    setConfirmed(false);
    try {
      const token = await clientAuth.currentUser?.getIdToken();
      if (!token) {
        setErrorCode('UNAUTHORIZED');
        return;
      }
      const response = await apiFetch('/api/v1/partner/import-maps-place', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      });
      const data = (await response.json().catch(() => null)) as
        | { place?: ImportedGooglePlace; matches?: PlaceMatch[]; code?: string }
        | null;
      if (!response.ok) {
        setErrorCode(data?.code || (response.status === 429 ? 'DAILY_LIMIT_REACHED' : 'LOOKUP_FAILED'));
        return;
      }
      if (data?.place) {
        setPlace(data.place);
      } else {
        const foundMatches = data?.matches || [];
        setMatches(foundMatches);
        if (foundMatches.length === 0) setErrorCode('NO_MATCHES');
      }
    } catch {
      setErrorCode('LOOKUP_FAILED');
    } finally {
      setBusy(false);
    }
  };

  const updatePlace = (
    field:
      | 'nameEn'
      | 'nameKn'
      | 'formattedAddress'
      | 'pincode'
      | 'lat'
      | 'lng'
      | 'phone'
      | 'openingHours',
    value: string
  ) => {
    if (!place) return;
    if (field === 'lat') {
      const numberValue = value.trim() ? Number(value) : NaN;
      setPlace({ ...place, lat: numberValue });
      return;
    }
    if (field === 'lng') {
      const numberValue = value.trim() ? Number(value) : NaN;
      setPlace({ ...place, lng: numberValue });
      return;
    }
    switch (field) {
      case 'nameEn':
        setPlace({ ...place, nameEn: value });
        break;
      case 'nameKn':
        setPlace({ ...place, nameKn: value });
        break;
      case 'formattedAddress':
        setPlace({ ...place, formattedAddress: value });
        break;
      case 'pincode':
        setPlace({ ...place, pincode: value });
        break;
      case 'phone':
        setPlace({ ...place, phone: value });
        break;
      case 'openingHours':
        setPlace({ ...place, openingHours: value });
        break;
    }
  };

  const handleApply = () => {
    if (
      !place ||
      !confirmed ||
      !place.nameEn.trim() ||
      !place.formattedAddress.trim() ||
      !/^\d{6}$/.test(place.pincode) ||
      !Number.isFinite(place.lat) ||
      !Number.isFinite(place.lng) ||
      place.lat < -90 ||
      place.lat > 90 ||
      place.lng < -180 ||
      place.lng > 180
    ) {
      setErrorCode('REVIEW_REQUIRED');
      return;
    }
    onApply(place);
    setManualOnly(false);
    setPlace(null);
    setConfirmed(false);
  };

  if (manualOnly) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-4">
        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('manualModeTitle')}</p>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t('manualModeDescription')}</p>
        <button
          type="button"
          onClick={() => setManualOnly(false)}
          className="mt-3 min-h-11 rounded-xl border border-[#1E3A8A] dark:border-blue-400 px-4 text-sm font-bold text-[#1E3A8A] dark:text-blue-300"
        >
          {t('tryImport')}
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/60 dark:bg-blue-950/40 p-4" aria-labelledby="maps-import-title">
      <div>
        <h3 id="maps-import-title" className="flex items-center gap-2 text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300">
          <MapPin className="h-4 w-4" />
          {t('title')}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">{t('description')}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (mapsUrl.trim()) void lookup({ mapsUrl: mapsUrl.trim() });
          }}
        >
          <label htmlFor="maps-place-url" className="block text-xs font-bold text-slate-800 dark:text-slate-200">
            {t('mapsUrl')}
          </label>
          <input
            id="maps-place-url"
            type="url"
            value={mapsUrl}
            onChange={(event) => setMapsUrl(event.target.value)}
            placeholder="https://maps.app.goo.gl/..."
            className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={busy || !mapsUrl.trim()}
            className="min-h-11 w-full rounded-xl bg-[#1E3A8A] px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : t('importLink')}
          </button>
        </form>

        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (query.trim()) void lookup({ query: query.trim() });
          }}
        >
          <label htmlFor="maps-place-query" className="block text-xs font-bold text-slate-800 dark:text-slate-200">
            {t('shopName')}
          </label>
          <input
            id="maps-place-query"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('shopNamePlaceholder')}
            className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={busy || !query.trim()}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 px-4 text-sm font-bold text-[#1E3A8A] dark:text-blue-300 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {t('search')}
          </button>
        </form>
      </div>

      {errorCode && (
        <p role="alert" className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm font-semibold text-amber-900 dark:text-amber-200">
          {errorCode === 'DAILY_LIMIT_REACHED'
            ? t('rateLimited')
            : errorCode === 'PLACE_CLOSED'
              ? t('closed')
              : errorCode === 'MAPS_NOT_CONFIGURED'
                ? t('missingApiKey')
                : errorCode === 'UNAUTHORIZED'
                  ? t('signInAgain')
                    : errorCode === 'NO_MATCHES'
                      ? t('noMatches')
                  : errorCode === 'REVIEW_REQUIRED'
                    ? t('reviewRequired')
                    : t('lookupFailed')}
        </p>
      )}

      {matches.length > 0 && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{t('chooseMatch')}</p>
          {matches.map((match) => (
            <button
              key={match.placeId}
              type="button"
              onClick={() => void lookup({ placeId: match.placeId })}
              disabled={busy}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-left hover:border-[#1E3A8A] dark:hover:border-blue-400 disabled:opacity-50"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-slate-900 dark:text-slate-100">{match.nameEn}</span>
                <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-300">{match.formattedAddress}</span>
              </span>
              <span className="shrink-0 text-xs font-bold text-[#1E3A8A] dark:text-blue-300">{t('select')}</span>
            </button>
          ))}
        </div>
      )}

      {place && (
        <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
            <p>{t('reviewDescription')}</p>
          </div>

          {place.duplicate && (
            <div role="status" className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-950 dark:text-amber-200">
              <p className="font-bold">{t('duplicateFound')}</p>
              <p className="mt-1 text-xs">{t('duplicateStatus', { status: place.duplicate.status.replace(/_/g, ' ').toLowerCase() })}</p>
              {place.duplicate.mapsUrl && (
                <a
                  href={place.duplicate.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex min-h-11 items-center gap-1 font-bold underline"
                >
                  {t('viewExistingListing')} <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('nameEn')} value={place.nameEn} onChange={(value) => updatePlace('nameEn', value)} />
            <Field label={t('nameKn')} value={place.nameKn} onChange={(value) => updatePlace('nameKn', value)} />
            <Field label={t('address')} value={place.formattedAddress} onChange={(value) => updatePlace('formattedAddress', value)} wide />
            <Field label={t('pincode')} value={place.pincode} onChange={(value) => updatePlace('pincode', value.replace(/\D/g, '').slice(0, 6))} />
            <Field label={t('phone')} value={place.phone} onChange={(value) => updatePlace('phone', value)} />
            <Field label={t('latitude')} value={String(place.lat)} onChange={(value) => updatePlace('lat', value)} inputMode="decimal" />
            <Field label={t('longitude')} value={String(place.lng)} onChange={(value) => updatePlace('lng', value)} inputMode="decimal" />
            <Field label={t('openingHours')} value={place.openingHours} onChange={(value) => updatePlace('openingHours', value)} wide />
          </div>

          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">{t('nameKnReview')}</p>
          {place.googleMapsUri && (
            <a
              href={place.googleMapsUri}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 underline"
            >
              {t('openGoogleMaps')} <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <label className="flex min-h-11 items-start gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 p-3 text-xs text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E3A8A]"
            />
            <span>{t('sellerConfirmation')}</span>
          </label>
          <button
            type="button"
            onClick={handleApply}
            disabled={!confirmed}
            className="min-h-11 w-full rounded-xl bg-[#1E3A8A] px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {t('applyDetails')}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-blue-200 dark:border-blue-800/60 pt-3">
        <p className="text-xs text-slate-600 dark:text-slate-300">{t('manualFallback')}</p>
        <button
          type="button"
          onClick={() => setManualOnly(true)}
          className="min-h-11 rounded-xl border border-slate-400 bg-white dark:bg-slate-900 px-4 text-sm font-bold text-slate-800 dark:text-slate-200"
        >
          {t('manualRegistration')}
        </button>
      </div>
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  wide = false,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  wide?: boolean;
  inputMode?: 'decimal';
}) {
  return (
    <label className={wide ? 'sm:col-span-2' : undefined}>
      <span className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">{label}</span>
      <input
        value={value}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 text-sm text-slate-900 dark:text-slate-100"
      />
    </label>
  );
}
