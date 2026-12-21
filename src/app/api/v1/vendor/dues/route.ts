import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getIdentityRoles,
  requireApiIdentity,
  requireStoreOwnerRole,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);
    const isAdmin = getIdentityRoles(identity).includes('admin');
    const storeId = req.nextUrl.searchParams.get('storeId')?.trim() || identity.uid;
    if (!isAdmin && storeId !== identity.uid) {
      throw new ApiAuthenticationError('Forbidden.', 403, 'FORBIDDEN');
    }

    const storeSnap = await adminDb.collection('stores').doc(storeId).get();
    if (
      !storeSnap.exists ||
      (!isAdmin && String(storeSnap.get('ownerUid') || storeId) !== identity.uid)
    ) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    const ledgerSnap = await adminDb
      .collection('ledger_entries')
      .where('storeId', '==', storeId)
      .orderBy('createdAt', 'desc')
      .limit(10)
      .get();
    return NextResponse.json({
      duesBalance: Number(storeSnap.get('duesBalance') || 0),
      isPausedForDues: Boolean(storeSnap.get('isPausedForDues')),
      entries: ledgerSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
      hasMore: ledgerSnap.docs.length === 10,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[vendor/dues] Failed to load dues breakdown:', error);
    return NextResponse.json({ error: 'Could not load dues breakdown.' }, { status: 500 });
  }
}
