import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { mergeMerchandisingConfig } from '@/lib/merchandising/defaults';
import type { StorefrontMerchandisingConfig } from '@/types/merchandising';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const snap = await adminDb.collection('platform_settings').doc('storefront_merchandising').get();
    const config = mergeMerchandisingConfig(snap.exists ? (snap.data() as Partial<StorefrontMerchandisingConfig>) : null);
    return NextResponse.json({ config });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json({ error: 'Failed to load merchandising rules.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const body = (await req.json()) as Partial<StorefrontMerchandisingConfig>;
    const normalized = mergeMerchandisingConfig(body);
    const nowIso = new Date().toISOString();

    const payload: StorefrontMerchandisingConfig = {
      ...normalized,
      updatedAt: nowIso,
    };

    await adminDb
      .collection('platform_settings')
      .doc('storefront_merchandising')
      .set(payload, { merge: false });

    try {
      revalidatePath('/en', 'layout');
      revalidatePath('/kn', 'layout');
      const citiesSnap = await adminDb.collection('cities').where('isActive', '==', true).get();
      for (const c of citiesSnap.docs) {
        revalidatePath(`/api/v1/catalog/${c.id}`);
      }
    } catch {
      // Non-fatal
    }

    return NextResponse.json({ config: payload });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/merchandising] Update failed:', error);
    return NextResponse.json({ error: 'Failed to save merchandising rules.' }, { status: 500 });
  }
}
