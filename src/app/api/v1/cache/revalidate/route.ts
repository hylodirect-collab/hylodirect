import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { adminAuth } from '@/lib/firebase/admin';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(token);
    const role = decoded.role as string | undefined;

    if (role !== 'vendor' && role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { cityId } = (await req.json()) as { cityId?: string };

    revalidatePath('/en', 'layout');
    revalidatePath('/kn', 'layout');
    if (cityId) {
      revalidatePath(`/api/v1/catalog/${cityId}`);
    }

    return NextResponse.json({ revalidated: true, at: new Date().toISOString() });
  } catch (error) {
    console.error('Cache revalidation error:', error);
    return NextResponse.json({ error: 'Failed to revalidate cache' }, { status: 500 });
  }
}