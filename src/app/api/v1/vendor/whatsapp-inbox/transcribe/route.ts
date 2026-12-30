import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { transcribeAudioBuffer } from '@/lib/ai/provider';
import { resolveEffectivePlan, type StorePlanLike } from '@/lib/plans/entitlements';
import { stripPiiFromText } from '@/lib/orders/parchi-parser';

export const runtime = 'nodejs';
export const maxDuration = 30;

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/ogg',
  'audio/opus',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/webm',
]);

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const storeSnap = await adminDb.collection('stores').doc(identity.uid).get();
    if (!storeSnap.exists) {
      return NextResponse.json({ error: 'Create your store profile first.' }, { status: 404 });
    }
    const storeData = (storeSnap.data() || {}) as StorePlanLike;
    if (resolveEffectivePlan(storeData) === 'STARTER') {
      return NextResponse.json(
        { error: 'WhatsApp Inbox requires growth or power plan.', code: 'PLAN_REQUIRED' },
        { status: 403 }
      );
    }

    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Please select an audio file.' }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: 'Audio note must be smaller than 4 MB.' },
        { status: 400 }
      );
    }

    const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
    const ext = (file.name || '').toLowerCase();
    const inferredMime = rawMime && ALLOWED_AUDIO_MIMES.has(rawMime)
      ? rawMime
      : ext.endsWith('.m4a')
        ? 'audio/mp4'
        : ext.endsWith('.mp3')
          ? 'audio/mpeg'
          : 'audio/ogg';

    const audioBuffer = Buffer.from(await file.arrayBuffer());
    const result = await transcribeAudioBuffer({ audioBuffer, audioMime: inferredMime });

    if (!result.ok) {
      return NextResponse.json({
        aiUnavailable: true,
        reason: result.reason,
        transcript: '',
      });
    }

    return NextResponse.json({
      aiUnavailable: false,
      transcript: stripPiiFromText(result.data).slice(0, 2000),
      provider: result.provider,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json({ aiUnavailable: true, transcript: '' });
  }
}
