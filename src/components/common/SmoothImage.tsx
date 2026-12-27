'use client';

import { useState } from 'react';

export function SmoothImage({
  src,
  alt,
  fallbackSrc,
  className = '',
  imageClassName = '',
  loading = 'lazy',
}: {
  src: string;
  alt: string;
  fallbackSrc: string;
  className?: string;
  imageClassName?: string;
  loading?: 'lazy' | 'eager';
}) {
  const [prevSrc, setPrevSrc] = useState(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  if (prevSrc !== src) {
    setPrevSrc(src);
  }

  const effectiveSrc = failedSrc === src ? fallbackSrc : src || fallbackSrc;
  const isLoaded = loadedSrc === effectiveSrc;

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {!isLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse rounded-[inherit] bg-slate-200/80 dark:bg-slate-800/85"
        />
      )}
      <img
        src={effectiveSrc}
        alt={alt}
        loading={loading}
        decoding="async"
        onLoad={() => setLoadedSrc(effectiveSrc)}
        onError={() => {
          if (effectiveSrc !== fallbackSrc) {
            setFailedSrc(src);
          } else {
            setLoadedSrc(fallbackSrc);
          }
        }}
        className={`h-full w-full transition-opacity duration-200 ${
          isLoaded ? 'opacity-100' : 'opacity-0'
        } ${imageClassName}`}
      />
    </div>
  );
}
