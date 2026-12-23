import { NextRequest, NextResponse } from 'next/server';
import {
  ApiAuthenticationError,
  getOptionalApiIdentity,
  requireSameOrigin,
} from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { validateCouponEligibility, type CouponCartItemInput } from '@/lib/offers/coupon-engine';

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const body = (await req.json()) as {
      code?: string;
      subtotal?: number;
      cartTotal?: number;
      deliveryFee?: number;
      pincode?: string | null;
      locale?: 'en' | 'kn';
      items?: Array<{ storeItemId?: string; bundleId?: string; isCombo?: boolean; qty?: number }>;
    };

    const identity = await getOptionalApiIdentity(req);

    // Resolve authoritative categoryId and lineTotal from store_items & store_bundles
    let resolvedItems: CouponCartItemInput[] | undefined;
    let authoritativeSubtotal = Math.max(0, Number(body.subtotal ?? body.cartTotal ?? 0));

    if (Array.isArray(body.items) && body.items.length > 0) {
      resolvedItems = [];
      const sanitizedEntries = body.items
        .filter((i) => typeof i?.storeItemId === 'string' && i.storeItemId && !i.storeItemId.includes('/'))
        .slice(0, 50)
        .map((i) => ({
          id: i.storeItemId!.trim(),
          bundleId: typeof i.bundleId === 'string' && i.bundleId.trim() ? i.bundleId.trim() : i.storeItemId!.trim(),
          isCombo: Boolean(i.isCombo) || i.storeItemId!.trim().startsWith('bnd_'),
          qty: Math.max(1, Math.floor(Number(i.qty || 1))),
        }));

      const itemIds = Array.from(
        new Set(sanitizedEntries.filter((e) => !e.isCombo).map((e) => e.id))
      );
      const bundleIds = Array.from(
        new Set(sanitizedEntries.filter((e) => e.isCombo).map((e) => e.bundleId))
      );

      const [itemSnaps, bundleSnaps] = await Promise.all([
        itemIds.length > 0
          ? adminDb.getAll(...itemIds.map((id) => adminDb.collection('store_items').doc(id)))
          : Promise.resolve([]),
        bundleIds.length > 0
          ? adminDb.getAll(...bundleIds.map((id) => adminDb.collection('store_bundles').doc(id)))
          : Promise.resolve([]),
      ]);

      const itemMap = new Map(itemSnaps.filter((s) => s.exists).map((s) => [s.id, s]));
      const bundleMap = new Map(bundleSnaps.filter((s) => s.exists).map((s) => [s.id, s]));

      let sum = 0;
      for (const entry of sanitizedEntries) {
        if (entry.isCombo) {
          const bSnap = bundleMap.get(entry.bundleId);
          if (!bSnap) continue;
          const unitPrice = Number(bSnap.get('bundlePrice') || 0);
          const lineTotal = unitPrice * entry.qty;
          sum += lineTotal;
          resolvedItems.push({
            storeItemId: bSnap.id,
            categoryId: String(bSnap.get('categoryId') || 'bundles'),
            lineTotal,
            isCombo: true,
          });
          continue;
        }
        const iSnap = itemMap.get(entry.id);
        if (iSnap) {
          const unitPrice = Number(iSnap.get('sellingPrice') || 0);
          const lineTotal = unitPrice * entry.qty;
          sum += lineTotal;
          resolvedItems.push({
            storeItemId: iSnap.id,
            categoryId: String(iSnap.get('categoryId') || ''),
            lineTotal,
            isCombo: false,
          });
        } else {
          // Fallback check in case caller sent a bundleId without bnd_ prefix / isCombo flag
          const fallbackBundle = await adminDb.collection('store_bundles').doc(entry.id).get();
          if (fallbackBundle.exists) {
            const unitPrice = Number(fallbackBundle.get('bundlePrice') || 0);
            const lineTotal = unitPrice * entry.qty;
            sum += lineTotal;
            resolvedItems.push({
              storeItemId: fallbackBundle.id,
              categoryId: String(fallbackBundle.get('categoryId') || 'bundles'),
              lineTotal,
              isCombo: true,
            });
          }
        }
      }
      if (resolvedItems.length > 0) {
        authoritativeSubtotal = sum;
      }
    }

    const result = await validateCouponEligibility({
      code: body.code || '',
      subtotal: authoritativeSubtotal,
      deliveryFee: Number(body.deliveryFee || 0),
      userId: identity?.uid || null,
      pincode: body.pincode || null,
      items: resolvedItems,
      locale: body.locale === 'kn' ? 'kn' : 'en',
    });

    return NextResponse.json(result, {
      status: result.valid ? 200 : 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json(
        {
          valid: false,
          reason: error.message,
          error: error.message,
          code: error.code,
          discountAmount: 0,
          itemDiscountAmount: 0,
          deliveryDiscountAmount: 0,
          totalSavingsAmount: 0,
          waivesDelivery: false,
          finalPayable: 0,
        },
        { status: error.status }
      );
    }
    console.error('[offers/validate-coupon] error:', error);
    return NextResponse.json(
      {
        valid: false,
        reason: "We couldn't verify this coupon right now. Please try again.",
        discountAmount: 0,
        itemDiscountAmount: 0,
        deliveryDiscountAmount: 0,
        totalSavingsAmount: 0,
        waivesDelivery: false,
        finalPayable: 0,
      },
      { status: 500 }
    );
  }
}
