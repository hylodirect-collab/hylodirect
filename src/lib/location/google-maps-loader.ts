'use client';

export interface GoogleLatLngLiteral {
  lat: number;
  lng: number;
}

export interface GoogleAddressComponent {
  long_name: string;
  short_name: string;
  types: string[];
}

export interface GoogleGeocoderResult {
  formatted_address?: string;
  address_components?: GoogleAddressComponent[];
  geometry?: {
    location?: {
      lat: () => number;
      lng: () => number;
    };
  };
}

export interface GoogleAutocompletePrediction {
  place_id: string;
  description: string;
  structured_formatting?: {
    main_text?: string;
    secondary_text?: string;
  };
}

export interface GoogleMapInstance {
  getCenter: () => { lat: () => number; lng: () => number } | undefined;
  setCenter: (pos: GoogleLatLngLiteral) => void;
  setZoom: (zoom: number) => void;
  getZoom: () => number | undefined;
  setMapTypeId: (type: 'roadmap' | 'satellite' | 'hybrid') => void;
  panTo: (pos: GoogleLatLngLiteral) => void;
  addListener: (event: string, handler: () => void) => { remove: () => void };
}

export interface GoogleMapsNamespace {
  maps: {
    Map: new (el: HTMLElement, options: Record<string, unknown>) => GoogleMapInstance;
    Geocoder: new () => {
      geocode: (
        request: Record<string, unknown>,
        callback: (results: GoogleGeocoderResult[] | null, status: string) => void
      ) => void;
    };
    event?: {
      trigger: (instance: unknown, eventName: string) => void;
      clearInstanceListeners?: (instance: unknown) => void;
    };
    places?: {
      AutocompleteService: new () => {
        getPlacePredictions: (
          request: Record<string, unknown>,
          callback: (predictions: GoogleAutocompletePrediction[] | null, status: string) => void
        ) => void;
      };
      AutocompleteSessionToken?: new () => unknown;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleMapsNamespace;
    __hyloGoogleMapsPromise?: Promise<GoogleMapsNamespace>;
  }
}

export function getGoogleMapsBrowserKey(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();
}

export function loadGoogleMapsScript(apiKey?: string): Promise<GoogleMapsNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Maps can only load in a browser environment.'));
  }

  const key = (apiKey || getGoogleMapsBrowserKey()).trim();
  if (!key) {
    return Promise.reject(new Error('MISSING_GOOGLE_MAPS_KEY'));
  }

  if (window.google?.maps?.Map) {
    return Promise.resolve(window.google);
  }

  if (window.__hyloGoogleMapsPromise) {
    return window.__hyloGoogleMapsPromise;
  }

  const promise = new Promise<GoogleMapsNamespace>((resolve, reject) => {
    const existing = document.getElementById('hylo-google-maps-js') as HTMLScriptElement | null;
    if (existing && window.google?.maps?.Map) {
      resolve(window.google);
      return;
    }

    const script = existing || document.createElement('script');
    script.id = 'hylo-google-maps-js';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      key
    )}&libraries=places&region=IN&language=en`;

    const cleanup = () => {
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };

    const onLoad = () => {
      cleanup();
      if (window.google?.maps?.Map) {
        resolve(window.google);
      } else {
        window.__hyloGoogleMapsPromise = undefined;
        reject(new Error('GOOGLE_MAPS_INIT_FAILED'));
      }
    };

    const onError = () => {
      cleanup();
      window.__hyloGoogleMapsPromise = undefined;
      reject(new Error('GOOGLE_MAPS_LOAD_ERROR'));
    };

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    if (!existing) {
      document.head.appendChild(script);
    }
  });

  window.__hyloGoogleMapsPromise = promise;
  return promise;
}
