'use client';

import { Heart } from 'lucide-react';
import { useWishlist } from './WishlistProvider';

export function WishlistButton({
  itemId,
  locale,
  className = '',
}: {
  itemId: string;
  locale: 'en' | 'kn';
  className?: string;
}) {
  const { hasItem, ready, toggleItem } = useWishlist();
  const saved = hasItem(itemId);
  const label = saved
    ? locale === 'kn'
      ? 'ಇಚ್ಛಾಪಟ್ಟಿಯಿಂದ ತೆಗೆದುಹಾಕಿ'
      : 'Remove from wishlist'
    : locale === 'kn'
      ? 'ಇಚ್ಛಾಪಟ್ಟಿಗೆ ಸೇರಿಸಿ'
      : 'Add to wishlist';

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={saved}
      aria-busy={!ready}
      disabled={!ready}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void toggleItem(itemId);
      }}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-rose-200 hover:text-rose-600 disabled:cursor-wait disabled:opacity-60 ${className}`}
    >
      <Heart className={`h-4.5 w-4.5 ${saved ? 'fill-rose-500 text-rose-500' : ''}`} />
    </button>
  );
}
