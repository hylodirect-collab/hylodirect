'use client';

import { apiFetch } from '@/lib/api/client';
import { TOWN_HUB_MAX_IMAGE_BYTES, type TownListingImage } from '@/lib/town-hub/types';

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}

function canvasToWebpBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/webp', quality);
  });
}

/**
 * Compresses a selected photo client-side to WebP <= 150 KB before upload.
 */
export async function compressToTownHubWebp(
  file: File,
  maxBytes = TOWN_HUB_MAX_IMAGE_BYTES
): Promise<File> {
  const img = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas compression unavailable.');

  const dimensionSteps = [1080, 900, 720, 600];
  const qualitySteps = [0.8, 0.68, 0.56, 0.44, 0.34];

  let bestBlob: Blob | null = null;
  for (const maxDim of dimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    canvas.width = Math.max(120, Math.round(img.width * scale));
    canvas.height = Math.max(120, Math.round(img.height * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const q of qualitySteps) {
      const blob = await canvasToWebpBlob(canvas, q);
      if (!blob) continue;
      bestBlob = blob;
      if (blob.size <= maxBytes) {
        return new File([blob], `town-hub-${Date.now()}.webp`, {
          type: 'image/webp',
        });
      }
    }
  }

  if (bestBlob) {
    return new File([bestBlob], `town-hub-${Date.now()}.webp`, {
      type: 'image/webp',
    });
  }
  throw new Error('Could not compress image.');
}

export type TownHubUploadFolder =
  | 'hylodirect/town-hub/rent'
  | 'hylodirect/town-hub/jobs'
  | 'hylodirect/town-hub/buy-sell'
  | 'hylodirect/town-hub/events'
  | 'hylodirect/town-hub/alerts'
  | 'hylodirect/town-hub/flash-deals'
  | 'hylodirect/town-hub/updates'
  | 'hylodirect/town-hub/halls'
  | 'hylodirect/fitness/gyms';

export async function uploadTownHubPhoto(
  file: File,
  folder: TownHubUploadFolder,
  alt: string
): Promise<TownListingImage> {
  const compressed = await compressToTownHubWebp(file);
  const formData = new FormData();
  formData.append('file', compressed);
  formData.append('preset', 'product');
  formData.append('folder', folder);

  const res = await apiFetch('/api/v1/media/upload', {
    method: 'POST',
    body: formData,
  });
  const json = (await res.json()) as {
    url?: string;
    assetId?: string;
    error?: string;
  };
  if (!res.ok || !json.url) {
    throw new Error(json.error || 'Upload failed.');
  }
  return {
    src: json.url,
    alt: alt.trim().slice(0, 140) || 'Listing photo',
    ...(json.assetId ? { publicId: json.assetId } : {}),
  };
}
