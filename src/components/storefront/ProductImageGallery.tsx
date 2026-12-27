'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';

interface ProductImageGalleryProps {
  imageUrl?: string | null;
  images?: string[] | null;
  alt: string;
}

export function ProductImageGallery({
  imageUrl,
  images,
  alt,
}: ProductImageGalleryProps) {
  const slides = useMemo(() => {
    const merged: string[] = [];
    const seen = new Set<string>();
    const rawList = [
      ...(Array.isArray(images) ? images : []),
      ...(imageUrl ? [imageUrl] : []),
    ];
    for (const candidate of rawList) {
      const cleaned = typeof candidate === 'string' ? candidate.trim() : '';
      if (!cleaned) continue;
      const resolved = resolveProductImage(cleaned, 'detail');
      if (!seen.has(resolved)) {
        seen.add(resolved);
        merged.push(resolved);
      }
    }
    return merged.length > 0 ? merged : [DEFAULT_PRODUCT_PLACEHOLDER];
  }, [imageUrl, images]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [loadedMap, setLoadedMap] = useState<Record<number, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<number, boolean>>({});
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hasMultiple = slides.length > 1;

  const scrollToIndex = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, index));
      setActiveIndex(clamped);
      const track = trackRef.current;
      if (track) {
        track.scrollTo({
          left: clamped * track.clientWidth,
          behavior: 'smooth',
        });
      }
    },
    [slides.length]
  );

  const handleScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const nextIdx = Math.round(track.scrollLeft / track.clientWidth);
    if (nextIdx >= 0 && nextIdx < slides.length && nextIdx !== activeIndex) {
      setActiveIndex(nextIdx);
    }
  }, [activeIndex, slides.length]);

  const renderSlide = (slideSrc: string, idx: number) => {
    const isError = Boolean(errorMap[idx]);
    const isLoaded = Boolean(loadedMap[idx]);
    const effectiveSrc = isError ? DEFAULT_PRODUCT_PLACEHOLDER : slideSrc;

    return (
      <div
        key={`${slideSrc}-${idx}`}
        className="relative flex aspect-square max-h-[520px] w-full shrink-0 snap-center items-center justify-center rounded-2xl bg-[#F7F7F5] p-3 sm:p-5"
      >
        {!isLoaded && (
          <div
            aria-hidden="true"
            className="absolute inset-3 animate-pulse rounded-xl bg-slate-200/80 sm:inset-5"
          />
        )}
        <img
          src={effectiveSrc}
          alt={hasMultiple ? `${alt} (${idx + 1}/${slides.length})` : alt}
          loading={idx === 0 ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoadedMap((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))}
          onError={() => {
            if (!errorMap[idx]) {
              setErrorMap((prev) => ({ ...prev, [idx]: true }));
            } else {
              setLoadedMap((prev) => ({ ...prev, [idx]: true }));
            }
          }}
          className={`relative h-full w-full select-none object-contain transition-opacity duration-200 ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    );
  };

  if (!hasMultiple) {
    return (
      <div className="p-3 sm:p-4">
        <div className="overflow-hidden rounded-2xl bg-[#F7F7F5]">{renderSlide(slides[0], 0)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <div className="relative overflow-hidden rounded-2xl bg-[#F7F7F5]">
        <div
          ref={trackRef}
          onScroll={handleScroll}
          className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="region"
          aria-roledescription="carousel"
          aria-label={alt}
        >
          {slides.map((slideSrc, idx) => renderSlide(slideSrc, idx))}
        </div>

        {/* Desktop / Tablet subtle prev-next chevrons */}
        <button
          type="button"
          onClick={() => scrollToIndex(activeIndex === 0 ? slides.length - 1 : activeIndex - 1)}
          aria-label="Previous image"
          className="hidden sm:inline-flex absolute left-2.5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200/90 bg-white/90 text-slate-800 shadow-sm backdrop-blur-xs transition hover:bg-white"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => scrollToIndex(activeIndex === slides.length - 1 ? 0 : activeIndex + 1)}
          aria-label="Next image"
          className="hidden sm:inline-flex absolute right-2.5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200/90 bg-white/90 text-slate-800 shadow-sm backdrop-blur-xs transition hover:bg-white"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Dot Indicators */}
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/55 px-2.5 py-1 backdrop-blur-xs">
          {slides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => scrollToIndex(idx)}
              aria-label={`View image ${idx + 1} of ${slides.length}`}
              aria-current={idx === activeIndex ? 'true' : undefined}
              className={`h-1.5 rounded-full transition-all ${
                idx === activeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/55 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Compact thumbnail strip for multi-image products */}
      <div className="flex items-center justify-center gap-2 overflow-x-auto pb-0.5">
        {slides.map((slideSrc, idx) => (
          <button
            key={`thumb-${slideSrc}-${idx}`}
            type="button"
            onClick={() => scrollToIndex(idx)}
            aria-label={`Select image ${idx + 1}`}
            className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 bg-[#F7F7F5] p-1 transition ${
              idx === activeIndex
                ? 'border-[#1E3A8A] ring-2 ring-[#1E3A8A]/20 dark:border-amber-400 dark:ring-amber-400/25'
                : 'border-slate-200 opacity-75 hover:opacity-100 dark:border-slate-700'
            }`}
          >
            <img
              src={errorMap[idx] ? DEFAULT_PRODUCT_PLACEHOLDER : slideSrc}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-contain"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
