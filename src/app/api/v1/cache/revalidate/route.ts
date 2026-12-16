import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    if (identity.role !== 'vendor' && identity.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { cityId } = (await req.json()) as { cityId?: string };
    if (identity.role === 'vendor' && cityId) {
      const store = await adminDb.collection('stores').doc(identity.uid).get();
      if (!store.exists || store.get('cityId') !== cityId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    revalidatePath('/en', 'layout');
    revalidatePath('/kn', 'layout');
    if (cityId) {
      revalidatePath(`/api/v1/catalog/${cityId}`);
    }

    return NextResponse.json({ revalidated: true, at: new Date().toISOString() });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Cache revalidation error:', error);
    return NextResponse.json({ error: 'Failed to revalidate cache' }, { status: 500 });
  }
}