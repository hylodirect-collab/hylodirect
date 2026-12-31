import { NextRequest, NextResponse } from 'next/server';
import { getTownPulseSummary } from '@/lib/town-hub/store.server';
import { isValidTownId } from '@/lib/town-hub/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const rawTownId = req.nextUrl.searchParams.get('townId') || '';
    if (!isValidTownId(rawTownId)) {
      return NextResponse.json(
        { error: 'A valid townId query parameter is required.', code: 'INVALID_TOWN' },
        { status: 400 }
      );
    }

    const townId = rawTownId.trim().toLowerCase();
    const summary = await getTownPulseSummary(townId);
    const urgentAlertCount = summary.activeUrgentAlertsCount ?? 0;
    const activeUpdateCount = summary.activeUpdatesCount ?? 0;
    const severity: 'calm' | 'advisory' | 'urgent' =
      urgentAlertCount > 0 || summary.urgentUpdatesCount > 0
        ? 'urgent'
        : summary.advisoryUpdatesCount > 0
          ? 'advisory'
          : 'calm';

    return NextResponse.json(
      {
        townId,
        urgentAlertCount,
        activeAlertIds: summary.activeAlertIds ?? [],
        activeUpdateCount,
        activeFlashDealsCount: summary.activeFlashDealsCount ?? 0,
        updatedAt: summary.latestUpdatedAt,
        severity,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=90, stale-while-revalidate=180',
        },
      }
    );
  } catch (error) {
    console.error('[town-hub/summary GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load town summary.', code: 'SUMMARY_ERROR' },
      { status: 500 }
    );
  }
}
