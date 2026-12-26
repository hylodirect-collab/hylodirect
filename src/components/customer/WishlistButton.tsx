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
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 text-slate-500 dark:text-slate-400 shadow-xs backdrop-blur-xs transition hover:border-rose-200 hover:text-rose-600 active:scale-95 disabled:cursor-wait disabled:opacity-60 ${className}`}
    >
      <Heart className={`h-4 w-4 ${saved ? 'fill-rose-500 text-rose-500' : ''}`} aria-hidden="true" />
    </button>
  );
}
