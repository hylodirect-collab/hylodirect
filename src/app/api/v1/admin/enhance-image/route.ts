import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { getConfiguredCloudinaryCloudName, isTrustedCloudinaryUrl } from '@/lib/payments/upi';
import { resolveProductImage } from '@/lib/media/product-images';
import { logServerEvent } from '@/lib/observability/logger.server';

export const runtime = 'nodejs';
export const maxDuration = 60;

function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
}

const LOCKED_STUDIO_PROMPT = [
  'Edit this product photograph into a clean Indian grocery e-commerce studio shot.',
  'STRICT PRESERVATION: Keep 100% of the original packaging, brand logo, printed English and Kannada text, exact spelling, colors, cap/pouch shape, and net weight completely unchanged.',
  'Do NOT invent, alter, translate, blur, or regenerate any text or barcode.',
  'Remove hands, fingers, reflections, glare, background clutter, shadows, and table surfaces.',
  'Straighten the product upright and center it occupying ~75% of a 1:1 square frame on a seamless soft off-white background (#F7F7F5).',
  'Apply soft diffused commercial studio lighting and a subtle, realistic grounded contact shadow directly beneath the product base.',
].join(' ');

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

function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDailyLimit(): number {
  const raw = Number(process.env.AI_ENHANCE_DAILY_LIMIT || '25');
  if (!Number.isFinite(raw) || raw < 1) return 25;
  return Math.min(500, Math.floor(raw));
}

function extractBase64Image(payload: unknown): { data: string; mimeType: string } | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;

  const direct = obj.output_image as { data?: unknown; mime_type?: unknown } | undefined;
  if (direct && typeof direct.data === 'string' && direct.data.length > 0) {
    return {
      data: direct.data,
      mimeType: typeof direct.mime_type === 'string' ? direct.mime_type : 'image/png',
    };
  }

  // Fallback walk for Interactions API steps array
  const steps = Array.isArray(obj.steps) ? obj.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as Record<string, unknown> | undefined;
    const collections = [step?.outputs, step?.content];
    for (const col of collections) {
      if (!Array.isArray(col)) continue;
      for (let j = col.length - 1; j >= 0; j--) {
        const part = col[j] as Record<string, unknown> | undefined;
        if (part?.type === 'image' && typeof part.data === 'string' && part.data.length > 0) {
          return {
            data: part.data,
            mimeType: typeof part.mime_type === 'string' ? part.mime_type : 'image/png',
          };
        }
      }
    }
  }
  return null;
}

async function uploadEnhancedWebp(
  creds: CloudinaryCredentials,
  buffer: Buffer,
  storeItemId: string,
  slot: 'front' | 'detail'
): Promise<string> {
  const folder = `hylodirect/studio-enhanced/${storeItemId}`;
  const publicId = `${slot}_${Date.now()}`;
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

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    if (
      !permissions.canModerateProducts &&
      !permissions.canManageMasterCatalog &&
      !permissions.canApproveStores
    ) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) cannot run AI studio enhancement.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!geminiApiKey) {
      return NextResponse.json(
        {
          error:
            'AI Studio Shot is not configured (missing GEMINI_API_KEY). Use Normal Studio Shot (Free) instead.',
          code: 'AI_ENHANCE_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const cloudCreds = resolveCloudinaryCredentials();
    if (!cloudCreds) {
      return NextResponse.json(
        {
          error: 'Cloudinary storage credentials are not configured.',
          code: 'MEDIA_STORAGE_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      storeItemId?: unknown;
      slot?: unknown;
      sourceUrl?: unknown;
    };

    const storeItemId = typeof body.storeItemId === 'string' ? body.storeItemId.trim() : '';
    const slot = typeof body.slot === 'string' ? body.slot.trim().toLowerCase() : '';
    const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';

    if (!storeItemId || storeItemId.includes('/')) {
      return NextResponse.json({ error: 'Valid storeItemId is required.' }, { status: 400 });
    }
    if (slot === 'back') {
      return NextResponse.json(
        {
          error:
            'AI enhancement is disabled for Back / Label photos to keep ingredients, nutrition, and FSSAI text strictly unaltered.',
          code: 'BACK_SLOT_NOT_ALLOWED',
        },
        { status: 400 }
      );
    }
    if (slot !== 'front' && slot !== 'detail') {
      return NextResponse.json({ error: 'slot must be "front" or "detail".' }, { status: 400 });
    }
    if (!sourceUrl || !isTrustedCloudinaryUrl(sourceUrl, getConfiguredCloudinaryCloudName())) {
      return NextResponse.json(
        { error: 'sourceUrl must be a trusted HyloDirect Cloudinary image URL.' },
        { status: 400 }
      );
    }

    const dailyLimit = getDailyLimit();
    const dateKey = getTodayDateKey();
    const limitRef = adminDb.collection('system_limits').doc(`image_enhance_${dateKey}`);
    const nowIso = new Date().toISOString();

    const remainingToday = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(limitRef);
      const used = snap.exists ? Number(snap.get('count') || 0) : 0;
      if (used >= dailyLimit) {
        throw new ApiAuthenticationError(
          `Daily AI Studio Shot limit reached (${dailyLimit}/day). Use Normal Studio Shot (Free) or retry tomorrow.`,
          429,
          'AI_ENHANCE_DAILY_LIMIT_REACHED'
        );
      }
      const nextUsed = used + 1;
      tx.set(
        limitRef,
        {
          dateKey,
          count: nextUsed,
          dailyLimit,
          lastActorUid: identity.uid,
          updatedAt: nowIso,
        },
        { merge: true }
      );
      return Math.max(0, dailyLimit - nextUsed);
    });

    // Fetch submitted source image bytes
    const srcRes = await fetch(sourceUrl, { signal: AbortSignal.timeout(10000) });
    if (!srcRes.ok) {
      return NextResponse.json(
        { error: 'Could not download submitted source image for enhancement.' },
        { status: 502 }
      );
    }
    const srcBuffer = Buffer.from(await srcRes.arrayBuffer());
    const srcMime = (srcRes.headers.get('content-type') || 'image/webp').split(';')[0].trim();
    const srcBase64 = srcBuffer.toString('base64');

    const model = (process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-2.1').trim();
    const aiRes = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiApiKey,
      },
      body: JSON.stringify({
        model,
        input: [
          { type: 'image', mime_type: srcMime, data: srcBase64 },
          { type: 'text', text: LOCKED_STUDIO_PROMPT },
        ],
        response_modalities: ['image'],
        response_format: {
          type: 'image',
          aspect_ratio: '1:1',
          image_size: '1K',
        },
      }),
    });

    if (!aiRes.ok) {
      return NextResponse.json(
        {
          error: `AI studio enhancement failed (HTTP ${aiRes.status}). Try Normal Studio Shot (Free) instead.`,
          code: 'AI_ENHANCE_UPSTREAM_ERROR',
          remainingToday,
        },
        { status: 502 }
      );
    }

    const aiPayload = (await aiRes.json()) as unknown;
    const generated = extractBase64Image(aiPayload);
    if (!generated) {
      return NextResponse.json(
        {
          error: 'AI model did not return an edited image. Try Normal Studio Shot (Free) instead.',
          code: 'AI_ENHANCE_EMPTY_OUTPUT',
          remainingToday,
        },
        { status: 502 }
      );
    }

    const generatedBuffer = Buffer.from(generated.data, 'base64');
    const webpBuffer = await sharp(generatedBuffer)
      .resize(1000, 1000, { fit: 'contain', background: { r: 247, g: 247, b: 245, alpha: 1 } })
      .webp({ quality: 86, effort: 4 })
      .toBuffer();

    const enhancedUrl = await uploadEnhancedWebp(cloudCreds, webpBuffer, storeItemId, slot);

    return NextResponse.json({
      enhancedUrl,
      remainingToday,
      dailyLimit,
      slot,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    if (isTimeoutError(error)) {
      logServerEvent('error', 'ai_enhance_timeout', { error });
      return NextResponse.json(
        {
          error: 'AI studio enhancement timed out. Please try again or use Normal Studio Shot (Free).',
          code: 'UPSTREAM_TIMEOUT',
        },
        { status: 504 }
      );
    }
    logServerEvent('error', 'ai_enhance_error', { error });
    return NextResponse.json(
      { error: 'AI studio enhancement failed. Use Normal Studio Shot (Free) instead.' },
      { status: 500 }
    );
  }
}
