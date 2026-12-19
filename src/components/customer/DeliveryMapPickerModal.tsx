'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Loader2, MapPin, Navigation, Search, X } from 'lucide-react';
import { SHIGGAON_CENTER, formatCoordinates } from '@/lib/location/delivery-pin';
import type { DeliveryLocation } from '@/types/order';

interface DeliveryMapPickerModalProps {
  open: boolean;
  locale: 'en' | 'kn';
  addressQuery: string;
  pincode: string;
  initialLocation: DeliveryLocation | null;
  onClose: () => void;
  onSave: (location: DeliveryLocation) => void;
}

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'hylo-leaflet-pin',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#1E3A8A;border:3px solid #F59E0B;box-shadow:0 6px 14px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

async function geocodeAddressNominatim(query: string): Promise<{ lat: number; lng: number } | null> {
  const clean = query.trim();
  if (!clean) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(
      `${clean}, Karnataka, India`
    )}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const lat = Number(rows[0].lat);
    const lng = Number(rows[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

export function DeliveryMapPickerModal({
  open,
  locale,
  addressQuery,
  pincode,
  initialLocation,
  onClose,
  onSave,
}: DeliveryMapPickerModalProps) {
  const isKn = locale === 'kn';
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const geocodeTimerRef = useRef<number | null>(null);

  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() =>
    initialLocation
      ? { lat: initialLocation.lat, lng: initialLocation.lng }
      : { lat: SHIGGAON_CENTER.lat, lng: SHIGGAON_CENTER.lng }
  );
  const [label, setLabel] = useState(() => initialLocation?.label || '');
  const [locating, setLocating] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [tileError, setTileError] = useState(false);

  const movePinTo = useCallback((lat: number, lng: number, zoom?: number) => {
    const clampedLat = Number(Math.max(-85, Math.min(85, lat)).toFixed(6));
    const clampedLng = Number(Math.max(-180, Math.min(180, lng)).toFixed(6));
    setCoords({ lat: clampedLat, lng: clampedLng });
    if (markerRef.current) {
      markerRef.current.setLatLng([clampedLat, clampedLng]);
    }
    if (mapRef.current) {
      mapRef.current.setView([clampedLat, clampedLng], zoom ?? Math.max(15, mapRef.current.getZoom()));
    }
  }, []);

  const requestCurrentGps = useCallback(
    (quietFallback = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!quietFallback) {
          setStatusHint(
            isKn
              ? 'GPS ಲಭ್ಯವಿಲ್ಲ. ನಕ್ಷೆಯ ಮೇಲೆ ಟ್ಯಾಪ್ ಮಾಡಿ ಪಿನ್ ಇರಿಸಿ.'
              : 'GPS unavailable in this browser. Tap or drag the pin on the map.'
          );
        }
        return false;
      }
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocating(false);
          movePinTo(pos.coords.latitude, pos.coords.longitude, 17);
          setStatusHint(
            isKn
              ? 'ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಸ್ಥಳಕ್ಕೆ ಪಿನ್ ಮಾಡಲಾಗಿದೆ — ಅಗತ್ಯವಿದ್ದರೆ ಎಳೆದು ಸರಿಪಡಿಸಿ.'
              : 'Centered on your current GPS location — drag to fine-tune.'
          );
        },
        () => {
          setLocating(false);
          if (!quietFallback) {
            setStatusHint(
              isKn
                ? 'ಸ್ಥಳ ಅನುಮತಿ ಸಿಗಲಿಲ್ಲ. ನಕ್ಷೆಯ ಮೇಲೆ ಟ್ಯಾಪ್ ಮಾಡಿ ಪಿನ್ ಇರಿಸಿ.'
                : 'Location permission denied. Tap or drag the pin on Shiggaon map.'
            );
          }
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 60_000 }
      );
      return true;
    },
    [isKn, movePinTo]
  );

  const handleFindAddress = useCallback(() => {
    if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);
    const q = [addressQuery, pincode || '581205', 'Shiggaon'].filter(Boolean).join(', ');
    setLocating(true);
    geocodeTimerRef.current = window.setTimeout(async () => {
      const hit = await geocodeAddressNominatim(q);
      setLocating(false);
      if (hit) {
        movePinTo(hit.lat, hit.lng, 16);
        setStatusHint(
          isKn
            ? 'ವಿಳಾಸಕ್ಕೆ ಹತ್ತಿರದಲ್ಲಿ ಪಿನ್ ಮಾಡಲಾಗಿದೆ — ನಿಮ್ಮ ಮನೆ ಬಾಗಿಲಿಗೆ ಎಳೆಯಿರಿ.'
            : 'Pinned near your address — drag pin to your exact doorstep.'
        );
      } else {
        movePinTo(SHIGGAON_CENTER.lat, SHIGGAON_CENTER.lng, 15);
        setStatusHint(
          isKn
            ? 'ನಿಖರ ವಿಳಾಸ ಸಿಗಲಿಲ್ಲ — ಶಿಗ್ಗಾಂವ್ ನಕ್ಷೆಯಲ್ಲಿ ಟ್ಯಾಪ್ ಮಾಡಿ ಪಿನ್ ಇರಿಸಿ.'
            : 'Exact street not found — centered on Shiggaon. Tap or drag the pin.'
        );
      }
    }, 300);
  }, [addressQuery, isKn, movePinTo, pincode]);

  // Mount Leaflet map instance cleanly when modal opens
  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const startLat = initialLocation?.lat ?? SHIGGAON_CENTER.lat;
    const startLng = initialLocation?.lng ?? SHIGGAON_CENTER.lng;
    setCoords({ lat: startLat, lng: startLng });
    setLabel(initialLocation?.label || '');
    setTileError(false);

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: initialLocation ? 17 : 15,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });
    tileLayer.on('tileerror', () => {
      setTileError(true);
    });
    tileLayer.addTo(map);

    const marker = L.marker([startLat, startLng], {
      draggable: true,
      icon: createPinIcon(),
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setCoords({
        lat: Number(pos.lat.toFixed(6)),
        lng: Number(pos.lng.toFixed(6)),
      });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      marker.setLatLng([nextLat, nextLng]);
      setCoords({ lat: nextLat, lng: nextLng });
    });

    mapRef.current = map;
    markerRef.current = marker;

    window.setTimeout(() => map.invalidateSize(), 120);

    // If no pre-existing pin, try geolocation -> fallback to entered address -> Shiggaon center
    if (!initialLocation) {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLocating(false);
            movePinTo(pos.coords.latitude, pos.coords.longitude, 17);
            setStatusHint(
              isKn
                ? 'ನಿಮ್ಮ GPS ಸ್ಥಳಕ್ಕೆ ಪಿನ್ ಮಾಡಲಾಗಿದೆ.'
                : 'Centered on your GPS location — drag to adjust.'
            );
          },
          async () => {
            const addrHit = addressQuery.trim()
              ? await geocodeAddressNominatim(`${addressQuery}, ${pincode || '581205'}, Shiggaon`)
              : null;
            setLocating(false);
            if (addrHit) {
              movePinTo(addrHit.lat, addrHit.lng, 16);
              setStatusHint(
                isKn
                  ? 'ನಮೂದಿಸಿದ ವಿಳಾಸದ ಹತ್ತಿರ ಪಿನ್ ಮಾಡಲಾಗಿದೆ.'
                  : 'Pinned near your entered address — drag to adjust.'
              );
            } else {
              setStatusHint(
                isKn
                  ? 'ಶಿಗ್ಗಾಂವ್ ಪಟ್ಟಣ ಕೇಂದ್ರದಲ್ಲಿದೆ — ನಿಮ್ಮ ಮನೆಗೆ ಪಿನ್ ಎಳೆಯಿರಿ.'
                  : 'Defaulted to Shiggaon center — tap or drag pin to your doorstep.'
              );
            }
          },
          { enableHighAccuracy: true, timeout: 4500, maximumAge: 60_000 }
        );
      } else if (addressQuery.trim()) {
        handleFindAddress();
      }
    }

    return () => {
      if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Intentionally initialize once per modal open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-map-modal-title"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/55 p-2.5 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <MapPin className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 id="delivery-map-modal-title" className="truncate text-sm font-extrabold text-slate-950">
                {isKn ? 'ಡೆಲಿವರಿ ಸ್ಥಳವನ್ನು ಪಿನ್ ಮಾಡಿ' : 'Pin Exact Delivery Location'}
              </h3>
              <p className="truncate text-[11px] text-slate-500">
                {isKn
                  ? 'ನಕ್ಷೆಯ ಮೇಲೆ ಟ್ಯಾಪ್ ಮಾಡಿ ಅಥವಾ ಪಿನ್ ಅನ್ನು ಎಳೆಯಿರಿ'
                  : 'Tap map or drag pin to your gate / doorstep'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map picker"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto p-4 sm:p-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={locating}
              onClick={() => requestCurrentGps(false)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1E3A8A]/8 px-3 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A]/15 disabled:opacity-50"
            >
              {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5" />}
              <span>{isKn ? 'ನನ್ನ GPS ಬಳಸಿ' : 'Use My GPS'}</span>
            </button>
            {addressQuery.trim().length > 0 && (
              <button
                type="button"
                disabled={locating}
                onClick={handleFindAddress}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                <span>{isKn ? 'ವಿಳಾಸ ಹುಡುಕಿ' : 'Center on Address'}</span>
              </button>
            )}
          </div>

          {statusHint && (
            <p className="rounded-xl bg-blue-50/80 px-3 py-2 text-[11px] font-semibold text-[#1E3A8A]">
              {statusHint}
            </p>
          )}

          {tileError && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
              {isKn
                ? 'ನಕ್ಷೆ ಟೈಲ್ಸ್ ಲೋಡ್ ಆಗಲಿಲ್ಲ — ನಿಮ್ಮ ಪಠ್ಯ ವಿಳಾಸದಿಂದಲೇ ಆರ್ಡರ್ ತಲುಪಿಸಲಾಗುತ್ತದೆ.'
                : 'Map tiles could not load cleanly on this network. Your text address will still work normally.'}
            </p>
          )}

          <div
            ref={mapContainerRef}
            className="h-64 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 sm:h-72"
          />

          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-800">
              <Navigation className="h-3 w-3 text-[#10B981]" />
              {formatCoordinates(coords)}
            </span>
            <span>© OpenStreetMap</span>
          </div>

          <div>
            <label htmlFor="pin-landmark-note" className="mb-1 block text-[11px] font-bold text-slate-700">
              {isKn ? 'ಹತ್ತಿರದ ಗುರುತು / ಗೇಟ್ ಟಿಪ್ಪಣಿ (ಐಚ್ಛಿಕ)' : 'Drop-off / Landmark Note (Optional)'}
            </label>
            <input
              id="pin-landmark-note"
              type="text"
              maxLength={160}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={
                isKn
                  ? 'ಉದಾ: ನೀಲಿ ಗೇಟ್, ದೇವಸ್ಥಾನದ ಎದುರು'
                  : 'e.g. Blue gate opposite temple, 2nd floor'
              }
              className="hd-field w-full px-3 text-xs sm:text-sm"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            {isKn ? 'ರದ್ದು' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                lat: coords.lat,
                lng: coords.lng,
                ...(label.trim() ? { label: label.trim() } : {}),
              });
              onClose();
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 text-xs font-extrabold text-[#F59E0B] shadow-xs hover:bg-[#14295F]"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>{isKn ? 'ಈ ಸ್ಥಳ ದೃಢೀಕರಿಸಿ' : 'Confirm Map Pin'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
