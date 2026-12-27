export const MIN_RATINGS_TO_DISPLAY = 3;
export const TOP_RATED_MIN_AVERAGE = 4;

export function resolveOrderRatingCount(store: {
  orderRatingCount?: number | null;
  ratingCount?: number | null;
  reviewCount?: number | null;
}): number {
  const raw = store.orderRatingCount ?? store.ratingCount ?? store.reviewCount ?? 0;
  return Number.isFinite(Number(raw)) ? Math.max(0, Math.floor(Number(raw))) : 0;
}

export function hasDisplayableRating(
  averageRating: number | null | undefined,
  count: number | null | undefined
): boolean {
  return (
    typeof averageRating === 'number' &&
    Number.isFinite(averageRating) &&
    averageRating > 0 &&
    typeof count === 'number' &&
    Number.isFinite(count) &&
    count >= MIN_RATINGS_TO_DISPLAY
  );
}

export function isTopRated(
  averageRating: number | null | undefined,
  count: number | null | undefined
): boolean {
  return (
    hasDisplayableRating(averageRating, count) &&
    Number(averageRating) >= TOP_RATED_MIN_AVERAGE
  );
}
