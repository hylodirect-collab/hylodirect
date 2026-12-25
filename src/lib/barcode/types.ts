export function normalizeBarcode(rawCode: string): string {
  return String(rawCode || '').replace(/\D/g, '').trim();
}

export interface MasterBarcodeMatch {
  source: 'master';
  barcode: string;
  masterItem: {
    id: string;
    nameEn: string;
    nameKn: string;
    brand: string;
    unit: string;
    categoryId: string;
    imageUrl: string;
    mrp: number;
    suggestedSellingPrice: number;
  };
}

export interface OpenApiBarcodeDraft {
  source: 'open_api';
  barcode: string;
  provider: 'openfoodfacts' | 'openbeautyfacts';
  draft: {
    name: string;
    brand: string;
    quantity: string;
    thumbnailUrl: string;
  };
}

export interface BarcodeNotFoundResult {
  source: 'not_found';
  barcode: string;
}

export type BarcodeLookupResult =
  | MasterBarcodeMatch
  | OpenApiBarcodeDraft
  | BarcodeNotFoundResult;
