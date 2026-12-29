'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { clientAuth } from '@/lib/firebase/client';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
import {
  formatCoordinates,
  haversineDistanceKm,
  type StructuredPinAddress,
} from '@/lib/location/delivery-pin';
import {
  getGoogleMapsBrowserKey,
  loadGoogleMapsScript,
  type GoogleGeocoderResult,
  type GoogleMapInstance,
  type GoogleMapsNamespace,
} from '@/lib/location/google-maps-loader';
import type { DeliveryLocation } from '@/types/order';

const DEFAULT_INDIA_CENTER: Readonly<{ lat: number; lng: number }> = {
  lat: 20.5937,
  lng: 78.9629,
};

interface DeliveryMapPickerModalProps {
  open: boolean;
  locale: 'en' | 'kn';
  addressQuery: string;
  pincode: string;
  cityId?: string;
  defaultLabelChip?: 'Home' | 'Work' | 'Shop';
  initialLocation: DeliveryLocation | null;
  confirmLabel?: string;
  onClose: () => void;
  onSave: (location: DeliveryLocation, details?: StructuredPinAddress) => void;
}

interface ReverseGeocodeHit {
  streetArea: string;
  landmark: string;
  pincode: string;
  displayName: string;
}

interface PlaceSearchMatch {
  id: string;
  placeId?: string;
  name: string;
  subtitle: string;
  lat?: number;
  lng?: number;
  pincode?: string;
  source: 'google_autocomplete' | 'server_places' | 'nominatim';
}

const REVERSE_GEOCODE_CACHE = new Map<string, ReverseGeocodeHit>();

function parseGoogleGeocodeResult(result: GoogleGeocoderResult): ReverseGeocodeHit {
  const comps = result.address_components || [];
  const findComp = (...types: string[]) =>
    comps.find((c) => types.some((t) => c.types.includes(t)))?.long_name || '';

  const route = findComp('route', 'street_address');
  const sublocality = findComp('sublocality_level_2', 'sublocality_level_1', 'sublocality', 'neighborhood');
  const locality = findComp('locality', 'administrative_area_level_3');
  const landmark = findComp('point_of_interest', 'establishment', 'premise');
  const postal = findComp('postal_code').match(/\b\d{6}\b/)?.[0] ||
    String(result.formatted_address || '').match(/\b\d{6}\b/)?.[0] ||
    '';

  const streetParts = [route, sublocality, locality].filter((p, idx, arr) => p && arr.indexOf(p) === idx);
  return {
    streetArea: (
      streetParts.join(', ') ||
      String(result.formatted_address || '').split(',').slice(0, 3).join(', ').trim()
    ).slice(0, 140),
    landmark: landmark.slice(0, 120),
    pincode: postal,
    displayName: String(result.formatted_address || '').slice(0, 180),
  };
}

async function reverseGeocodeNominatimFallback(lat: number, lng: number): Promise<ReverseGeocodeHit | null> {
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
      landmark: '',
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
          source: 'nominatim' as const,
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
  cityId = '',
  defaultLabelChip = 'Home',
  initialLocation,
  confirmLabel,
  onClose,
  onSave,
}: DeliveryMapPickerModalProps) {
  const isKn = locale === 'kn';
  const { config: publicConfig } = usePublicConfig();
  const { maxHeightPx } = useVisualViewportHeight(open, 8);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const googleRef = useRef<GoogleMapsNamespace | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const geocoderRef = useRef<InstanceType<GoogleMapsNamespace['maps']['Geocoder']> | null>(null);
  const autocompleteServiceRef = useRef<{
    getPlacePredictions: (
      request: Record<string, unknown>,
      callback: (
        predictions: Array<{
          place_id: string;
          description: string;
          structured_formatting?: { main_text?: string; secondary_text?: string };
        }> | null,
        status: string
      ) => void
    ) => void;
  } | null>(null);
  const reverseTimerRef = useRef<number | null>(null);
  const autocompleteTimerRef = useRef<number | null>(null);
  const listenersRef = useRef<Array<{ remove: () => void }>>([]);

  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() =>
    initialLocation
      ? { lat: initialLocation.lat, lng: initialLocation.lng }
      : { lat: DEFAULT_INDIA_CENTER.lat, lng: DEFAULT_INDIA_CENTER.lng }
  );
  const [dragging, setDragging] = useState(false);
  const [layerMode, setLayerMode] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [locating, setLocating] = useState(false);
  const [reverseBusy, setReverseBusy] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'missing_key' | 'error'>('loading');

  // Locality / Google Places Autocomplete search
  const [localityQuery, setLocalityQuery] = useState('');
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [searchMatches, setSearchMatches] = useState<PlaceSearchMatch[]>([]);

  // Structured address fields paired with pin
  const [houseOrShopNo, setHouseOrShopNo] = useState('');
  const [streetArea, setStreetArea] = useState(() => addressQuery.trim());
  const [landmark, setLandmark] = useState(() => initialLocation?.label || '');
  const [pinCodeInput, setPinCodeInput] = useState(() => pincode || '');
  const [labelChip, setLabelChip] = useState<'Home' | 'Work' | 'Shop'>(defaultLabelChip);

  const activeCity =
    (cityId ? publicConfig.cities?.[cityId] : undefined) ||
    Object.values(publicConfig.cities || {}).find((c) => c.isActive);
  const activePincodes = useMemo(
    () => (activeCity?.pincodes && activeCity.pincodes.length > 0 ? activeCity.pincodes : []),
    [activeCity]
  );
  const activeTownCenter = useMemo(() => {
    const maybeCenter = (activeCity as { center?: { lat?: number; lng?: number } } | undefined)
      ?.center;
    if (
      maybeCenter &&
      typeof maybeCenter.lat === 'number' &&
      typeof maybeCenter.lng === 'number' &&
      Number.isFinite(maybeCenter.lat) &&
      Number.isFinite(maybeCenter.lng)
    ) {
      return { lat: maybeCenter.lat, lng: maybeCenter.lng };
    }
    return null;
  }, [activeCity]);

  const townDistanceKm = useMemo(
    () => (activeTownCenter ? haversineDistanceKm(coords, activeTownCenter) : 0),
    [coords, activeTownCenter]
  );
  const isOutsideTownBoundary = useMemo(() => {
    const tooFar = activeTownCenter ? townDistanceKm > 12 : false;
    const cleanPin = pinCodeInput.trim();
    const wrongPincode =
      activePincodes.length > 0 && cleanPin.length === 6 && !activePincodes.includes(cleanPin);
    return tooFar || wrongPincode;
  }, [activeTownCenter, townDistanceKm, pinCodeInput, activePincodes]);

  const performReverseGeocode = useCallback(async (lat: number, lng: number) => {
    const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = REVERSE_GEOCODE_CACHE.get(key);
    if (cached) {
      if (cached.streetArea) setStreetArea(cached.streetArea);
      if (cached.pincode) setPinCodeInput(cached.pincode);
      if (cached.landmark) setLandmark((prev) => prev || cached.landmark);
      return;
    }

    setReverseBusy(true);
    try {
      const geocoder = geocoderRef.current;
      if (geocoder) {
        const googleHit = await new Promise<ReverseGeocodeHit | null>((resolve) => {
          geocoder.geocode({ location: { lat, lng } }, (results, status) => {
            if (status === 'OK' && results && results[0]) {
              resolve(parseGoogleGeocodeResult(results[0]));
            } else {
              resolve(null);
            }
          });
        });
        if (googleHit) {
          REVERSE_GEOCODE_CACHE.set(key, googleHit);
          if (googleHit.streetArea) setStreetArea(googleHit.streetArea);
          if (googleHit.pincode) setPinCodeInput(googleHit.pincode);
          if (googleHit.landmark) setLandmark((prev) => prev || googleHit.landmark);
          return;
        }
      }

      const nomHit = await reverseGeocodeNominatimFallback(lat, lng);
      if (nomHit) {
        if (nomHit.streetArea) setStreetArea(nomHit.streetArea);
        if (nomHit.pincode) setPinCodeInput(nomHit.pincode);
      }
    } finally {
      setReverseBusy(false);
    }
  }, []);

  const scheduleReverseGeocode = useCallback(
    (lat: number, lng: number) => {
      if (reverseTimerRef.current) window.clearTimeout(reverseTimerRef.current);
      reverseTimerRef.current = window.setTimeout(() => {
        void performReverseGeocode(lat, lng);
      }, 450);
    },
    [performReverseGeocode]
  );

  const panMapTo = useCallback(
    (lat: number, lng: number, zoom?: number, triggerReverse = true) => {
      const clampedLat = Number(Math.max(-85, Math.min(85, lat)).toFixed(6));
      const clampedLng = Number(Math.max(-180, Math.min(180, lng)).toFixed(6));
      setCoords({ lat: clampedLat, lng: clampedLng });
      if (mapRef.current) {
        mapRef.current.panTo({ lat: clampedLat, lng: clampedLng });
        if (typeof zoom === 'number') {
          mapRef.current.setZoom(zoom);
        }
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
              ? 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ GPS ಲಭ್ಯವಿಲ್ಲ. ನಕ್ಷೆಯನ್ನು ಸರಿಸಿ ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ.'
              : 'GPS unavailable in this browser. Pan the map to choose your location.'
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
              : 'Centered on your GPS location — move the map to fine-tune the pin.'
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

  // Instant Google Places Autocomplete as user types (debounced)
  useEffect(() => {
    if (!open) return;
    const q = localityQuery.trim();
    if (q.length < 2) {
      queueMicrotask(() => setSearchMatches([]));
      return;
    }

    if (autocompleteTimerRef.current) window.clearTimeout(autocompleteTimerRef.current);
    autocompleteTimerRef.current = window.setTimeout(() => {
      const svc = autocompleteServiceRef.current;
      if (svc) {
        svc.getPlacePredictions(
          {
            input: q,
            componentRestrictions: { country: 'in' },
            locationBias: {
              center: { lat: coords.lat, lng: coords.lng },
              radius: 25000,
            },
          },
          (predictions, status) => {
            if (status === 'OK' && predictions && predictions.length > 0) {
              setSearchMatches(
                predictions.slice(0, 5).map((p) => ({
                  id: p.place_id,
                  placeId: p.place_id,
                  name: p.structured_formatting?.main_text || p.description.split(',')[0] || q,
                  subtitle: p.structured_formatting?.secondary_text || p.description,
                  source: 'google_autocomplete' as const,
                }))
              );
            }
          }
        );
      }
    }, 260);

    return () => {
      if (autocompleteTimerRef.current) window.clearTimeout(autocompleteTimerRef.current);
    };
  }, [localityQuery, open, coords.lat, coords.lng]);

  const lookupPlaceOnServer = useCallback(
    async (payload: { query?: string; placeId?: string }): Promise<Response | null> => {
      const token = await clientAuth.currentUser?.getIdToken().catch(() => null);
      const hasCsrfCookie =
        typeof document !== 'undefined' &&
        document.cookie.split('; ').some((cookie) => cookie.startsWith('hylo_csrf='));
      if (!token && !hasCsrfCookie) {
        return null;
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      return apiFetch(
        '/api/v1/partner/import-maps-place',
        {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        },
        { suppressSessionExpired: true }
      ).catch(() => null);
    },
    []
  );

  const handleSelectMatch = async (match: PlaceSearchMatch) => {
    setSearchMatches([]);
    setLocalityQuery(match.name);
    setStatusHint(null);

    if (typeof match.lat === 'number' && typeof match.lng === 'number') {
      panMapTo(match.lat, match.lng, 17, true);
      setStreetArea(match.subtitle.slice(0, 140) || match.name);
      if (match.pincode) setPinCodeInput(match.pincode);
      return;
    }

    if (match.placeId && geocoderRef.current) {
      setSearchingPlaces(true);
      try {
        const result = await new Promise<GoogleGeocoderResult | null>((resolve) => {
          geocoderRef.current!.geocode({ placeId: match.placeId }, (results, status) => {
            if (status === 'OK' && results && results[0]) resolve(results[0]);
            else resolve(null);
          });
        });
        const loc = result?.geometry?.location;
        if (result && loc) {
          const hit = parseGoogleGeocodeResult(result);
          panMapTo(loc.lat(), loc.lng(), 17, false);
          if (hit.streetArea) setStreetArea(hit.streetArea);
          if (hit.pincode) setPinCodeInput(hit.pincode);
          if (hit.landmark) setLandmark(hit.landmark);
          return;
        }
      } finally {
        setSearchingPlaces(false);
      }
    }

    if (match.placeId) {
      setSearchingPlaces(true);
      try {
        const res = await lookupPlaceOnServer({ placeId: match.placeId });
        if (res?.ok) {
          const json = (await res.json().catch(() => null)) as {
            place?: { lat?: number; lng?: number; formattedAddress?: string; pincode?: string; nameEn?: string };
          } | null;
          if (typeof json?.place?.lat === 'number' && typeof json?.place?.lng === 'number') {
            panMapTo(json.place.lat, json.place.lng, 17, false);
            setStreetArea((json.place.formattedAddress || json.place.nameEn || match.name).slice(0, 140));
            if (json.place.pincode) setPinCodeInput(json.place.pincode);
          }
        }
      } finally {
        setSearchingPlaces(false);
      }
    }
  };

  const handleSearchLocality = async () => {
    const q = localityQuery.trim();
    if (!q) return;
    setSearchingPlaces(true);
    setStatusHint(null);
    setSearchMatches([]);
    try {
      // 1. Try Google Places Text Search via existing server route (uses GOOGLE_MAPS_SERVER_API_KEY)
      const placesRes = await lookupPlaceOnServer({ query: q });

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
            placeId: m.placeId,
            name: m.nameEn,
            subtitle: m.formattedAddress,
            lat: m.lat as number,
            lng: m.lng as number,
            pincode: m.pincode,
            source: 'server_places' as const,
          }));
        if (hits.length === 1) {
          await handleSelectMatch(hits[0]);
          return;
        }
        if (hits.length > 1) {
          setSearchMatches(hits);
          return;
        }
      }

      // 2. Fallback to browser Google Geocoder when Maps JS is loaded
      if (geocoderRef.current) {
        const geoResults = await new Promise<GoogleGeocoderResult[]>((resolve) => {
          geocoderRef.current!.geocode(
            {
              address: `${q}${activeCity?.name?.en ? `, ${activeCity.name.en}` : ''}, India`,
              region: 'IN',
            },
            (results, status) => {
              if (status === 'OK' && results) resolve(results.slice(0, 4));
              else resolve([]);
            }
          );
        });
        if (geoResults.length > 0) {
          const hits = geoResults
            .map((r, idx) => {
              const loc = r.geometry?.location;
              if (!loc) return null;
              const parsed = parseGoogleGeocodeResult(r);
              return {
                id: `geo_${idx}`,
                name: parsed.streetArea || q,
                subtitle: parsed.displayName,
                lat: loc.lat(),
                lng: loc.lng(),
                pincode: parsed.pincode,
                source: 'google_autocomplete' as const,
              } as PlaceSearchMatch;
            })
            .filter((item): item is PlaceSearchMatch => Boolean(item));
          if (hits.length === 1) {
            await handleSelectMatch(hits[0]);
            return;
          }
          if (hits.length > 1) {
            setSearchMatches(hits);
            return;
          }
        }
      }

      // 3. Fallback to Nominatim locality search if Google key isn't configured / unavailable
      const fallbackHits = await searchNominatimFallback(q);
      if (fallbackHits.length === 1) {
        await handleSelectMatch(fallbackHits[0]);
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

  // Switch Roadmap / Satellite (Hybrid with street labels) cleanly
  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.setMapTypeId(layerMode);
    }
  }, [layerMode]);

  // Initialize Google Maps JS API & Places Autocomplete/Geocoder when dialog opens
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const startLat = initialLocation?.lat ?? activeTownCenter?.lat ?? DEFAULT_INDIA_CENTER.lat;
    const startLng = initialLocation?.lng ?? activeTownCenter?.lng ?? DEFAULT_INDIA_CENTER.lng;
    const browserKey = getGoogleMapsBrowserKey();

    queueMicrotask(() => {
      if (cancelled) return;
      setCoords({ lat: startLat, lng: startLng });
      setStreetArea(addressQuery.trim());
      setLandmark(initialLocation?.label || '');
      setPinCodeInput(pincode || activePincodes[0] || '');
      setLabelChip(defaultLabelChip);
      setLayerMode('roadmap');
      setSearchMatches([]);
      setLocalityQuery('');
      setStatusHint(null);

      if (!browserKey) {
        setMapState('missing_key');
        if (!initialLocation) {
          requestCurrentGps(true);
        }
        return;
      }

      setMapState('loading');
    });

    if (!browserKey) {
      return () => {
        cancelled = true;
      };
    }

    loadGoogleMapsScript(browserKey)
      .then((g) => {
        if (cancelled || !mapContainerRef.current) return;
        googleRef.current = g;
        geocoderRef.current = new g.maps.Geocoder();
        autocompleteServiceRef.current = g.maps.places?.AutocompleteService
          ? new g.maps.places.AutocompleteService()
          : null;

        const map = new g.maps.Map(mapContainerRef.current, {
          center: { lat: startLat, lng: startLng },
          zoom: initialLocation ? 17 : 15,
          mapTypeId: 'roadmap',
          disableDefaultUI: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
          streetViewControl: false,
          fullscreenControl: false,
          mapTypeControl: false,
        });

        listenersRef.current.forEach((l) => l.remove());
        listenersRef.current = [
          map.addListener('dragstart', () => setDragging(true)),
          map.addListener('idle', () => {
            setDragging(false);
            const c = map.getCenter();
            if (!c) return;
            const nextLat = Number(c.lat().toFixed(6));
            const nextLng = Number(c.lng().toFixed(6));
            setCoords({ lat: nextLat, lng: nextLng });
            scheduleReverseGeocode(nextLat, nextLng);
          }),
        ];

        mapRef.current = map;
        setMapState('ready');

        const resizeTimers = [80, 260, 520].map((delay) =>
          window.setTimeout(() => {
            if (mapRef.current && googleRef.current?.maps?.event) {
              googleRef.current.maps.event.trigger(mapRef.current, 'resize');
            }
          }, delay)
        );

        const cleanupResize = () => resizeTimers.forEach((t) => window.clearTimeout(t));

        if (!initialLocation) {
          if (addressQuery.trim()) {
            void handleSearchLocality();
          } else {
            requestCurrentGps(true);
          }
        } else {
          void performReverseGeocode(startLat, startLng);
        }

        return cleanupResize;
      })
      .catch(() => {
        if (!cancelled) {
          setMapState('error');
        }
      });

    return () => {
      cancelled = true;
      if (reverseTimerRef.current) window.clearTimeout(reverseTimerRef.current);
      if (autocompleteTimerRef.current) window.clearTimeout(autocompleteTimerRef.current);
      listenersRef.current.forEach((l) => l.remove());
      listenersRef.current = [];
      mapRef.current = null;
      geocoderRef.current = null;
      autocompleteServiceRef.current = null;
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
      className="fixed inset-0 z-[80] flex flex-col bg-slate-900/60 backdrop-blur-xs sm:items-center sm:justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        style={maxHeightPx ? { height: `${maxHeightPx}px` } : undefined}
        className="flex h-[100dvh] w-full max-w-lg flex-col overflow-hidden bg-white dark:bg-slate-900 shadow-2xl sm:h-auto sm:max-h-[90svh] sm:rounded-3xl sm:border sm:border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top-Anchored Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 dark:bg-blue-500/15 text-[#1E3A8A] dark:text-blue-300">
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 id="delivery-map-modal-title" className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                {isKn ? 'ಡೆಲಿವರಿ ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ' : 'Select Delivery Location'}
              </h3>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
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
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body (Top-Anchored Search + Suggestions -> Google Map -> Structured Address Sheet) */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5 sm:p-4">
          {/* Google Places Autocomplete Search Bar */}
          <div className="relative space-y-1.5">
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
                  placeholder={
                    isKn
                      ? 'ಬಡಾವಣೆ, ರಸ್ತೆ ಅಥವಾ ಗುರುತು ಹುಡುಕಿ...'
                      : 'Search locality, street or landmark...'
                  }
                  aria-label="Search locality or landmark"
                  className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 pr-3 pl-9 text-base text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:bg-white dark:focus:bg-slate-900 focus:outline-none sm:text-xs"
                />
              </div>
              <button
                type="button"
                disabled={searchingPlaces || !localityQuery.trim()}
                onClick={() => void handleSearchLocality()}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold whitespace-nowrap text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
              >
                {searchingPlaces ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <span>{isKn ? 'ಹುಡುಕಿ' : 'Find'}</span>
                )}
              </button>
            </div>

            {searchMatches.length > 0 && (
              <div className="space-y-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-lg">
                {searchMatches.map((match) => (
                  <button
                    key={match.id}
                    type="button"
                    onClick={() => void handleSelectMatch(match)}
                    className="flex min-h-[44px] w-full items-start gap-2 rounded-xl bg-slate-50/70 dark:bg-slate-800/70 px-2.5 py-2 text-left text-xs hover:bg-blue-50 dark:hover:bg-blue-900/45"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-extrabold text-slate-900 dark:text-slate-100">{match.name}</span>
                      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">{match.subtitle}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Google Maps Viewport with Fixed Center Pin Overlay */}
          <div className="relative h-[240px] w-full shrink-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 sm:h-[280px]">
            <div ref={mapContainerRef} className="hd-allow-pinch h-full w-full" />

            {mapState === 'loading' && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-50/90 dark:bg-slate-800/80 text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>{isKn ? 'ಗೂಗಲ್ ನಕ್ಷೆ ಲೋಡ್ ಆಗುತ್ತಿದೆ…' : 'Loading Google Maps…'}</span>
              </div>
            )}

            {(mapState === 'missing_key' || mapState === 'error') && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-50 dark:bg-slate-800/80 px-5 text-center">
                <MapPin className="h-7 w-7 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  {mapState === 'missing_key'
                    ? isKn
                      ? 'Google Maps JS ಕೀ ಇನ್ನೂ ಕಾನ್ಫಿಗರ್ ಮಾಡಲಾಗಿಲ್ಲ'
                      : 'Interactive Google Map key not configured'
                    : isKn
                      ? 'Google Maps ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ'
                      : 'Could not load Google Maps right now'}
                </p>
                <p className="max-w-xs text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {mapState === 'missing_key'
                    ? 'Add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY (HTTP-referrer restricted) to render live streets. Search, GPS, and address entry still work below.'
                    : isKn
                      ? 'ಮೇಲಿನ ಹುಡುಕಾಟ, GPS ಅಥವಾ ಕೆಳಗಿನ ವಿಳಾಸ ಕ್ಷೇತ್ರಗಳನ್ನು ಬಳಸಿ ಮುಂದುವರಿಯಿರಿ.'
                      : 'You can still use search above, GPS button, and the address fields below.'}
                </p>
              </div>
            )}

            {/* Fixed Navy & Gold Center Pin Overlay (only when live map is active) */}
            {mapState === 'ready' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
              >
                <div className="relative -translate-y-4 flex flex-col items-center">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[#F59E0B] bg-[#1E3A8A] text-white shadow-lg transition-transform duration-150 motion-reduce:transform-none ${
                      dragging ? '-translate-y-2 scale-110' : 'translate-y-0 scale-100'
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
            )}

            {/* Roadmap / Satellite Toggle (top-left) */}
            {mapState === 'ready' && (
              <button
                type="button"
                onClick={() => setLayerMode((m) => (m === 'roadmap' ? 'hybrid' : 'roadmap'))}
                aria-label="Toggle Roadmap or Satellite layer"
                className="absolute top-2.5 left-2.5 z-30 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 shadow-md backdrop-blur-xs hover:bg-white dark:hover:bg-slate-800"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {layerMode === 'roadmap'
                    ? isKn ? 'ಉಪಗ್ರಹ' : 'Satellite'
                    : isKn ? 'ನಕ್ಷೆ' : 'Map'}
                </span>
              </button>
            )}

            {/* + / - Zoom Controls (top-right) */}
            {mapState === 'ready' && (
              <div className="absolute top-2.5 right-2.5 z-30 flex flex-col gap-1.5">
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => {
                    const cur = mapRef.current?.getZoom() ?? 15;
                    mapRef.current?.setZoom(Math.min(20, cur + 1));
                  }}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-200 shadow-md backdrop-blur-xs hover:bg-white dark:hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => {
                    const cur = mapRef.current?.getZoom() ?? 15;
                    mapRef.current?.setZoom(Math.max(4, cur - 1));
                  }}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-200 shadow-md backdrop-blur-xs hover:bg-white dark:hover:bg-slate-800"
                >
                  <Minus className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Use Current GPS button (bottom-right) */}
            <button
              type="button"
              disabled={locating}
              onClick={() => requestCurrentGps(false)}
              className="absolute right-2.5 bottom-2.5 z-30 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-white/95 dark:bg-slate-900/95 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 shadow-md backdrop-blur-xs hover:bg-white dark:hover:bg-slate-800 disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Crosshair className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
              )}
              <span>
                {locating
                  ? isKn ? 'ಹುಡುಕುತ್ತಿದೆ...' : 'Locating...'
                  : isKn ? 'ಪ್ರಸ್ತುತ GPS' : 'Use Current GPS'}
              </span>
            </button>
          </div>

          {/* Coordinates + Attribution Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-800 dark:text-slate-200">
              <Navigation className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
              {formatCoordinates(coords)}
              {reverseBusy && <Loader2 className="ml-1 h-3 w-3 animate-spin text-[#1E3A8A] dark:text-blue-300" />}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {mapState === 'ready' ? 'Google Maps & Places' : 'GPS / Places Lookup'}
            </span>
          </div>

          {statusHint && (
            <p className="rounded-xl bg-blue-50/80 dark:bg-blue-950/45 px-3 py-2 text-xs font-semibold text-[#1E3A8A] dark:text-blue-300">
              {statusHint}
            </p>
          )}

          {isOutsideTownBoundary && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-950 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
              <span>
                {isKn
                  ? `ಈ ಪಿನ್${activeTownCenter ? ` (${townDistanceKm.toFixed(1)} ಕಿ.ಮೀ ದೂರ)` : ''} ಅಥವಾ ಪಿನ್‌ಕೋಡ್ ಸಕ್ರಿಯ ಸೇವಾ ವಲಯದ${activePincodes.length ? ` (${activePincodes.join(', ')})` : ''} ಹೊರಗಿರಬಹುದು.`
                  : `This pin${activeTownCenter ? ` (~${townDistanceKm.toFixed(1)} km from center)` : ''} or pincode may be outside ${activeCity?.name?.en || 'your town'}'s active delivery zone${activePincodes.length ? ` (${activePincodes.join(', ')})` : ''}.`}
              </span>
            </div>
          )}

          {/* Structured Address Sheet Below Map */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="min-w-0 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span className="mb-1 block">{isKn ? 'ಮನೆ / ಅಂಗಡಿ ಸಂಖ್ಯೆ' : 'House / Shop No.'}</span>
                <input
                  type="text"
                  maxLength={80}
                  value={houseOrShopNo}
                  onChange={(e) => setHouseOrShopNo(e.target.value)}
                  placeholder={isKn ? 'ಉದಾ: #14, ನೆಲ ಮಹಡಿ' : 'e.g. #14, Ground Floor'}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-base text-slate-900 dark:text-slate-100 sm:text-xs"
                />
              </label>

              <label className="min-w-0 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span className="mb-1 block">{isKn ? 'ಪಿನ್‌ಕೋಡ್' : 'Pincode'}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinCodeInput}
                  onChange={(e) => setPinCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={activePincodes[0] || (isKn ? '6 ಅಂಕಿಗಳ ಪಿನ್' : '6-digit PIN')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-base font-bold text-slate-900 dark:text-slate-100 sm:text-xs"
                />
              </label>
            </div>

            <label className="block min-w-0 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">{isKn ? 'ರಸ್ತೆ / ಪ್ರದೇಶ' : 'Street / Area'}</span>
              <input
                type="text"
                maxLength={180}
                value={streetArea}
                onChange={(e) => setStreetArea(e.target.value)}
                placeholder={
                  isKn
                    ? 'ಪಿನ್ ಚಲಿಸಿದಾಗ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತುಂಬುತ್ತದೆ'
                    : 'Auto-filled on pin move, or enter street/area'
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-base text-slate-900 dark:text-slate-100 sm:text-xs"
              />
            </label>

            <label className="block min-w-0 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">{isKn ? 'ಹತ್ತಿರದ ಗುರುತು (Landmark)' : 'Landmark (Optional)'}</span>
              <input
                type="text"
                maxLength={160}
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder={
                  isKn
                    ? 'ಉದಾ: ದೇವಸ್ಥಾನದ ಎದುರು, ನೀಲಿ ಗೇಟ್'
                    : 'e.g. Opposite bus stand, blue gate'
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-base text-slate-900 dark:text-slate-100 sm:text-xs"
              />
            </label>

            {/* Home / Work / Shop Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="mr-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ಲಗತ್ತಿಸಿ:' : 'Save as:'}
              </span>
              {(['Home', 'Work', 'Shop'] as const).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setLabelChip(chip)}
                  className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-extrabold transition ${
                    labelChip === chip
                      ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-[#F59E0B]'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {chip === 'Home'
                    ? isKn ? 'ಮನೆ (Home)' : 'Home'
                    : chip === 'Work'
                      ? isKn ? 'ಕೆಲಸ (Work)' : 'Work'
                      : isKn ? 'ಅಂಗಡಿ (Shop)' : 'Shop'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            {isKn ? 'ರದ್ದು' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleConfirmPin}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold whitespace-nowrap text-[#F59E0B] shadow-xs hover:bg-[#14295F]"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{confirmLabel || (isKn ? 'ಉಳಿಸಿ ಮತ್ತು ಬಳಸಿ' : 'Save & Use Location')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
