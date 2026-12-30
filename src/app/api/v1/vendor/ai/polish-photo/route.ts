import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { generateStudioImageEdit, getPublicAiProviderStatus } from '@/lib/ai/provider';
import {
  getStoreAiQuotaSummary,
  recordStoreAiQuotaSuccess,
} from '@/lib/ai/quotas.server';
import {
  analyzeImageQuality,
  normalizeToStudioWebp,
  renderLocalStudioPackshot,
  resolveCloudinaryCredentials,
  STUDIO_LABEL_LOCK_PROMPT,
  uploadStudioWebpToCloudinary,
} from '@/lib/media/studio-polish.server';
import {
  getConfiguredCloudinaryCloudName,
  isTrustedCloudinaryUrl,
} from '@/lib/payments/upi';
import { logServerEvent } from '@/lib/observability/logger.server';
import type { StorePlanLike } from '@/lib/plans/entitlements';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

type PolishModeRequested = 'auto' | 'ai' | 'local';
type FallbackReason =
  | 'ai_unavailable'
  | 'quota_reached'
  | 'upstream_error'
  | 'timeout'
  | 'invalid_output'
  | null;

async function readSafeLocalAsset(relativePath: string): Promise<{ buffer: Buffer; mime: string } | null> {
  const clean = relativePath.split('?')[0].trim();
  if (!clean.startsWith('/assets/') || clean.includes('..') || clean.includes('\\')) {
    return null;
  }
  const publicRoot = path.resolve(process.cwd(), 'public');
  const fullPath = path.resolve(publicRoot, clean.replace(/^\/+/, ''));
  if (!fullPath.startsWith(publicRoot + path.sep)) return null;
  try {
    const buffer = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
    return { buffer, mime };
  } catch {
    return null;
  }
}

async function loadSourceImage(
  req: NextRequest
): Promise<{
  storeItemId: string;
  mode: PolishModeRequested;
  ignoreWarnings: boolean;
  sourceBuffer: Buffer;
  sourceMime: string;
  beforeUrl: string;
}> {
  const contentType = req.headers.get('content-type') || '';

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const storeItemId = String(form.get('storeItemId') || '').trim();
    const modeRaw = String(form.get('mode') || 'auto').trim().toLowerCase();
    const mode: PolishModeRequested =
      modeRaw === 'local' ? 'local' : modeRaw === 'ai' ? 'ai' : 'auto';
    const ignoreWarnings = String(form.get('ignoreWarnings') || '') === '1';
    const file = form.get('file');
    if (!(file instanceof File)) {
      throw new ApiAuthenticationError('Please select an image file.', 400, 'FILE_REQUIRED');
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      throw new ApiAuthenticationError(
        'Image must be smaller than 8 MB.',
        400,
        'FILE_TOO_LARGE'
      );
    }
    const sourceBuffer = Buffer.from(await file.arrayBuffer());
    const sourceMime = (file.type || 'image/webp').split(';')[0].trim() || 'image/webp';
    return {
      storeItemId,
      mode,
      ignoreWarnings,
      sourceBuffer,
      sourceMime,
      beforeUrl: '',
    };
  }

  const body = (await req.json()) as {
    storeItemId?: unknown;
    sourceUrl?: unknown;
    mode?: unknown;
    ignoreWarnings?: unknown;
  };
  const storeItemId = typeof body.storeItemId === 'string' ? body.storeItemId.trim() : '';
  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
  const modeRaw = typeof body.mode === 'string' ? body.mode.trim().toLowerCase() : 'auto';
  const mode: PolishModeRequested =
    modeRaw === 'local' ? 'local' : modeRaw === 'ai' ? 'ai' : 'auto';
  const ignoreWarnings = Boolean(body.ignoreWarnings);

  if (!sourceUrl) {
    throw new ApiAuthenticationError(
      'Provide a product image file or existing image URL.',
      400,
      'SOURCE_REQUIRED'
    );
  }

  if (sourceUrl.startsWith('/assets/')) {
    const local = await readSafeLocalAsset(sourceUrl);
    if (!local) {
      throw new ApiAuthenticationError(
        'Could not read the existing product image.',
        404,
        'SOURCE_NOT_FOUND'
      );
    }
    return {
      storeItemId,
      mode,
      ignoreWarnings,
      sourceBuffer: local.buffer,
      sourceMime: local.mime,
      beforeUrl: sourceUrl,
    };
  }

  if (!isTrustedCloudinaryUrl(sourceUrl, getConfiguredCloudinaryCloudName())) {
    throw new ApiAuthenticationError(
      'Only trusted HyloDirect Cloudinary or catalog image URLs can be polished.',
      400,
      'UNTRUSTED_SOURCE_URL'
    );
  }

  const srcRes = await fetch(sourceUrl, { signal: AbortSignal.timeout(10000) });
  if (!srcRes.ok) {
    throw new ApiAuthenticationError(
      'Could not download product image for studio polish.',
      502,
      'SOURCE_FETCH_FAILED'
    );
  }
  const sourceBuffer = Buffer.from(await srcRes.arrayBuffer());
  if (sourceBuffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new ApiAuthenticationError('Image is too large to process.', 400, 'FILE_TOO_LARGE');
  }
  const sourceMime = (srcRes.headers.get('content-type') || 'image/webp').split(';')[0].trim();

  return {
    storeItemId,
    mode,
    ignoreWarnings,
    sourceBuffer,
    sourceMime,
    beforeUrl: sourceUrl,
  };
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    if (!resolveCloudinaryCredentials()) {
      return NextResponse.json(
        {
          error: 'Media storage is not configured on the server.',
          code: 'MEDIA_STORAGE_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }
    const storeData = (storeSnap.data() || {}) as StorePlanLike;

    const input = await loadSourceImage(req);
    if (!input.storeItemId || input.storeItemId.includes('/')) {
      return NextResponse.json({ error: 'A valid storeItemId is required.' }, { status: 400 });
    }

    const itemSnap = await adminDb.collection('store_items').doc(input.storeItemId).get();
    if (!itemSnap.exists || itemSnap.get('storeId') !== storeSnap.id) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }

    const quality = await analyzeImageQuality(input.sourceBuffer).catch(() => null);
    if (!quality) {
      return NextResponse.json(
        { error: 'Could not decode image. Please select a valid JPG, PNG, or WebP photo.' },
        { status: 400 }
      );
    }

    let quota = await getStoreAiQuotaSummary(storeSnap.id, storeData);
    const provider = getPublicAiProviderStatus();

    // Local pre-check warning BEFORE calling AI so blurry/dark/watermarked photos do not burn quota
    if (!quality.ok && !input.ignoreWarnings) {
      return NextResponse.json({
        stage: 'precheck_warning',
        quality,
        quota,
        provider,
        modeUsed: 'none',
      });
    }

    let modeUsed: 'ai' | 'local' = 'local';
    let fallbackReason: FallbackReason = null;
    let outputBuffer: Buffer;

    if (input.mode === 'local') {
      outputBuffer = await renderLocalStudioPackshot(input.sourceBuffer);
      modeUsed = 'local';
    } else if (quota.photoPolish.exceeded) {
      outputBuffer = await renderLocalStudioPackshot(input.sourceBuffer);
      modeUsed = 'local';
      fallbackReason = 'quota_reached';
    } else if (!provider.imageConfigured) {
      outputBuffer = await renderLocalStudioPackshot(input.sourceBuffer);
      modeUsed = 'local';
      fallbackReason = 'ai_unavailable';
    } else {
      const aiRes = await generateStudioImageEdit({
        sourceBuffer: input.sourceBuffer,
        sourceMime: input.sourceMime,
        prompt: STUDIO_LABEL_LOCK_PROMPT,
        timeoutMs: 30000,
      });

      if (aiRes.ok) {
        outputBuffer = await normalizeToStudioWebp(aiRes.data);
        modeUsed = 'ai';
        // Increment monthly quota atomically strictly AFTER successful AI generation
        quota = await recordStoreAiQuotaSuccess(
          storeSnap.id,
          storeData,
          'photoPolish',
          identity.uid
        );
      } else {
        logServerEvent('warn', 'ai_studio_polish_fallback_local', {
          provider: aiRes.provider,
          reason: aiRes.reason,
        });
        outputBuffer = await renderLocalStudioPackshot(input.sourceBuffer);
        modeUsed = 'local';
        fallbackReason =
          aiRes.reason === 'aiUnavailable'
            ? 'ai_unavailable'
            : aiRes.reason === 'timeout'
              ? 'timeout'
              : aiRes.reason === 'invalidOutput'
                ? 'invalid_output'
                : 'upstream_error';
      }
    }

    const previewUrl = await uploadStudioWebpToCloudinary(
      outputBuffer,
      storeSnap.id,
      input.storeItemId,
      modeUsed
    );

    const existingUrl =
      input.beforeUrl ||
      (typeof itemSnap.get('imageUrl') === 'string' ? (itemSnap.get('imageUrl') as string) : '');

    return NextResponse.json({
      stage: 'ready',
      previewUrl,
      beforeUrl: existingUrl,
      modeUsed,
      fallbackReason,
      quality,
      quota,
      provider,
      dimensions: { width: 1000, height: 1000 },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    logServerEvent('error', 'studio_photo_polish_error', { error });
    return NextResponse.json(
      { error: 'Studio photo polish failed. Please try again.' },
      { status: 500 }
    );
  }
}
