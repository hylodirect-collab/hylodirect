import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { ApiAuthenticationError, requireAnyRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { getPlatformSettings } from '@/lib/platform/settings.server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAnyRole(identity, ['vendor', 'admin']);

    const settings = await getPlatformSettings();
    const formData = await req.formData();
    const file = formData.get('file');
    const presetRaw = formData.get('preset');
    const preset = typeof presetRaw === 'string' && presetRaw === 'banner' ? 'banner' : 'product';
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

    const thumbBuffer =
      preset === 'banner'
        ? await sharp(rawBuffer)
            .rotate()
            .resize(360, 144, { fit: 'cover' })
            .webp({ quality: 78, effort: 4 })
            .toBuffer()
        : await sharp(rawBuffer)
            .rotate()
            .resize(240, 240, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } })
            .webp({ quality: 78, effort: 4 })
            .toBuffer();

    const detailMeta = await sharp(detailBuffer).metadata();
    const assetId = createHash('sha256').update(detailBuffer).digest('hex').slice(0, 28);
    const docRef = adminDb.collection('media_assets').doc(assetId);
    const existing = await docRef.get();

    if (!existing.exists) {
      await docRef.set({
        id: assetId,
        ownerUid: identity.uid,
        mimeType: 'image/webp',
        detailBase64: detailBuffer.toString('base64'),
        thumbBase64: thumbBuffer.toString('base64'),
        width: detailMeta.width || meta.width,
        height: detailMeta.height || meta.height,
        sizeBytes: detailBuffer.byteLength,
        thumbBytes: thumbBuffer.byteLength,
        createdAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      assetId,
      url: `/api/v1/media/${assetId}`,
      thumbnailUrl: `/api/v1/media/${assetId}?variant=thumb`,
      width: detailMeta.width || meta.width,
      height: detailMeta.height || meta.height,
      sizeBytes: detailBuffer.byteLength,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[media/upload] error:', error);
    return NextResponse.json({ error: 'Image upload failed. Please try again.' }, { status: 500 });
  }
}
