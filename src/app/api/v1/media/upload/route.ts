import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { ApiAuthenticationError, requireAnyRole, requireApiIdentity } from '@/lib/api/auth';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import { logServerEvent } from '@/lib/observability/logger.server';

export const runtime = 'nodejs';

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function resolveCloudinaryCredentials(): CloudinaryCredentials | null {
  const cloudinaryUrl = (process.env.CLOUDINARY_URL || '').trim();
  if (cloudinaryUrl.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(cloudinaryUrl);
      const apiKey = decodeURIComponent(parsed.username || '').trim();
      const apiSecret = decodeURIComponent(parsed.password || '').trim();
      const cloudName = (parsed.hostname || '').trim();
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    } catch {
      // fall through to explicit env variables
    }
  }

  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (cloudName && apiKey && apiSecret) {
    return { cloudName, apiKey, apiSecret };
  }
  return null;
}

function signCloudinaryParams(params: Record<string, string>, apiSecret: string): string {
  const canonical = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

function buildThumbnailTransformUrl(secureUrl: string): string {
  const marker = '/image/upload/';
  if (!secureUrl.includes(marker)) return secureUrl;
  return secureUrl.replace(marker, `${marker}w_240,c_limit,f_auto,q_auto/`);
}

function sanitizeFolder(raw: FormDataEntryValue | null, preset: string): string {
  const fallback =
    preset === 'banner'
      ? 'hylodirect/banners'
      : preset === 'category'
        ? 'hylodirect/categories'
        : 'hylodirect/products';
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!/^hylodirect\/[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/i.test(trimmed) || trimmed.length > 160 || trimmed.includes('..')) {
    return fallback;
  }
  return trimmed;
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);

    const creds = resolveCloudinaryCredentials();
    if (!creds) {
      return NextResponse.json(
        {
          error: 'Media storage is not configured. Configure CLOUDINARY_* server environment variables.',
          code: 'MEDIA_STORAGE_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const settings = await getPlatformSettings();
    const formData = await req.formData();
    const presetRaw = formData.get('preset');
    const preset =
      typeof presetRaw === 'string' && (presetRaw === 'banner' || presetRaw === 'category')
        ? presetRaw
        : 'product';
    const folder = sanitizeFolder(formData.get('folder'), preset);
    const isTownHubUserFolder =
      folder === 'hylodirect/town-hub/rent' ||
      folder === 'hylodirect/town-hub/jobs' ||
      folder === 'hylodirect/town-hub/buy-sell' ||
      folder === 'hylodirect/town-hub/events' ||
      folder === 'hylodirect/town-hub/alerts' ||
      folder === 'hylodirect/town-hub/halls' ||
      folder === 'hylodirect/fitness/gyms';
    const isTownHubUpdates = folder === 'hylodirect/town-hub/updates';
    const isTownHubDeals = folder === 'hylodirect/town-hub/flash-deals';
    if (isTownHubUpdates) {
      requireAnyRole(identity, ['admin']);
    } else if (isTownHubDeals) {
      requireAnyRole(identity, ['vendor', 'admin']);
    } else if (folder !== 'hylodirect/store-qr' && !isTownHubUserFolder) {
      requireAnyRole(identity, ['vendor', 'admin']);
    }
    if (folder.startsWith('hylodirect/seller-submissions/')) {
      const segments = folder.split('/');
      const targetStoreId = segments[2] || '';
      const roles = Array.isArray(identity.roles) ? identity.roles : [identity.role];
      const isAdminUser = roles.includes('admin');
      if (!targetStoreId || (!isAdminUser && targetStoreId !== identity.uid)) {
        return NextResponse.json(
          { error: 'You can only upload image submissions for your own store.', code: 'FORBIDDEN' },
          { status: 403 }
        );
      }
    }
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Please choose an image file to upload.' }, { status: 400 });
    }

    const maxBytes = settings.maxImageSizeMb * 1024 * 1024;
    if (file.size <= 0 || file.size > maxBytes) {
      return NextResponse.json(
        { error: `Image must be smaller than ${settings.maxImageSizeMb} MB.` },
        { status: 400 }
      );
    }

    if (
      file.type &&
      !settings.allowedImageMimeTypes.includes(file.type.toLowerCase()) &&
      !file.type.startsWith('image/')
    ) {
      return NextResponse.json(
        { error: `Unsupported image format. Allowed: ${settings.allowedImageMimeTypes.join(', ')}` },
        { status: 400 }
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const meta = await sharp(rawBuffer).metadata().catch(() => null);
    if (!meta || !meta.width || !meta.height) {
      return NextResponse.json({ error: 'Could not read image dimensions. Choose a valid photo.' }, { status: 400 });
    }
    if (meta.width < 100 || meta.height < 100) {
      return NextResponse.json(
        { error: 'Image is too small. Minimum recommended size is 100x100 pixels.' },
        { status: 400 }
      );
    }

    const detailBuffer =
      preset === 'banner'
        ? await sharp(rawBuffer)
            .rotate()
            .resize(1280, 512, { fit: 'cover', withoutEnlargement: true })
            .webp({ quality: 84, effort: 4 })
            .toBuffer()
        : await sharp(rawBuffer)
            .rotate()
            .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82, effort: 4 })
            .toBuffer();

    const detailMeta = await sharp(detailBuffer).metadata();
    const assetId = createHash('sha256').update(detailBuffer).digest('hex').slice(0, 28);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const paramsToSign: Record<string, string> = {
      folder,
      public_id: assetId,
      timestamp,
    };
    const signature = signCloudinaryParams(paramsToSign, creds.apiSecret);

    const uploadBody = new FormData();
    uploadBody.append('file', new Blob([new Uint8Array(detailBuffer)], { type: 'image/webp' }), `${assetId}.webp`);
    uploadBody.append('api_key', creds.apiKey);
    uploadBody.append('timestamp', timestamp);
    uploadBody.append('folder', folder);
    uploadBody.append('public_id', assetId);
    uploadBody.append('signature', signature);

    const upstream = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`,
      {
        method: 'POST',
        body: uploadBody,
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!upstream.ok) {
      console.error('[media/upload] Cloudinary signed upload failed:', upstream.status);
      return NextResponse.json(
        { error: 'Cloud media upload failed. Please try again.', code: 'MEDIA_UPLOAD_FAILED' },
        { status: 502 }
      );
    }

    const uploaded = (await upstream.json()) as {
      secure_url?: string;
      public_id?: string;
      width?: number;
      height?: number;
    };
    const secureUrl = typeof uploaded.secure_url === 'string' ? uploaded.secure_url : '';
    if (!secureUrl) {
      return NextResponse.json(
        { error: 'Cloud media upload did not return an image URL.', code: 'MEDIA_UPLOAD_FAILED' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      assetId: uploaded.public_id || `${folder}/${assetId}`,
      url: secureUrl,
      thumbnailUrl: buildThumbnailTransformUrl(secureUrl),
      width: uploaded.width || detailMeta.width || meta.width,
      height: uploaded.height || detailMeta.height || meta.height,
      sizeBytes: detailBuffer.byteLength,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      logServerEvent('error', 'media_upload_timeout', { error });
      return NextResponse.json(
        { error: 'Image upload timed out. Please try again.', code: 'UPSTREAM_TIMEOUT' },
        { status: 504 }
      );
    }
    logServerEvent('error', 'media_upload_error', { error });
    return NextResponse.json({ error: 'Image upload failed. Please try again.' }, { status: 500 });
  }
}
