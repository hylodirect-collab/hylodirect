import type {
  CatalogSearchItem,
  ConsolidatedStoreOffer,
  ConsolidatedVariantOption,
} from '@/types/inventory';

function parseUnitSortValue(unit: string): number {
  const m = unit
    .trim()
    .toLowerCase()
    .match(/(\d+(?:\.\d+)?)\s*(ml|l|ltr|g|gm|kg|pcs|pc|pack)/);
  if (!m) return Number.MAX_SAFE_INTEGER;
  const num = Number(m[1]);
  const u = m[2];
  if (u === 'kg' || u === 'l' || u === 'ltr') return num * 1000;
  if (u === 'g' || u === 'gm' || u === 'ml') return num;
  return num * 10000;
}

function compareStoreOffers(a: ConsolidatedStoreOffer, b: ConsolidatedStoreOffer): number {
  const aReady = Number(a.storeIsOpen && a.inStock);
  const bReady = Number(b.storeIsOpen && b.inStock);
  if (aReady !== bReady) return bReady - aReady;

  const aStock = Number(a.inStock);
  const bStock = Number(b.inStock);
  if (aStock !== bStock) return bStock - aStock;

  if (a.sellingPrice !== b.sellingPrice) return a.sellingPrice - b.sellingPrice;
  return b.discountPercent - a.discountPercent;
}

function buildStoreOffer(item: CatalogSearchItem): ConsolidatedStoreOffer {
  const inStock =
    item.inStock !== undefined
      ? item.inStock
      : item.stockQty === undefined
        ? true
        : item.stockQty > 0;
  return {
    storeItemId: item.id,
    masterItemId: item.masterItemId || item.id,
    storeId: item.storeId,
    storeNameEn: item.storeNameEn,
    storeNameKn: item.storeNameKn,
    storeIsOpen: item.storeIsOpen,
    hasOwnDelivery: item.hasOwnDelivery,
    deliveryFee: item.deliveryFee,
    freeDeliveryMinCart: item.freeDeliveryMinCart,
    pickupPrepMinutes: item.pickupPrepMinutes,
    mrp: item.mrp,
    sellingPrice: item.sellingPrice,
    discountPercent: item.discountPercent,
    savingsInr: item.savingsInr,
    stockQty: item.stockQty,
    inStock,
    unit: item.unit,
    variantLabel: item.variantLabel,
    imageUrl: item.imageUrl,
  };
}

function canonicalProductKey(item: CatalogSearchItem): string {
  if (item.isCombo) {
    return `combo::${item.storeId}::${item.id}`;
  }
  if (item.variantGroupId) {
    return `vgroup::${item.variantGroupId}`;
  }
  if (item.masterItemId) {
    return `master::${item.masterItemId}`;
  }
  const cleanName = item.nameEn.trim().toLowerCase().replace(/\s+/g, ' ');
  const cleanUnit = item.unit.trim().toLowerCase().replace(/\s+/g, '');
  return `name::${cleanName}::${cleanUnit}`;
}

function variantKeyForItem(item: CatalogSearchItem): string {
  const label = item.variantLabel?.en?.trim() || item.unit.trim();
  const normalized = label.toLowerCase().replace(/\s+/g, '');
  return normalized || item.masterItemId || item.id;
}

/**
 * Consolidates multi-store duplicate items and multi-pack variants (`variantGroupId`)
 * into one canonical card per product while preserving per-variant store availability.
 * Store-specific combos remain isolated and never merge into standard single items.
 */
export function consolidateCatalogItems(items: CatalogSearchItem[]): CatalogSearchItem[] {
  const groups = new Map<string, CatalogSearchItem[]>();

  for (const item of items) {
    const key = canonicalProductKey(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }

  const consolidated: CatalogSearchItem[] = [];

  for (const groupItems of groups.values()) {
    // Group items inside this canonical product by variant (unit/pack size)
    const variantBuckets = new Map<
      string,
      { sample: CatalogSearchItem; offersByStore: Map<string, ConsolidatedStoreOffer> }
    >();

    for (const entry of groupItems) {
      const vKey = variantKeyForItem(entry);
      const offer = buildStoreOffer(entry);
      let bucket = variantBuckets.get(vKey);
      if (!bucket) {
        bucket = { sample: entry, offersByStore: new Map() };
        variantBuckets.set(vKey, bucket);
      }
      const existingOffer = bucket.offersByStore.get(offer.storeId);
      if (!existingOffer || compareStoreOffers(offer, existingOffer) < 0) {
        bucket.offersByStore.set(offer.storeId, offer);
      }
    }

    const variants: ConsolidatedVariantOption[] = [];
    for (const [vKey, bucket] of variantBuckets.entries()) {
      const storeOffers = Array.from(bucket.offersByStore.values()).sort(compareStoreOffers);
      variants.push({
        variantKey: vKey,
        unit: bucket.sample.unit || bucket.sample.variantLabel?.en || '1 pc',
        variantLabel: bucket.sample.variantLabel,
        storeOffers,
      });
    }

    variants.sort((a, b) => {
      const aReady = Number(a.storeOffers[0]?.storeIsOpen && a.storeOffers[0]?.inStock);
      const bReady = Number(b.storeOffers[0]?.storeIsOpen && b.storeOffers[0]?.inStock);
      if (aReady !== bReady) return bReady - aReady;
      const sizeDiff = parseUnitSortValue(a.unit) - parseUnitSortValue(b.unit);
      if (sizeDiff !== 0) return sizeDiff;
      return (a.storeOffers[0]?.sellingPrice ?? 0) - (b.storeOffers[0]?.sellingPrice ?? 0);
    });

    // Pick best default variant (prioritizes open + in-stock + lowest price)
    const defaultVariant =
      variants.find((v) => v.storeOffers[0]?.storeIsOpen && v.storeOffers[0]?.inStock) ||
      variants[0];
    const defaultOffer = defaultVariant.storeOffers[0];

    const primarySample =
      groupItems.find((g) => g.id === defaultOffer.storeItemId) || groupItems[0];

    // Aggregate discovery metrics across offers cleanly without inflating counts
    const totalSales = groupItems.reduce((sum, g) => sum + (g.salesCount || 0), 0);
    const totalRecentSales = groupItems.reduce((sum, g) => sum + (g.recentSalesCount || 0), 0);
    const totalViews = groupItems.reduce((sum, g) => sum + (g.viewCount || 0), 0);
    const totalCartAdds = groupItems.reduce((sum, g) => sum + (g.cartAddCount || 0), 0);
    const maxReviewItem = groupItems.reduce(
      (best, cur) => ((cur.reviewCount || 0) > (best.reviewCount || 0) ? cur : best),
      groupItems[0]
    );
    const mergedBadges = Array.from(
      new Set(groupItems.flatMap((g) => g.badges || []))
    );

    const searchTokensMerged = Array.from(
      new Set(
        groupItems
          .flatMap((g) => [g.searchTokensText, g.brand || '', g.unit, g.storeNameEn])
          .filter(Boolean)
      )
    ).join(' ');

    consolidated.push({
      ...primarySample,
      id: defaultOffer.storeItemId,
      storeId: defaultOffer.storeId,
      masterItemId: defaultOffer.masterItemId,
      storeNameEn: defaultOffer.storeNameEn,
      storeNameKn: defaultOffer.storeNameKn,
      storeIsOpen: defaultOffer.storeIsOpen,
      hasOwnDelivery: defaultOffer.hasOwnDelivery,
      deliveryFee: defaultOffer.deliveryFee,
      freeDeliveryMinCart: defaultOffer.freeDeliveryMinCart,
      pickupPrepMinutes: defaultOffer.pickupPrepMinutes,
      unit: defaultOffer.unit,
      variantLabel: defaultOffer.variantLabel,
      imageUrl: defaultOffer.imageUrl,
      mrp: defaultOffer.mrp,
      sellingPrice: defaultOffer.sellingPrice,
      discountPercent: defaultOffer.discountPercent,
      savingsInr: defaultOffer.savingsInr,
      stockQty: defaultOffer.stockQty,
      inStock: defaultOffer.inStock,
      salesCount: totalSales,
      recentSalesCount: totalRecentSales,
      viewCount: totalViews,
      cartAddCount: totalCartAdds,
      averageRating: maxReviewItem.averageRating,
      reviewCount: maxReviewItem.reviewCount,
      badges: mergedBadges,
      searchTokensText: searchTokensMerged,
      storeOffers: defaultVariant.storeOffers,
      variants: variants.length > 1 ? variants : undefined,
    });
  }

  return consolidated;
}
