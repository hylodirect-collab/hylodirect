import { NextRequest, NextResponse } from 'next/server';
import { getCachedCityCatalog } from '@/lib/cache/city-catalog.server';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ cityId: string }> }
) {
  try {
    const { cityId } = await params;
    const cleanCityId = cityId.trim().toLowerCase();
    const bundle = await getCachedCityCatalog(cleanCityId);

    return NextResponse.json(bundle, {
      headers: {
        'Cache-Control': 'public, max-age=15, s-maxage=180, stale-while-revalidate=60',
      },
    });
  } catch (error) {
    console.error('Catalog API error:', error);
    return NextResponse.json({ error: 'Failed to load city catalog' }, { status: 500 });
  }
}
