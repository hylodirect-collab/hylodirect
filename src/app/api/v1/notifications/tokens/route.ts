import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json()) as { token?: string; platform?: string };
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!token || token.length < 16 || token.length > 512) {
      return NextResponse.json({ error: 'Provide a valid push token.' }, { status: 400 });
    }
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const nowIso = new Date().toISOString();

    await adminDb
      .collection('push_tokens')
      .doc(tokenHash)
      .set(
        {
          uid: identity.uid,
          token,
          platform: typeof body.platform === 'string' ? body.platform.slice(0, 40) : 'web',
          userAgent: (req.headers.get('user-agent') || '').slice(0, 180),
          isActive: true,
          lastSeenAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

    await adminDb
      .collection('notification_preferences')
      .doc(identity.uid)
      .set({ consentStatus: 'granted', consentCapturedAt: nowIso, updatedAt: nowIso }, { merge: true });

    return NextResponse.json({ ok: true, tokenId: tokenHash });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[notifications/tokens POST] error:', error);
    return NextResponse.json({ error: 'Could not register push token.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json().catch(() => ({}))) as { token?: string };
    if (typeof body.token === 'string' && body.token.trim()) {
      const tokenHash = createHash('sha256').update(body.token.trim()).digest('hex');
      const ref = adminDb.collection('push_tokens').doc(tokenHash);
      const snap = await ref.get();
      if (snap.exists && snap.get('uid') === identity.uid) {
        await ref.update({ isActive: false, revokedAt: new Date().toISOString() });
      }
      return NextResponse.json({ ok: true });
    }

    const snap = await adminDb
      .collection('push_tokens')
      .where('uid', '==', identity.uid)
      .where('isActive', '==', true)
      .get();
    if (!snap.empty) {
      const batch = adminDb.batch();
      const nowIso = new Date().toISOString();
      snap.docs.forEach((d) => batch.update(d.ref, { isActive: false, revokedAt: nowIso }));
      await batch.commit();
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[notifications/tokens DELETE] error:', error);
    return NextResponse.json({ error: 'Could not remove push token.' }, { status: 500 });
  }
}
