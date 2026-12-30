import 'server-only';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { resolveProductImage } from '@/lib/media/product-images';

export const STUDIO_CANVAS_SIZE = 1000;
// Pixel buffer neutral studio off-white (#F7F7F5) — server-side sharp only.
export const STUDIO_BG_RGBA = { r: 247, g: 247, b: 245, alpha: 1 } as const;

export const STUDIO_LABEL_LOCK_PROMPT = [
  'Edit this product photograph into a clean Indian local-store e-commerce studio packshot.',
  'STRICT PRESERVATION: Keep 100% of the original packaging, brand logo, printed English and Kannada text, exact spelling, colors, cap/pouch shape, and net weight completely unchanged.',
  'Do NOT invent, alter, translate, blur, or regenerate any text, FSSAI info, or barcode.',
  'Remove hands, fingers, glare, harsh reflections, background clutter, shadows, and table surfaces.',
  'Straighten the product upright and center it occupying ~75% of a 1:1 square frame on a seamless soft neutral studio off-white background.',
  'Apply soft diffused commercial studio lighting and a subtle, realistic grounded contact shadow directly beneath the product base.',
].join(' ');

export type ImageQualityFlag =
  | 'too_small'
  | 'too_dark'
  | 'blurry'
  | 'suspected_watermark';

export interface ImageQualityReport {
  ok: boolean;
  score: number;
  flags: ImageQualityFlag[];
  metrics: {
    width: number;
    height: number;
    brightness: number;
    sharpness: number;
  };
}

/**
 * Lightweight local sharp pre-check run BEFORE calling AI so bad photos
 * never burn monthly store AI quota.
 */
export async function analyzeImageQuality(buffer: Buffer): Promise<ImageQualityReport> {
  const image = sharp(buffer).rotate();
  const [meta, stats] = await Promise.all([image.metadata(), image.stats()]);

  const width = meta.width || 0;
  const height = meta.height || 0;
  const brightness = Math.round(stats.channels[0]?.mean ?? 128);

  // Measure edge energy (Laplacian variance) on a normalized 160x160 greyscale frame
  const sampleSize = 160;
  const grey = await sharp(buffer)
    .rotate()
    .resize(sampleSize, sampleSize, { fit: 'inside' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = grey.info.width;
  const h = grey.info.height;
  const pixels = grey.data;

  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  let cornerBrightCount = 0;
  let cornerTotal = 0;
  let cornerEdgeHits = 0;

  const cornerH = Math.max(8, Math.floor(h * 0.16));
  const cornerW = Math.max(8, Math.floor(w * 0.25));

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const center = pixels[idx];
      const lap =
        4 * center -
        pixels[idx - 1] -
        pixels[idx + 1] -
        pixels[idx - w] -
        pixels[idx + w];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;

      const inBottomCorner =
        y >= h - cornerH && (x < cornerW || x >= w - cornerW);
      if (inBottomCorner) {
        cornerTotal++;
        if (center > 225) cornerBrightCount++;
        if (Math.abs(lap) > 48) cornerEdgeHits++;
      }
    }
  }

  const meanLap = count > 0 ? lapSum / count : 0;
  const lapVariance = count > 0 ? lapSqSum / count - meanLap * meanLap : 0;
  const sharpness = Math.round(Math.sqrt(Math.max(0, lapVariance)));

  const cornerEdgeDensity = cornerTotal > 0 ? cornerEdgeHits / cornerTotal : 0;
  const cornerBrightRatio = cornerTotal > 0 ? cornerBrightCount / cornerTotal : 0;

  const flags: ImageQualityFlag[] = [];
  let score = 100;

  if (width < 320 || height < 320) {
    flags.push('too_small');
    score -= 35;
  }
  if (brightness < 62) {
    flags.push('too_dark');
    score -= 30;
  } else if (brightness < 82) {
    score -= 10;
  }
  if (sharpness < 14) {
    flags.push('blurry');
    score -= 30;
  } else if (sharpness < 20) {
    score -= 10;
  }
  // Heuristic: crisp bright micro-edges localized in bottom corners often indicate stock/app watermarks
  if (cornerEdgeDensity > 0.24 && cornerBrightRatio > 0.22 && sharpness >= 18) {
    flags.push('suspected_watermark');
    score -= 20;
  }

  return {
    ok: flags.length === 0,
    score: Math.max(0, Math.min(100, Math.round(score))),
    flags,
    metrics: {
      width,
      height,
      brightness,
      sharpness,
    },
  };
}

/**
 * Normalizes any AI-generated buffer into an exact 1000x1000 neutral-studio WebP.
 */
export async function normalizeToStudioWebp(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .rotate()
    .resize(STUDIO_CANVAS_SIZE, STUDIO_CANVAS_SIZE, {
      fit: 'contain',
      background: STUDIO_BG_RGBA,
    })
    .webp({ quality: 86, effort: 4 })
    .toBuffer();
}

/**
 * Pure local sharp Normal Studio fallback (zero AI cost, zero API key required,
 * never alters product label text). Frames product onto 1000x1000 neutral studio canvas
 * with balanced lighting and a subtle grounded contact shadow.
 */
export async function renderLocalStudioPackshot(buffer: Buffer): Promise<Buffer> {
  let base = sharp(buffer).rotate().normalize();
  // Safe margin trim for cluttered plain edges; fail soft if trim fails
  try {
    const trimmed = await sharp(buffer)
      .rotate()
      .trim({ threshold: 16 })
      .toBuffer();
    const meta = await sharp(trimmed).metadata();
    if (meta.width && meta.height && meta.width >= 120 && meta.height >= 120) {
      base = sharp(trimmed).normalize();
    }
  } catch {
    base = sharp(buffer).rotate().normalize();
  }

  const productLayer = await base
    .modulate({ brightness: 1.04, saturation: 1.05 })
    .sharpen({ sigma: 0.75 })
    .resize(820, 820, { fit: 'inside', withoutEnlargement: false })
    .toBuffer({ resolveWithObject: true });

  const prodW = productLayer.info.width;
  const prodH = productLayer.info.height;
  const left = Math.round((STUDIO_CANVAS_SIZE - prodW) / 2);
  const top = Math.round((STUDIO_CANVAS_SIZE - prodH) / 2) - 10;

  const shadowWidth = Math.min(720, Math.max(220, Math.round(prodW * 0.72)));
  const shadowTop = Math.min(STUDIO_CANVAS_SIZE - 56, top + prodH - 8);
  const shadowSvg = Buffer.from(
    `<svg width="${STUDIO_CANVAS_SIZE}" height="${STUDIO_CANVAS_SIZE}" xmlns="http://www.w3.org/2000/svg">` +
      `<defs><radialGradient id="s" cx="50%" cy="50%" r="50%">` +
      `<stop offset="0%" stop-color="rgb(15,23,42)" stop-opacity="0.16"/>` +
      `<stop offset="100%" stop-color="rgb(15,23,42)" stop-opacity="0"/>` +
      `</radialGradient></defs>` +
      `<ellipse cx="${STUDIO_CANVAS_SIZE / 2}" cy="${shadowTop + 14}" rx="${Math.round(shadowWidth / 2)}" ry="18" fill="url(#s)"/>` +
      `</svg>`
  );

  return sharp({
    create: {
      width: STUDIO_CANVAS_SIZE,
      height: STUDIO_CANVAS_SIZE,
      channels: 4,
      background: STUDIO_BG_RGBA,
    },
  })
    .composite([
      { input: shadowSvg, left: 0, top: 0 },
      { input: productLayer.data, left: Math.max(0, left), top: Math.max(0, top) },
    ])
    .webp({ quality: 86, effort: 4 })
    .toBuffer();
}

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export function resolveCloudinaryCredentials(): CloudinaryCredentials | null {
  const cloudinaryUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (cloudinaryUrl.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(cloudinaryUrl);
      const apiKey = decodeURIComponent(parsed.username || '').trim();
      const apiSecret = decodeURIComponent(parsed.password || '').trim();
      const cloudName = (parsed.hostname || '').trim();
      if (cloudName && apiKey && apiSecret) return { cloudName, apiKey, apiSecret };
    } catch {
      // fall through
    }
  }
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (cloudName && apiKey && apiSecret) return { cloudName, apiKey, apiSecret };
  return null;
}

function signCloudinaryParams(params: Record<string, string>, apiSecret: string): string {
  const canonical = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

export async function uploadStudioWebpToCloudinary(
  buffer: Buffer,
  storeId: string,
  storeItemId: string,
  tag: 'ai' | 'local'
): Promise<string> {
  const creds = resolveCloudinaryCredentials();
  if (!creds) {
    throw new Error('MEDIA_STORAGE_NOT_CONFIGURED');
  }
  const safeStore = storeId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const safeItem = storeItemId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const folder = `hylodirect/studio-polished/${safeStore}/${safeItem}`;
  const publicId = `${tag}_${Date.now()}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const paramsToSign: Record<string, string> = {
    folder,
    format: 'webp',
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinaryParams(paramsToSign, creds.apiSecret);

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buffer)], { type: 'image/webp' }), `${publicId}.webp`);
  form.append('api_key', creds.apiKey);
  form.append('timestamp', timestamp);
  form.append('folder', folder);
  form.append('public_id', publicId);
  form.append('format', 'webp');
  form.append('signature', signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`,
    { method: 'POST', body: form, signal: AbortSignal.timeout(15000) }
  );
  if (!res.ok) {
    throw new Error(`Cloudinary upload failed (HTTP ${res.status})`);
  }
  const uploaded = (await res.json()) as { secure_url?: string };
  if (!uploaded.secure_url) {
    throw new Error('Cloudinary did not return secure_url.');
  }
  return resolveProductImage(uploaded.secure_url, 'detail');
}
