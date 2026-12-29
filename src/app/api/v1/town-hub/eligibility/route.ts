import { NextRequest, NextResponse } from 'next/server';
import { getIdentityRoles, getOptionalApiIdentity } from '@/lib/api/auth';
import { findOwnedStoreContext } from '@/lib/town-hub/store.server';

export const dynamic = 'force-dynamic';

/**
 * Lightweight authenticated eligibility check for the Town Hub Post Wizard.
 * Returns canonical plan key ('starter' | 'growth' | 'power') for store owners.
 */
export async function GET(req: NextRequest) {
  try {
    const identity = await getOptionalApiIdentity(req);
    if (!identity) {
      return NextResponse.json({
        signedIn: false,
        isAdmin: false,
        hasStore: false,
        planKey: null,
        canPostFlashDeal: false,
      });
    }

    const roles = getIdentityRoles(identity);
    const isAdmin = roles.includes('admin');
    const storeCtx = await findOwnedStoreContext(identity.uid);
    const planKey = storeCtx?.planKey ?? null;
    const canPostFlashDeal = planKey === 'growth' || planKey === 'power';

    return NextResponse.json({
      signedIn: true,
      isAdmin,
      hasStore: Boolean(storeCtx),
      storeName: storeCtx?.storeName ?? null,
      storeArea: storeCtx?.area ?? null,
      planKey,
      canPostFlashDeal,
    });
  } catch (error) {
    console.error('[town-hub/eligibility GET] error:', error);
    return NextResponse.json(
      { error: 'Could not check posting eligibility.' },
      { status: 500 }
    );
  }
}
