import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { adminDb } from '@/lib/firebase/admin';
import { mergeTownPromoConfig, type TownClockState } from '@/lib/towns/launch-promo';
import { TOWNS_COLLECTION } from '@/lib/towns/towns.server';

export const dynamic = 'force-dynamic';

/**
 * Bounded Admin demand view using a single-field query:
 * `towns` ordered by `interestCount desc`, limited to 25 (zero composite indexes).
 */
export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);

    const [snap, globalConfig] = await Promise.all([
      adminDb
        .collection(TOWNS_COLLECTION)
        .orderBy('interestCount', 'desc')
        .limit(25)
        .get(),
      getGlobalConfig(),
    ]);

    const towns = snap.docs.map((doc) => {
      const d = doc.data() || {};
      const promo = mergeTownPromoConfig(
        globalConfig.launch.townPromoDefault,
        d.launchPromoOverride && typeof d.launchPromoOverride === 'object'
          ? (d.launchPromoOverride as TownClockState['launchPromoOverride'])
          : null
      );
      return {
        townId: doc.id,
        name: typeof d.name === 'string' && d.name ? d.name : doc.id,
        district: typeof d.district === 'string' ? d.district : '',
        status: d.status === 'live' ? 'live' : 'open_for_sellers',
        launchedAt: typeof d.launchedAt === 'string' ? d.launchedAt : null,
        activeStoreCount: Math.max(0, Math.floor(Number(d.activeStoreCount) || 0)),
        promoSlotsClaimed: Math.max(0, Math.floor(Number(d.promoSlotsClaimed) || 0)),
        firstNSellers: promo.firstNSellers,
        promoPlan: promo.promoPlan,
        interestCount: Math.max(0, Math.floor(Number(d.interestCount) || 0)),
      };
    });

    return NextResponse.json(
      { towns },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[admin/town-demand GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load town demand summary.' },
      { status: 500 }
    );
  }
}
