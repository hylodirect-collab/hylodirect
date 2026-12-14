import { StorePlaceMetadata } from '@/types/catalog';

export interface PlacePrefillInput {
  addressLine: string;
  landmark?: string;
  openingHours?: string;
  googleMapsUrl?: string;
}

/**
 * Abstraction layer for store location metadata.
 * Phase 1 (Pilot): Zero-cost manual entry with optional Google Maps share URL parsing.
 * Phase 2 (Post-Pilot): Swap implementation with Google Places Autocomplete + Field Mask.
 */
export function buildStorePlaceMetadata(input: PlacePrefillInput): StorePlaceMetadata {
  const cleanUrl = input.googleMapsUrl?.trim() || null;
  let parsedLocation: { lat: number; lng: number } | null = null;

  // Extract @lat,lng if the store owner pastes a Google Maps link
  if (cleanUrl) {
    const coordsMatch = cleanUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (coordsMatch) {
      parsedLocation = {
        lat: Number(coordsMatch[1]),
        lng: Number(coordsMatch[2]),
      };
    }
  }

  return {
    addressLine: input.addressLine.trim(),
    landmark: input.landmark?.trim() || '',
    googlePlaceId: null,
    googleMapsUrl: cleanUrl,
    location: parsedLocation,
    openingHours: input.openingHours?.trim() || '08:00 AM - 09:00 PM',
  };
}