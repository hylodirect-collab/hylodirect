'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
import {
  SHIGGAON_CENTER,
  formatCoordinates,
  haversineDistanceKm,
  type StructuredPinAddress,
} from '@/lib/location/delivery-pin';
import type { DeliveryLocation } from '@/types/order';

interface DeliveryMapPickerModalProps {
  open: boolean;
  locale: 'en' | 'kn';
  addressQuery: string;
  pincode: string;
  cityId?: string;
  defaultLabelChip?: 'Home' | 'Work' | 'Shop';
  initialLocation: DeliveryLocation | null;
  onClose: () => void;
  onSave: (location: DeliveryLocation, details?: StructuredPinAddress) => void;
}

interface ReverseGeocodeHit {
  streetArea: string;
  pincode: string;
  displayName: string;
}

interface PlaceSearchMatch {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  pincode?: string;
}

const REVERSE_GEOCODE_CACHE = new Map<string, ReverseGeocodeHit>();

async function reverseGeocodeCached(lat: number, lng: number): Promise<ReverseGeocodeHit | null> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = REVERSE_GEOCODE_CACHE.get(key);
  if (cached) return cached;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(
      String(lat)
    )}&lon=${encodeURIComponent(String(lng))}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };
    const addr = data.address || {};
    const areaParts = [
      addr.road || addr.residential || addr.pedestrian,
      addr.neighbourhood || addr.suburb || addr.quarter || addr.village || addr.town,
    ].filter((part): part is string => Boolean(part && part.trim()));
    const streetArea =
      areaParts.join(', ') ||
      String(data.display_name || '')
        .split(',')
        .slice(0, 2)
        .join(', ')
        .trim();
    const pincodeMatch = String(addr.postcode || data.display_name || '').match(/\b\d{6}\b/)?.[0] || '';
    const hit: ReverseGeocodeHit = {
      streetArea: streetArea.slice(0, 140),
      pincode: pincodeMatch,
      displayName: String(data.display_name || '').slice(0, 180),
    };
    REVERSE_GEOCODE_CACHE.set(key, hit);
    return hit;
  } catch {
    return null;
  }
}

async function searchNominatimFallback(query: string): Promise<PlaceSearchMatch[]> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=4&countrycodes=in&q=${encodeURIComponent(
      `${clean}, Karnataka, India`
    )}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      place_id?: number;
      display_name?: string;
      name?: string;
      lat?: string;
      lon?: string;
      address?: Record<string, string | undefined>;
    }>;
    return rows
      .map((row, idx) => {
        const lat = Number(row.lat);
        const lng = Number(row.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const pin = String(row.address?.postcode || row.display_name || '').match(/\b\d{6}\b/)?.[0];
        return {
          id: `nom_${row.place_id ?? idx}`,
          name: row.name || String(row.display_name || '').split(',')[0] || clean,
          subtitle: String(row.display_name || '').slice(0, 120),
          lat,
          lng,
          pincode: pin,
        } as PlaceSearchMatch;
      })
      .filter((item): item is PlaceSearchMatch => Boolean(item));
  } catch {
    return [];
  }
}

export function DeliveryMapPickerModal({
  open,
  locale,
  addressQuery,
  pincode,
  cityId = 'shiggaon',
  defaultLabelChip = 'Home',
  initialLocation,
  onClose,
  onSave,
}: DeliveryMapPickerModalProps) {
  const isKn = locale === 'kn';
  const { config: publicConfig } = usePublicConfig();
  const { maxHeightPx } = useVisualViewportHeight(open, 12);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const reverseTimerRef = useRef<number | null>(null);

  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() =>
    initialLocation
      ? { lat: initialLocation.lat, lng: initialLocation.lng }
      : { lat: SHIGGAON_CENTER.lat, lng: SHIGGAON_CENTER.lng }
  );
  const [dragging, setDragging] = useState(false);
  const [layerMode, setLayerMode] = useState<'street' | 'satellite'>('street');
  const [locating, setLocating] = useState(false);
  const [reverseBusy, setReverseBusy] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [tileError, setTileError] = useState(false);

  // Locality search-to-jump
  const [localityQuery, setLocalityQuery] = useState('');
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [searchMatches, setSearchMatches] = useState<PlaceSearchMatch[]>([]);

  // Structured address fields paired with pin
  const [houseOrShopNo, setHouseOrShopNo] = useState('');
  const [streetArea, setStreetArea] = useState(() => addressQuery.trim());
  const [landmark, setLandmark] = useState(() => initialLocation?.label || '');
  const [pinCodeInput, setPinCodeInput] = useState(() => pincode || '581205');
  const [labelChip, setLabelChip] = useState<'Home' | 'Work' | 'Shop'>(defaultLabelChip);

  const activeCity = publicConfig.cities?.[cityId] || Object.values(publicConfig.cities || {})[0];
  const activePincodes = useMemo(
    () => (activeCity?.pincodes && activeCity.pincodes.length > 0 ? activeCity.pincodes : ['581205']),
    [activeCity]
  );

  const townDistanceKm = useMemo(
    () => haversineDistanceKm(coords, SHIGGAON_CENTER),
    [coords]
  );
  const isOutsideTownBoundary = useMemo(() => {
    const tooFar = townDistanceKm > 12;
    const cleanPin = pinCodeInput.trim();
    const wrongPincode = cleanPin.length === 6 && !activePincodes.includes(cleanPin);
    return tooFar || wrongPincode;
  }, [townDistanceKm, pinCodeInput, activePincodes]);

  const scheduleReverseGeocode = useCallback((lat: number, lng: number) => {
    if (reverseTimerRef.current) window.clearTimeout(reverseTimerRef.current);
    reverseTimerRef.current = window.setTimeout(async () => {
      setReverseBusy(true);
      const hit = await reverseGeocodeCached(lat, lng);
      setReverseBusy(false);
      if (!hit) return;
      if (hit.streetArea) {
        setStreetArea(hit.streetArea);
      }
      if (hit.pincode) {
        setPinCodeInput(hit.pincode);
      }
    }, 500);
  }, []);

  const panMapTo = useCallback(
    (lat: number, lng: number, zoom?: number, triggerReverse = true) => {
      const clampedLat = Number(Math.max(-85, Math.min(85, lat)).toFixed(6));
      const clampedLng = Number(Math.max(-180, Math.min(180, lng)).toFixed(6));
      setCoords({ lat: clampedLat, lng: clampedLng });
      if (mapRef.current) {
        mapRef.current.setView(
          [clampedLat, clampedLng],
          zoom ?? Math.max(16, mapRef.current.getZoom()),
          { animate: true }
        );
      }
      if (triggerReverse) {
        scheduleReverseGeocode(clampedLat, clampedLng);
      }
    },
    [scheduleReverseGeocode]
  );

  const requestCurrentGps = useCallback(
    (quietFallback = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!quietFallback) {
          setStatusHint(
            isKn
              ? 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ GPS ಲಭ್ಯವಿಲ್ಲ. ನಕ್ಷೆಯನ್ನು ಸರಿಸಿ ಪಿನ್ ಇರಿಸಿ.'
              : 'GPS unavailable in this browser. Pan the map to place the pin.'
          );
        }
        return;
      }
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocating(false);
          panMapTo(pos.coords.latitude, pos.coords.longitude, 17, true);
          setStatusHint(
            isKn
              ? 'ನಿಮ್ಮ GPS ಸ್ಥಳಕ್ಕೆ ಕೇಂದ್ರಿಕರಿಸಲಾಗಿದೆ — ನಿಖರ ಸ್ಥಳಕ್ಕಾಗಿ ನಕ್ಷೆ ಸರಿಸಿ.'
              : 'Centered on your GPS location — pan map to fine-tune the center pin.'
          );
        },
        () => {
          setLocating(false);
          if (!quietFallback) {
            setStatusHint(
              isKn
                ? 'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ನಕ್ಷೆಯನ್ನು ಸರಿಸಿ ಅಥವಾ ಮೇಲಿನ ಹುಡುಕಾಟ ಬಳಸಿ.'
                : 'Location permission denied. Pan the map manually or search your locality above.'
            );
          }
        },
        { enableHighAccuracy: true, timeout: 6500, maximumAge: 60_000 }
      );
    },
    [isKn, panMapTo]
  );

  const handleSearchLocality = async () => {
    const q = localityQuery.trim();
    if (!q) return;
    setSearchingPlaces(true);
    setStatusHint(null);
    setSearchMatches([]);
    try {
      // Try official Google Places helper first (returns matches cleanly when authenticated & configured)
      const placesRes = await apiFetch('/api/v1/partner/import-maps-place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      }).catch(() => null);

      if (placesRes?.ok) {
        const json = (await placesRes.json().catch(() => null)) as {
          matches?: Array<{
            placeId: string;
            nameEn: string;
            formattedAddress: string;
            pincode?: string;
            lat: number | null;
            lng: number | null;
          }>;
        } | null;
        const hits: PlaceSearchMatch[] = (json?.matches || [])
          .filter((m) => typeof m.lat === 'number' && typeof m.lng === 'number')
          .map((m) => ({
            id: m.placeId,
            name: m.nameEn,
            subtitle: m.formattedAddress,
            lat: m.lat as number,
            lng: m.lng as number,
            pincode: m.pincode,
          }));
        if (hits.length === 1) {
          panMapTo(hits[0].lat, hits[0].lng, 17, true);
          setStreetArea(hits[0].subtitle.slice(0, 140) || hits[0].name);
          if (hits[0].pincode) setPinCodeInput(hits[0].pincode);
          setSearchMatches([]);
          return;
        }
        if (hits.length > 1) {
          setSearchMatches(hits);
          return;
        }
      }

      // Fallback to Nominatim locality search if unauthenticated / rate-limited / Places unconfigured
      const fallbackHits = await searchNominatimFallback(q);
      if (fallbackHits.length === 1) {
        panMapTo(fallbackHits[0].lat, fallbackHits[0].lng, 17, true);
        setStreetArea(fallbackHits[0].subtitle.slice(0, 140) || fallbackHits[0].name);
        if (fallbackHits[0].pincode) setPinCodeInput(fallbackHits[0].pincode);
        setSearchMatches([]);
      } else if (fallbackHits.length > 1) {
        setSearchMatches(fallbackHits);
      } else {
        setStatusHint(
          isKn
            ? 'ಆ ಸ್ಥಳ ಸಿಗಲಿಲ್ಲ — ನಕ್ಷೆಯನ್ನು ಕೈಯಿಂದ ಸರಿಸಿ ಪಿನ್ ಇರಿಸಿ.'
            : 'Locality not found — pan the map manually to position the pin.'
        );
      }
    } finally {
      setSearchingPlaces(false);
    }
  };

  // Switch tile layer cleanly between Crisp Retina Street (CartoDB @2x -> OSM fallback) & Satellite
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !open) return;

    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
      tileLayerRef.current = null;
    }
    setTileError(false);

    if (layerMode === 'satellite') {
      const layer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri Imagery',
          maxNativeZoom: 19,
          maxZoom: 20,
          detectRetina: true,
        }
      );
      layer.on('tileerror', () => setTileError(true));
      layer.addTo(map);
      tileLayerRef.current = layer;
      return;
    }

    // Crisp 512px @2x retina street tiles on high-DPI Android/iOS screens (zero blur/stretching)
    let switchedToFallback = false;
    let errorCount = 0;
    const isRetina = L.Browser.retina;
    const primaryLayer = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        subdomains: 'abcd',
        maxNativeZoom: 19,
        maxZoom: 20,
        // Avoid combining detectRetina with {r} (@2x) so street labels stay properly scaled
        detectRetina: false,
        crossOrigin: true,
        ...(isRetina ? { r: '@2x' } : { r: '' }),
      } as L.TileLayerOptions & { r: string }
    );

    primaryLayer.on('tileerror', () => {
      errorCount += 1;
      if (!switchedToFallback && errorCount >= 3) {
        switchedToFallback = true;
        primaryLayer.remove();
        const osmFallback = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxNativeZoom: 19,
          maxZoom: 20,
          detectRetina: true,
        });
        osmFallback.on('tileerror', () => setTileError(true));
        if (mapRef.current) {
          osmFallback.addTo(mapRef.current);
          tileLayerRef.current = osmFallback;
        }
      }
    });

    primaryLayer.addTo(map);
    tileLayerRef.current = primaryLayer;
  }, [layerMode, open]);

  // Initialize pannable Leaflet map with center-pin listeners when dialog opens
  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const startLat = initialLocation?.lat ?? SHIGGAON_CENTER.lat;
    const startLng = initialLocation?.lng ?? SHIGGAON_CENTER.lng;
    setCoords({ lat: startLat, lng: startLng });
    setStreetArea(addressQuery.trim());
    setLandmark(initialLocation?.label || '');
    setPinCodeInput(pincode || activePincodes[0] || '581205');
    setLabelChip(defaultLabelChip);
    setSearchMatches([]);
    setLocalityQuery('');
    setTileError(false);

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: initialLocation ? 17 : 15,
      zoomControl: false,
      touchZoom: true,
      dragging: true,
    });

    map.on('movestart', () => {
      setDragging(true);
    });

    map.on('move', () => {
      const center = map.getCenter();
      setCoords({
        lat: Number(center.lat.toFixed(6)),
        lng: Number(center.lng.toFixed(6)),
      });
    });

    map.on('moveend', () => {
      setDragging(false);
      const center = map.getCenter();
      const nextLat = Number(center.lat.toFixed(6));
      const nextLng = Number(center.lng.toFixed(6));
      setCoords({ lat: nextLat, lng: nextLng });
      scheduleReverseGeocode(nextLat, nextLng);
    });

    mapRef.current = map;
    const containerEl = mapContainerRef.current;
    const safeInvalidate = () => {
      if (mapRef.current) {
        mapRef.current.invalidateSize({ animate: false });
      }
    };
    const t1 = window.setTimeout(safeInvalidate, 80);
    const t2 = window.setTimeout(safeInvalidate, 280);
    const t3 = window.setTimeout(safeInvalidate, 550);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerEl
        ? new ResizeObserver(() => safeInvalidate())
        : null;
    if (resizeObserver && containerEl) {
      resizeObserver.observe(containerEl);
    }

    if (!initialLocation) {
      if (addressQuery.trim()) {
        void searchNominatimFallback(addressQuery).then((hits) => {
          if (hits[0]) {
            panMapTo(hits[0].lat, hits[0].lng, 16, true);
          } else {
            requestCurrentGps(true);
          }
        });
      } else {
        requestCurrentGps(true);
      }
    } else {
      scheduleReverseGeocode(startLat, startLng);
    }

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      resizeObserver?.disconnect();
      if (reverseTimerRef.current) window.clearTimeout(reverseTimerRef.current);
      if (tileLayerRef.current) {
        tileLayerRef.current.remove();
        tileLayerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
    // Initialize cleanly per open cycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleConfirmPin = () => {
    const combinedAddressLine = [houseOrShopNo.trim(), streetArea.trim()]
      .filter(Boolean)
      .join(', ');
    const effectiveLabel = landmark.trim() || labelChip;
    onSave(
      {
        lat: coords.lat,
        lng: coords.lng,
        ...(effectiveLabel ? { label: effectiveLabel } : {}),
      },
      {
        houseOrShopNo: houseOrShopNo.trim(),
        streetArea: streetArea.trim(),
        landmark: landmark.trim(),
        pincode: pinCodeInput.trim(),
        labelChip,
        combinedAddressLine,
      }
    );
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-map-modal-title"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        style={maxHeightPx ? { maxHeight: `${maxHeightPx}px` } : undefined}
        className="flex max-h-[94svh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 id="delivery-map-modal-title" className="truncate text-sm font-extrabold text-slate-950">
                {isKn ? 'ಡೆಲಿವರಿ ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ' : 'Select Delivery Location'}
              </h3>
              <p className="truncate text-xs text-slate-500">
                {isKn
                  ? 'ನಕ್ಷೆಯನ್ನು ಸರಿಸಿ ಮಾರ್ಕರ್ ಅನ್ನು ನಿಮ್ಮ ಮನೆ ಬಾಗಿಲಿಗೆ ಇರಿಸಿ'
                  : 'Move the map to place the marker at your doorstep'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map picker"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body (Search -> Pannable Center-Pin Map -> Structured Address Sheet) */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5 sm:p-4">
          {/* Search Locality / Landmark */}
          <div className="flex w-full min-w-0 items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={localityQuery}
                onChange={(e) => setLocalityQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearchLocality();
                  }
                }}
                onFocus={(e) => {
                  window.setTimeout(() => {
                    e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                  }, 80);
                }}
                placeholder={
                  isKn
                    ? 'ಬಡಾವಣೆ, ರಸ್ತೆ ಅಥವಾ ಗುರುತು ಹುಡುಕಿ...'
                    : 'Search locality, street or landmark...'
                }
                aria-label="Search locality or landmark"
                className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-base text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none sm:text-xs"
              />
            </div>
            <button
              type="button"
              disabled={searchingPlaces || !localityQuery.trim()}
              onClick={() => void handleSearchLocality()}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold whitespace-nowrap text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
            >
              {searchingPlaces ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>{isKn ? 'ಹುಡುಕಿ' : 'Find'}</span>}
            </button>
          </div>

          {searchMatches.length > 0 && (
            <div className="space-y-1 rounded-2xl border border-slate-200 bg-slate-50 p-2">
              {searchMatches.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => {
                    panMapTo(match.lat, match.lng, 17, true);
                    setStreetArea(match.subtitle.slice(0, 140) || match.name);
                    if (match.pincode) setPinCodeInput(match.pincode);
                    setSearchMatches([]);
                  }}
                  className="flex min-h-[44px] w-full items-start gap-2 rounded-xl bg-white px-2.5 py-2 text-left text-xs hover:bg-blue-50"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-extrabold text-slate-900">{match.name}</span>
                    <span className="block truncate text-[11px] text-slate-500">{match.subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Map Viewport with Fixed Center Pin Overlay & 44px+ Controls */}
          <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 sm:h-64">
            <div ref={mapContainerRef} className="hd-allow-pinch h-full w-full" />

            {/* Fixed Center Pin Overlay */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center"
            >
              <div className="relative flex flex-col items-center">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[#F59E0B] bg-[#1E3A8A] text-white shadow-lg transition-transform duration-150 motion-reduce:transform-none ${
                    dragging ? '-translate-y-2.5 scale-110' : 'translate-y-0 scale-100'
                  }`}
                >
                  <MapPin className="h-5 w-5 text-[#F59E0B]" />
                </div>
                <div className="h-2.5 w-0.5 bg-[#1E3A8A]" />
                <div
                  className={`rounded-full bg-slate-950/35 blur-[1px] transition-all duration-150 motion-reduce:transition-none ${
                    dragging ? 'h-1.5 w-4 opacity-50' : 'h-1.5 w-2.5 opacity-80'
                  }`}
                />
              </div>
            </div>

            {/* Map/Satellite Toggle (top-left) */}
            <button
              type="button"
              onClick={() => setLayerMode((m) => (m === 'street' ? 'satellite' : 'street'))}
              aria-label="Toggle map or satellite layer"
              className="absolute top-2.5 left-2.5 z-[460] inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 text-xs font-extrabold text-[#1E3A8A] shadow-md backdrop-blur-xs hover:bg-white"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{layerMode === 'street' ? (isKn ? 'ಉಪಗ್ರಹ' : 'Satellite') : (isKn ? 'ನಕ್ಷೆ' : 'Map')}</span>
            </button>

            {/* + / - Zoom Controls (top-right, 44px+) */}
            <div className="absolute top-2.5 right-2.5 z-[460] flex flex-col gap-1.5">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => mapRef.current?.zoomIn()}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white/95 text-slate-800 shadow-md backdrop-blur-xs hover:bg-white"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => mapRef.current?.zoomOut()}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white/95 text-slate-800 shadow-md backdrop-blur-xs hover:bg-white"
              >
                <Minus className="h-4 w-4" />
              </button>
            </div>

            {/* Use Current Location GPS button (bottom-right, 44px+) */}
            <button
              type="button"
              disabled={locating}
              onClick={() => requestCurrentGps(false)}
              className="absolute right-2.5 bottom-2.5 z-[460] inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 bg-white/95 px-3 text-xs font-extrabold text-[#1E3A8A] shadow-md backdrop-blur-xs hover:bg-white disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Crosshair className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
              )}
              <span>{locating ? (isKn ? 'ಹುಡುಕುತ್ತಿದೆ...' : 'Locating...') : (isKn ? 'ಪ್ರಸ್ತುತ GPS' : 'Use Current GPS')}</span>
            </button>
          </div>

          {/* Coordinates + Attribution Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-800">
              <Navigation className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
              {formatCoordinates(coords)}
              {reverseBusy && <Loader2 className="ml-1 h-3 w-3 animate-spin text-[#1E3A8A]" />}
            </span>
            <span className="text-[11px] text-slate-500">
              {layerMode === 'satellite' ? '© Esri World Imagery' : '© OpenStreetMap · CARTO'}
            </span>
          </div>

          {statusHint && (
            <p className="rounded-xl bg-blue-50/80 px-3 py-2 text-xs font-semibold text-[#1E3A8A]">
              {statusHint}
            </p>
          )}

          {tileError && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              {isKn
                ? 'ನಕ್ಷೆ ಟೈಲ್ಸ್ ಲೋಡ್ ಆಗಲಿಲ್ಲ — ಕೆಳಗಿನ ವಿಳಾಸ ವಿವರಗಳು ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತವೆ.'
                : 'Map tiles could not load cleanly on this network. Your structured address details below will still work.'}
            </p>
          )}

          {isOutsideTownBoundary && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                {isKn
                  ? `ಈ ಪಿನ್ (${townDistanceKm.toFixed(1)} ಕಿ.ಮೀ ದೂರ) ಅಥವಾ ಪಿನ್‌ಕೋಡ್ ಸಕ್ರಿಯ ಸೇವಾ ವಲಯದ (${activePincodes.join(', ')}) ಹೊರಗಿರಬಹುದು.`
                  : `This pin (~${townDistanceKm.toFixed(1)} km from center) or pincode may be outside ${activeCity?.name?.en || 'Shiggaon'}'s active delivery zone (${activePincodes.join(', ')}).`}
              </span>
            </div>
          )}

          {/* Structured Address Sheet Below Map */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="min-w-0 text-xs font-bold text-slate-700">
                <span className="mb-1 block">{isKn ? 'ಮನೆ / ಅಂಗಡಿ ಸಂಖ್ಯೆ' : 'House / Shop No.'}</span>
                <input
                  type="text"
                  maxLength={80}
                  value={houseOrShopNo}
                  onChange={(e) => setHouseOrShopNo(e.target.value)}
                  onFocus={(e) => {
                    window.setTimeout(() => {
                      e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    }, 80);
                  }}
                  placeholder={isKn ? 'ಉದಾ: #14, ನೆಲ ಮಹಡಿ' : 'e.g. #14, Ground Floor'}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-xs"
                />
              </label>

              <label className="min-w-0 text-xs font-bold text-slate-700">
                <span className="mb-1 block">{isKn ? 'ಪಿನ್‌ಕೋಡ್' : 'Pincode'}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinCodeInput}
                  onChange={(e) => setPinCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  onFocus={(e) => {
                    window.setTimeout(() => {
                      e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    }, 80);
                  }}
                  placeholder="581205"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-bold text-slate-900 sm:text-xs"
                />
              </label>
            </div>

            <label className="block min-w-0 text-xs font-bold text-slate-700">
              <span className="mb-1 block">{isKn ? 'ರಸ್ತೆ / ಪ್ರದೇಶ' : 'Street / Area'}</span>
              <input
                type="text"
                maxLength={180}
                value={streetArea}
                onChange={(e) => setStreetArea(e.target.value)}
                onFocus={(e) => {
                  window.setTimeout(() => {
                    e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                  }, 80);
                }}
                placeholder={
                  isKn
                    ? 'ಪಿನ್ ಚಲಿಸಿದಾಗ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತುಂಬುತ್ತದೆ'
                    : 'Auto-filled on pin move, or enter street/area'
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-xs"
              />
            </label>

            <label className="block min-w-0 text-xs font-bold text-slate-700">
              <span className="mb-1 block">{isKn ? 'ಹತ್ತಿರದ ಗುರುತು (Landmark)' : 'Landmark (Optional)'}</span>
              <input
                type="text"
                maxLength={160}
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                onFocus={(e) => {
                  window.setTimeout(() => {
                    e.currentTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                  }, 80);
                }}
                placeholder={
                  isKn
                    ? 'ಉದಾ: ದೇವಸ್ಥಾನದ ಎದುರು, ನೀಲಿ ಗೇಟ್'
                    : 'e.g. Opposite bus stand, blue gate'
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-xs"
              />
            </label>

            {/* Home / Work / Shop Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="mr-1 text-xs font-bold text-slate-600">
                {isKn ? 'ಲಗತ್ತಿಸಿ:' : 'Save as:'}
              </span>
              {(['Home', 'Work', 'Shop'] as const).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setLabelChip(chip)}
                  className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-extrabold transition ${
                    labelChip === chip
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-[#F59E0B]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {chip === 'Home'
                    ? isKn
                      ? 'ಮನೆ (Home)'
                      : 'Home'
                    : chip === 'Work'
                      ? isKn
                        ? 'ಕೆಲಸ (Work)'
                        : 'Work'
                      : isKn
                        ? 'ಅಂಗಡಿ (Shop)'
                        : 'Shop'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            {isKn ? 'ರದ್ದು' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleConfirmPin}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold whitespace-nowrap text-[#F59E0B] shadow-xs hover:bg-[#14295F]"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isKn ? 'ಈ ಸ್ಥಳವನ್ನು ಬಳಸಿ' : 'Use This Location'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
