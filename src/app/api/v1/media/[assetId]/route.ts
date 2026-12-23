import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ assetId: string }> }
) {
  try {
    const { assetId } = await context.params;
    if (!assetId || assetId.includes('/')) {
      return new NextResponse('Not found', { status: 404 });
    }

    const variant = req.nextUrl.searchParams.get('variant');
    const snap = await adminDb.collection('media_assets').doc(assetId).get();
    if (!snap.exists) {
      return new NextResponse('Not found', { status: 404 });
    }

    const migratedUrl =
      variant === 'thumb'
        ? String(snap.get('migratedThumbUrl') || snap.get('migratedUrl') || '')
        : String(snap.get('migratedUrl') || '');
    if (migratedUrl.startsWith('https://')) {
      return NextResponse.redirect(migratedUrl, {
        status: 301,
        headers: {
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }

    const base64 =
      variant === 'thumb'
        ? String(snap.get('thumbBase64') || snap.get('detailBase64') || '')
        : String(snap.get('detailBase64') || '');
    if (!base64) {
      return new NextResponse('Not found', { status: 404 });
    }

    const bytes = Buffer.from(base64, 'base64');
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': String(snap.get('mimeType') || 'image/webp'),
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    console.error('[media/get] error:', error);
    return new NextResponse('Error loading image', { status: 500 });
  }
}
