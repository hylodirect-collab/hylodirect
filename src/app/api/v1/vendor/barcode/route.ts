import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import { lookupProductByBarcode, normalizeBarcode } from '@/lib/barcode/lookup';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireStoreOwnerRole(identity);

    const rawCode = req.nextUrl.searchParams.get('code') || '';
    const code = normalizeBarcode(rawCode);

    if (code.length < 6 || code.length > 18) {
      return NextResponse.json(
        { error: 'Enter a valid 6 to 18 digit barcode.' },
        { status: 400 }
      );
    }

    const result = await lookupProductByBarcode(code);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[vendor/barcode] Lookup failed:', error);
    return NextResponse.json(
      { error: 'Could not look up this barcode right now.' },
      { status: 500 }
    );
  }
}
